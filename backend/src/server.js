import express from 'express';
import cors from 'cors';
import mongoose from 'mongoose';
import 'dotenv/config';
import Task from './Task.js';
import Benchmark from './Benchmark.js';

const app = express();

app.use(cors({ origin: process.env.CORS_ORIGIN || true }));
app.use(express.json());

const AGENT = process.env.AGENT_URL || 'http://localhost:8000';
const CLOUD = process.env.CLOUD_URL || 'http://localhost:8101';
const EDGE = process.env.EDGE_URL || 'http://localhost:8102';

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

async function readNodeMetrics(kind, baseUrl) {
  try {
    // First sample initializes the executor's CPU measurement.
    const first = await fetch(baseUrl + '/metrics');
    if (!first.ok) throw new Error(`${kind} metrics returned HTTP ${first.status}`);
    await first.json();

    // Allow time to pass before taking the actual CPU sample.
    await sleep(250);

    const started = performance.now();
    const response = await fetch(baseUrl + '/metrics');
    const networkLatencyMs = Number((performance.now() - started).toFixed(2));

    if (!response.ok) {
      throw new Error(`${kind} metrics returned HTTP ${response.status}`);
    }

    const metrics = await response.json();

    const cpu = metrics.cpuUsage;
    const memory = metrics.memoryUsage;
    const total = metrics.memoryTotalMb;

    return {
      id: kind.toLowerCase() + '-docker',
      kind,
      name: kind + ' Node Â· Docker Container',
      cpuUsage: Number.isFinite(cpu) ? cpu : 0,
      cpuSampleReady: Number.isFinite(cpu),
      memoryUsage: Number.isFinite(memory) ? memory : 100,
      memoryTotalMb: Number.isFinite(total) ? total : 0,
      memoryUsedMb: Number.isFinite(metrics.memoryUsedMb) ? metrics.memoryUsedMb : 0,
      memoryAvailableMb: Number.isFinite(metrics.memoryAvailableMb) ? metrics.memoryAvailableMb : 0,
      networkLatencyMs,
      available: metrics.available === true,
      monitoring: metrics.monitoring || 'unknown'
    };
  } catch (error) {
    console.error(`${kind} monitoring error:`, error.message);

    return {
      id: kind.toLowerCase() + '-docker',
      kind,
      name: kind + ' Node Â· Unavailable',
      cpuUsage: 100,
      cpuSampleReady: false,
      memoryUsage: 100,
      memoryTotalMb: 0,
      memoryUsedMb: 0,
      memoryAvailableMb: 0,
      networkLatencyMs: 9999,
      available: false,
      monitoring: 'unavailable',
      error: error.message
    };
  }
}

const nodes = async () => {
  const [edge, cloud] = await Promise.all([
    readNodeMetrics('Edge', EDGE),
    readNodeMetrics('Cloud', CLOUD)
  ]);

  return {
    simulation: true,
    monitoring: 'live_docker_metrics',
    generatedAt: new Date().toISOString(),
    nodes: [edge, cloud]
  };
};

app.get('/api/health', (_, r) =>
  r.json({ status: 'ok', service: 'backend' })
);

app.get('/api/resources', async (_, r) => {
  try {
    r.json(await nodes());
  } catch (e) {
    r.status(500).json({ message: e.message });
  }
});

app.get('/api/agent/health', async (_, r) => {
  try {
    const x = await fetch(AGENT + '/health');
    r.status(x.status).json(await x.json());
  } catch (e) {
    r.status(503).json({ status: 'unavailable', message: e.message });
  }
});

app.get('/api/tasks', async (_, r) =>
  r.json(await Task.find().sort({ createdAt: -1 }).limit(200).lean())
);

app.get('/api/tasks/:id', async (q, r) => {
  const t = await Task.findById(q.params.id);
  if (!t) return r.status(404).json({ message: 'Not found' });
  r.json(t);
});

async function latestBenchmarkSignal() {
  const record = await Benchmark.findOne({
    comparisonValid: true,
    digestMatch: true
  }).sort({ createdAt: -1 }).lean();

  if (!record) return null;

  return {
    source: 'latest_valid_cpu_benchmark',
    createdAt: record.createdAt,
    cloudAverageMs: record.cloudAverageMs,
    edgeAverageMs: record.edgeAverageMs,
    cloudAverageThroughput: record.cloudAverageThroughput,
    edgeAverageThroughput: record.edgeAverageThroughput
  };
}

app.post('/api/tasks', async (q, r) => {
  let saved;

  try {
    const {
      name,
      type,
      priority = 'Medium',
      dataSizeMb,
      latencyRequirementMs = 100,
      memoryRequirementMb = 256,
      mode = 'Automatic'
    } = q.body;

    if (
      !name?.trim() ||
      !type ||
      !['Low', 'Medium', 'High'].includes(priority) ||
      !['Automatic', 'Cloud', 'Edge'].includes(mode) ||
      !(+dataSizeMb > 0) ||
      !(+latencyRequirementMs > 0) ||
      !(+memoryRequirementMb > 0)
    ) {
      return r.status(400).json({
        message: 'Enter task name/type and positive data, latency and memory requirements.'
      });
    }

    saved = await Task.create({
      name: name.trim(),
      type,
      priority,
      dataSizeMb: +dataSizeMb,
      latencyRequirementMs: +latencyRequirementMs,
      memoryRequirementMb: +memoryRequirementMb,
      status: 'Allocating'
    });

    // Obtain actual Cloud and Edge resource telemetry.
    const telemetry = await nodes();
    const benchmark = await latestBenchmarkSignal();

    const a = await fetch(AGENT + '/decide', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ task: saved.toObject(), telemetry, benchmark })
    });

    if (!a.ok) throw Error(await a.text());

    let decision = await a.json();

    if (mode !== 'Automatic') {
      decision = {
        ...decision,
        destination: mode,
        explanation: 'Manually allocated to ' + mode + ' by user selection.',
        trace: [
          ...(decision.trace || []),
          {
            step: 'Manual Override',
            selectedMode: mode,
            result: 'Destination set to ' + mode
          }
        ]
      };
    }

    saved.destination = decision.destination;
    saved.decisionReason = decision.explanation;
    saved.decisionTrace = decision.trace;
    saved.telemetry = telemetry;
    saved.status = 'Running';
    await saved.save();

    const base = decision.destination === 'Cloud' ? CLOUD : EDGE;

    const ex = await fetch(base + '/execute', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ task: saved.toObject() })
    });

    if (!ex.ok) throw Error('Executor failed');

    const execution = await ex.json();

    saved.execution = execution;
    saved.status = 'Completed';
    saved.completedAt = new Date();
    await saved.save();

    r.status(201).json({
      task: saved,
      decision,
      execution,
      telemetry,
      simulation: true
    });

  } catch (e) {
    if (saved) {
      saved.status = 'Failed';
      saved.decisionReason = e.message;
      await saved.save().catch(() => {});
    }

    r.status(502).json({ message: e.message });
  }
});


function benchmarkAverage(values) {
  return values.length
    ? +(values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(3)
    : null;
}

function benchmarkMedian(values) {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  const result = sorted.length % 2
    ? sorted[middle]
    : (sorted[middle - 1] + sorted[middle]) / 2;
  return +result.toFixed(3);
}

app.post('/api/benchmarks/run', async (q, r) => {
  try {
    const trialsPerNode = Number(q.body?.trialsPerNode ?? 5);
    const dataSizeMb = Number(q.body?.dataSizeMb ?? 50);

    if (
      !Number.isInteger(trialsPerNode) ||
      trialsPerNode < 1 ||
      trialsPerNode > 10 ||
      !Number.isFinite(dataSizeMb) ||
      dataSizeMb < 1 ||
      dataSizeMb > 1000
    ) {
      return r.status(400).json({
        message: 'Use 1–10 trials per node and a payload between 1 and 1000 MB.'
      });
    }

    const task = {
      name: 'Agentic Cloud Edge Benchmark',
      type: 'CPU Benchmark',
      dataSizeMb
    };

    const cloudTrials = [];
    const edgeTrials = [];

    async function executeTrial(node, baseUrl) {
      try {
        const response = await fetch(baseUrl + '/execute', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ task })
        });

        const result = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(result.message || result.detail || `HTTP ${response.status}`);
        }

        return {
          node,
          status: result.status || 'unknown',
          durationMs: result.durationMs,
          workUnits: result.workUnits,
          iterationsCompleted: result.iterationsCompleted,
          throughputUnitsPerSecond: result.throughputUnitsPerSecond,
          workloadType: result.workloadType,
          resultDigest: result.resultDigest,
          resourceBefore: result.resourceBefore,
          resourceAfter: result.resourceAfter
        };
      } catch (error) {
        return {
          node,
          status: 'failed',
          error: error.message
        };
      }
    }

    // Run paired trials, alternating the first executor.
    for (let i = 0; i < trialsPerNode; i++) {
      if (i % 2 === 0) {
        cloudTrials.push(await executeTrial('Cloud', CLOUD));
        edgeTrials.push(await executeTrial('Edge', EDGE));
      } else {
        edgeTrials.push(await executeTrial('Edge', EDGE));
        cloudTrials.push(await executeTrial('Cloud', CLOUD));
      }
    }

    const successful = [...cloudTrials, ...edgeTrials].filter(
      t => t.status === 'completed' && Number.isFinite(t.durationMs)
    );

    const cloudTimes = cloudTrials
      .filter(t => t.status === 'completed' && Number.isFinite(t.durationMs))
      .map(t => t.durationMs);

    const edgeTimes = edgeTrials
      .filter(t => t.status === 'completed' && Number.isFinite(t.durationMs))
      .map(t => t.durationMs);

    const cloudThroughput = cloudTrials
      .filter(t => t.status === 'completed' && Number.isFinite(t.throughputUnitsPerSecond))
      .map(t => t.throughputUnitsPerSecond);

    const edgeThroughput = edgeTrials
      .filter(t => t.status === 'completed' && Number.isFinite(t.throughputUnitsPerSecond))
      .map(t => t.throughputUnitsPerSecond);

    const allCompleted = successful.length === trialsPerNode * 2;

    const digests = successful.map(t => t.resultDigest);
    const digestMatch =
      allCompleted &&
      digests.every(Boolean) &&
      new Set(digests).size === 1;

    const comparisonValid = allCompleted && digestMatch;

    const benchmark = await Benchmark.create({
      name: 'Cloud vs Edge CPU Benchmark',
      dataSizeMb,
      trialsPerNode,
      cloudTrials,
      edgeTrials,
      cloudAverageMs: benchmarkAverage(cloudTimes),
      edgeAverageMs: benchmarkAverage(edgeTimes),
      cloudMedianMs: benchmarkMedian(cloudTimes),
      edgeMedianMs: benchmarkMedian(edgeTimes),
      cloudAverageThroughput: benchmarkAverage(cloudThroughput),
      edgeAverageThroughput: benchmarkAverage(edgeThroughput),
      digestMatch,
      comparisonValid,
      simulation: true
    });

    r.status(comparisonValid ? 201 : 207).json(benchmark);
  } catch (error) {
    console.error('Benchmark error:', error.message);
    r.status(500).json({ message: error.message });
  }
});

app.get('/api/benchmarks', async (_, r) => {
  try {
    const history = await Benchmark.find()
      .sort({ createdAt: -1 })
      .limit(20)
      .lean();

    r.json(history);
  } catch (error) {
    r.status(500).json({ message: error.message });
  }
});

app.get('/api/metrics', async (_, r) => {
  const ts = await Task.find({ status: 'Completed' }).lean();

  const c = ts.filter(t => t.destination === 'Cloud');
  const e = ts.filter(t => t.destination === 'Edge');

  const avg = a =>
    a.length
      ? +(a.reduce((s, t) => s + (t.execution?.durationMs || 0), 0) / a.length).toFixed(2)
      : 0;

  r.json({
    total: ts.length,
    cloud: c.length,
    edge: e.length,
    avgCloudMs: avg(c),
    avgEdgeMs: avg(e),
    recent: ts.slice(-20).map(t => ({
      name: t.name,
      destination: t.destination,
      durationMs: t.execution?.durationMs || 0,
      createdAt: t.createdAt
    })),
    simulation: true
  });
});

mongoose.connect(
  process.env.MONGO_URI || 'mongodb://localhost:27017/agentic_cloud_edge'
)
  .then(() => console.log('MongoDB connected'))
  .catch(e => console.error('MongoDB connection failed:', e.message));

app.listen(process.env.PORT || 5000, () =>
  console.log('API listening on port ' + (process.env.PORT || 5000))
);
