
import React, { useEffect, useMemo, useState } from "react";
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer,
  CartesianGrid, BarChart, Bar
} from "recharts";
import {
  BrainCircuit, LayoutDashboard, Send, Activity, History,
  Cloud, Server, Zap, RefreshCw, CheckCircle2, Gauge,
  Cpu, Database, Clock3, Search, ArrowUpRight, Bot,
  ShieldCheck, CircleDot, Menu, X
} from "lucide-react";

const API = import.meta.env.VITE_API_URL || "http://localhost:5001/api";

const initialTask = {
  name: "Video Object Detection",
  type: "Computer Vision",
  priority: "High",
  dataSizeMb: 250,
  latencyRequirementMs: 50,
  memoryRequirementMb: 512,
  mode: "Automatic"
};

const types = [
  "Computer Vision", "IoT Data Analysis", "Data Processing",
  "Model Training", "Real-time Detection", "Batch Analytics"
];

export default function App() {
  const [form, setForm] = useState(initialTask);
  const [tasks, setTasks] = useState([]);
  const [resources, setResources] = useState(null);
  const [metrics, setMetrics] = useState(null);
  const [last, setLast] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [active, setActive] = useState("overview");
  const [mobileMenu, setMobileMenu] = useState(false);
  const [apiOnline, setApiOnline] = useState(false);
  const [benchmarks, setBenchmarks] = useState([]);
  const [benchmarkBusy, setBenchmarkBusy] = useState(false);
  const [benchmarkTrials, setBenchmarkTrials] = useState(5);
  const [benchmarkSize, setBenchmarkSize] = useState(50);
  const [benchmarkNotice, setBenchmarkNotice] = useState("");

  async function load() {
    try {
      const [taskRes, resourceRes, metricRes, healthRes, benchmarkRes] = await Promise.all([
        fetch(API + "/tasks"),
        fetch(API + "/resources"),
        fetch(API + "/metrics"),
        fetch(API + "/health"),
        fetch(API + "/benchmarks")
      ]);

      if (!taskRes.ok || !resourceRes.ok || !metricRes.ok) {
        throw new Error("One or more backend services are unavailable.");
      }

      if (!healthRes.ok || !benchmarkRes.ok) {
        throw new Error("Backend analytics endpoints are unavailable.");
      }

      const [taskData, resourceData, metricData, benchmarkData] = await Promise.all([
        taskRes.json(), resourceRes.json(), metricRes.json(), benchmarkRes.json()
      ]);

      setTasks(taskData);
      setResources(resourceData);
      setMetrics(metricData);
      setBenchmarks(benchmarkData);
      setApiOnline(healthRes.ok);
      setError("");
    } catch (e) {
      setApiOnline(false);
      setError("Cannot connect to the backend. Check Docker services.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
    const timer = setInterval(load, 5000);
    return () => clearInterval(timer);
  }, []);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError("");

    try {
      const response = await fetch(API + "/tasks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form)
      });

      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "Task allocation failed");

      setLast(data);
      await load();
      setActive("overview");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function runBenchmark() {
    setBenchmarkBusy(true);
    setBenchmarkNotice("");
    setError("");

    try {
      const response = await fetch(API + "/benchmarks/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          trialsPerNode: Number(benchmarkTrials),
          dataSizeMb: Number(benchmarkSize)
        })
      });

      const data = await response.json();
      if (!response.ok) {
        throw new Error(data.message || "Benchmark execution failed.");
      }

      setBenchmarkNotice(
        data.comparisonValid
          ? "Benchmark completed. All trials passed and result digests match."
          : "Benchmark saved, but the comparison is incomplete or invalid. Inspect the trial history."
      );

      await load();
    } catch (e) {
      setBenchmarkNotice("Benchmark failed: " + e.message);
    } finally {
      setBenchmarkBusy(false);
    }
  }

  const latestBenchmark = benchmarks[0] || null;

  const benchmarkChartData = latestBenchmark ? [
    { name: "Cloud", duration: latestBenchmark.cloudAverageMs || 0 },
    { name: "Edge", duration: latestBenchmark.edgeAverageMs || 0 }
  ] : [];

  const filteredTasks = useMemo(() => {
    const q = search.toLowerCase();
    return tasks.filter(t =>
      [t.name, t.type, t.destination, t.status, t.priority]
        .some(v => String(v || "").toLowerCase().includes(q))
    );
  }, [tasks, search]);

  const chartData = (metrics?.recent || []).map((item, i) => ({
    run: `#${i + 1}`,
    duration: item.durationMs || 0,
    name: item.name,
    destination: item.destination
  }));

  const nodes = resources?.nodes || [];
  const edge = nodes.find(n => n.kind === "Edge");
  const cloud = nodes.find(n => n.kind === "Cloud");
  const simulation = resources?.simulation === true;

  function navigate(section) {
    setActive(section);
    setMobileMenu(false);
    document.getElementById(section)?.scrollIntoView({
      behavior: "smooth", block: "start"
    });
  }

  return (
    <div className="app-shell">
      {mobileMenu && <div className="mobile-overlay" onClick={() => setMobileMenu(false)} />}

      <aside className={`sidebar ${mobileMenu ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-icon"><BrainCircuit size={25}/></div>
          <div>AGENTIC<span>EDGE</span><small>INTELLIGENT ORCHESTRATION</small></div>
          <button className="mobile-close" onClick={() => setMobileMenu(false)}><X/></button>
        </div>

        <div className="side-label">WORKSPACE</div>
        <button className={`nav-item ${active === "overview" ? "selected" : ""}`} onClick={() => navigate("overview")}>
          <LayoutDashboard/> Overview
        </button>
        <button className={`nav-item ${active === "orchestration" ? "selected" : ""}`} onClick={() => navigate("orchestration")}>
          <Send/> Task Orchestration
        </button>
        <button className={`nav-item ${active === "infrastructure" ? "selected" : ""}`} onClick={() => navigate("infrastructure")}>
          <Activity/> Infrastructure
        </button>
        <button className={`nav-item ${active === "analytics" ? "selected" : ""}`} onClick={() => navigate("analytics")}>
          <Gauge/> Performance Analytics
        </button>
        <button className={`nav-item ${active === "ledger" ? "selected" : ""}`} onClick={() => navigate("ledger")}>
          <History/> Execution Ledger
        </button>

        <div className="sidebar-bottom">
          <div className="agent-avatar"><Bot size={21}/></div>
          <div><b>Hybrid Agent</b><small>{apiOnline ? "Backend connected" : "Connection unavailable"}</small></div>
          <span className={`connection-dot ${apiOnline ? "online" : ""}`}/>
          <div className="sidebar-note"><ShieldCheck size={14}/> Cloud + Edge control plane</div>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div className="topbar-left">
            <button className="mobile-menu" onClick={() => setMobileMenu(true)}><Menu/></button>
            <div>
              <div className="breadcrumb">PLATFORM <span>/</span> COMMAND CENTER</div>
              <h1>Infrastructure Overview</h1>
              <p>Monitor, allocate and orchestrate distributed workloads.</p>
            </div>
          </div>
          <div className="top-actions">
            <div className={`system-status ${apiOnline ? "status-online" : "status-offline"}`}>
              <i/> {apiOnline ? "SYSTEM ONLINE" : "SYSTEM OFFLINE"}
            </div>
            <button className="icon-button" onClick={load} title="Refresh dashboard"><RefreshCw size={17}/></button>
            <div className="profile-chip"><div>Z</div><span>Administrator<small>Control plane</small></span></div>
          </div>
        </header>

        {error && <div className="alert-error">{error}</div>}

        <section id="overview" className="section-block">
          <div className="welcome-row">
            <div>
              <div className="section-kicker">REAL-TIME CONTROL PLANE</div>
              <h2>Command Center</h2>
              <p>One place to monitor your Cloudâ€“Edge execution environment.</p>
            </div>
            <div className="updated-label"><CircleDot size={13}/> Auto refresh Â· 5 seconds</div>
          </div>

          <div className="stats-grid">
            <Stat icon={<Activity/>} label="Total Executions" value={metrics?.total ?? 0} note="Completed workloads" color="purple"/>
            <Stat icon={<Cloud/>} label="Cloud Executions" value={metrics?.cloud ?? 0} note="Cloud destination" color="blue"/>
            <Stat icon={<Server/>} label="Edge Executions" value={metrics?.edge ?? 0} note="Edge destination" color="green"/>
            <Stat icon={<Zap/>} label="Average Execution" value={formatDuration(metrics?.avgCloudMs, metrics?.avgEdgeMs)} note="Cloud / Edge average" color="orange"/>
          </div>
        </section>

        <section id="infrastructure" className="section-block">
          <div className="section-heading">
            <div><div className="section-kicker">RESOURCE OBSERVABILITY</div><h2>Infrastructure Health</h2></div>
            <span className={`feed-badge ${simulation ? "simulated" : "live-feed"}`}>
              <i/> {simulation ? "SIMULATED TELEMETRY" : "RESOURCE FEED"}
            </span>
          </div>

          <div className="infra-grid">
            <InfrastructureCard node={edge} type="Edge" icon={<Server/>}/>
            <InfrastructureCard node={cloud} type="Cloud" icon={<Cloud/>}/>
          </div>
          {!nodes.length && <div className="empty-state">Waiting for infrastructure telemetryâ€¦</div>}
        </section>

        <section className="main-grid">
          <div id="orchestration" className="surface task-panel">
            <div className="section-heading">
              <div><div className="section-kicker">WORKLOAD MANAGEMENT</div><h2>Submit New Task</h2></div>
              <span className="number-tag">01 / INPUT</span>
            </div>
            <form onSubmit={submit}>
              <label>Task name<input value={form.name} onChange={e => setForm({...form, name:e.target.value})} placeholder="Enter workload name" required/></label>
              <div className="form-row">
                <label>Workload type<select value={form.type} onChange={e => setForm({...form, type:e.target.value})}>{types.map(x => <option key={x}>{x}</option>)}</select></label>
                <label>Priority<select value={form.priority} onChange={e => setForm({...form, priority:e.target.value})}>{["High","Medium","Low"].map(x => <option key={x}>{x}</option>)}</select></label>
              </div>
              <label>Allocation strategy<select value={form.mode} onChange={e => setForm({...form, mode:e.target.value})}><option>Automatic</option><option>Cloud</option><option>Edge</option></select></label>
              <div className="form-row three-fields">
                <label>Payload (MB)<input type="number" min="1" value={form.dataSizeMb} onChange={e => setForm({...form,dataSizeMb:e.target.value})} required/></label>
                <label>Latency (ms)<input type="number" min="1" value={form.latencyRequirementMs} onChange={e => setForm({...form,latencyRequirementMs:e.target.value})} required/></label>
                <label>Memory (MB)<input type="number" min="1" value={form.memoryRequirementMb} onChange={e => setForm({...form,memoryRequirementMb:e.target.value})} required/></label>
              </div>
              <button className="submit-button" disabled={busy}>
                {busy ? <><RefreshCw className="spin"/> Allocating workloadâ€¦</> : <><Zap size={17}/> Execute intelligent allocation</>}
              </button>
            </form>
            <div className="form-hint"><ShieldCheck size={14}/> Automatic mode delegates destination selection to the allocation agent.</div>
          </div>

          <div className="surface decision-panel">
            <div className="section-heading">
              <div><div className="section-kicker">AGENT INTELLIGENCE</div><h2>Decision Insights</h2></div>
              <div className="ai-icon"><BrainCircuit/></div>
            </div>
            <div className="decision-flow">
              <FlowStep number="01" title="Observe" text="Inspect workload requirements and available node telemetry."/>
              <FlowStep number="02" title="Evaluate" text="Apply eligibility constraints and allocation policy."/>
              <FlowStep number="03" title="Execute" text="Dispatch workload and capture execution outcome."/>
            </div>
            {last?.decision ? (
              <div className="decision-result">
                <div className="result-heading"><CheckCircle2 size={18}/><b>{last.decision.destination} selected</b><span>{last.decision.llmAdvisoryUsed ? "LLM ADVISORY" : "AGENT POLICY"}</span></div>
                <p>{last.decision.explanation}</p>
                <div className="trace-list">{(last.decision.trace || []).map((item,i) => <div key={i}><i/>{item.step || item.stage || "Decision step"}{item.node ? " Â· " + item.node : ""}{item.score !== undefined ? " Â· Score " + item.score : ""}</div>)}</div>
                {last.execution && <div className="execution-result">Execution completed Â· {last.execution.durationMs ?? "â€”"} ms</div>}
              </div>
            ) : <div className="decision-placeholder"><Bot size={24}/><b>Waiting for a workload</b><span>Submit a task to inspect the agent's allocation decision and execution result.</span></div>}
          </div>
        </section>

        <section id="analytics" className="analytics-grid section-block">
          <div className="surface chart-panel">
            <div className="section-heading">
              <div><div className="section-kicker">EXECUTION PERFORMANCE</div><h2>Workload Duration</h2></div>
              <span className="chart-unit">Milliseconds</span>
            </div>
            <div className="chart-area">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData}>
                  <defs><linearGradient id="durationFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#9b83ff" stopOpacity={0.35}/><stop offset="100%" stopColor="#9b83ff" stopOpacity={0}/></linearGradient></defs>
                  <CartesianGrid stroke="#27334b" strokeDasharray="4 4" vertical={false}/>
                  <XAxis dataKey="run" stroke="#8190aa" tickLine={false}/>
                  <YAxis stroke="#8190aa" tickLine={false} axisLine={false}/>
                  <Tooltip contentStyle={{background:"#111b2e",border:"1px solid #35435e",borderRadius:10}}/>
                  <Area type="monotone" dataKey="duration" name="Duration" stroke="#a78bfa" strokeWidth={2.5} fill="url(#durationFill)"/>
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="surface chart-panel">
            <div className="section-heading">
              <div><div className="section-kicker">DESTINATION COMPARISON</div><h2>Cloud vs Edge</h2></div>
              <Gauge className="chart-icon"/>
            </div>
            <div className="chart-area">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={[{name:"Cloud",duration:metrics?.avgCloudMs || 0},{name:"Edge",duration:metrics?.avgEdgeMs || 0}]} barSize={44}>
                  <CartesianGrid stroke="#27334b" strokeDasharray="4 4" vertical={false}/>
                  <XAxis dataKey="name" stroke="#8190aa" tickLine={false}/>
                  <YAxis stroke="#8190aa" tickLine={false} axisLine={false}/>
                  <Tooltip contentStyle={{background:"#111b2e",border:"1px solid #35435e",borderRadius:10}}/>
                  <Bar dataKey="duration" name="Average ms" fill="#8e7bfa" radius={[7,7,0,0]}/>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </section>

        <section id="benchmark" className="surface benchmark-panel section-block">
          <div className="section-heading benchmark-heading">
            <div>
              <div className="section-kicker">REPEATABLE PERFORMANCE TESTING</div>
              <h2>Cloud vs Edge Benchmark</h2>
              <p>Run identical CPU workloads and compare measured execution results.</p>
            </div>
            <span className="number-tag">BENCHMARK ENGINE</span>
          </div>

          <div className="benchmark-controls">
            <label>Trials per node
              <select value={benchmarkTrials} onChange={e => setBenchmarkTrials(Number(e.target.value))} disabled={benchmarkBusy}>
                {[1,2,3,4,5,6,7,8,9,10].map(n => <option key={n} value={n}>{n} trial{n > 1 ? "s" : ""}</option>)}
              </select>
            </label>
            <label>Workload size (MB)
              <select value={benchmarkSize} onChange={e => setBenchmarkSize(Number(e.target.value))} disabled={benchmarkBusy}>
                {[10,25,50,100,250,500,1000].map(n => <option key={n} value={n}>{n} MB</option>)}
              </select>
            </label>
            <button className="submit-button benchmark-run" onClick={runBenchmark} disabled={benchmarkBusy}>
              {benchmarkBusy
                ? <><RefreshCw className="spin"/> Running benchmark…</>
                : <><Zap size={17}/> Run Cloud vs Edge Benchmark</>}
            </button>
          </div>

          {benchmarkNotice && (
            <div className={`benchmark-notice ${benchmarkNotice.startsWith("Benchmark failed") ? "failed" : "success"}`}>
              {benchmarkNotice.startsWith("Benchmark failed") ? <Activity size={16}/> : <CheckCircle2 size={16}/>}
              {benchmarkNotice}
            </div>
          )}

          {latestBenchmark ? (
            <>
              <div className="benchmark-status-row">
                <span className={`benchmark-validity ${latestBenchmark.comparisonValid ? "valid" : "invalid"}`}>
                  <i/>{latestBenchmark.comparisonValid ? "VALID COMPARISON" : "CHECK TRIAL RESULTS"}
                </span>
                <span className="benchmark-date">
                  Latest run · {new Date(latestBenchmark.createdAt).toLocaleString()}
                </span>
              </div>

              <div className="benchmark-stats">
                <div className="benchmark-stat">
                  <span>Cloud average</span>
                  <b>{latestBenchmark.cloudAverageMs ?? "—"} ms</b>
                  <small>Median {latestBenchmark.cloudMedianMs ?? "—"} ms</small>
                </div>
                <div className="benchmark-stat">
                  <span>Edge average</span>
                  <b>{latestBenchmark.edgeAverageMs ?? "—"} ms</b>
                  <small>Median {latestBenchmark.edgeMedianMs ?? "—"} ms</small>
                </div>
                <div className="benchmark-stat">
                  <span>Cloud throughput</span>
                  <b>{latestBenchmark.cloudAverageThroughput ? Math.round(latestBenchmark.cloudAverageThroughput).toLocaleString() : "—"}</b>
                  <small>Iterations / second</small>
                </div>
                <div className="benchmark-stat">
                  <span>Edge throughput</span>
                  <b>{latestBenchmark.edgeAverageThroughput ? Math.round(latestBenchmark.edgeAverageThroughput).toLocaleString() : "—"}</b>
                  <small>Iterations / second</small>
                </div>
              </div>

              <div className="benchmark-details-grid">
                <div className="benchmark-chart">
                  <div className="section-heading">
                    <div><div className="section-kicker">EXECUTION TIME</div><h3>Average duration comparison</h3></div>
                    <span className="chart-unit">Milliseconds</span>
                  </div>
                  <div className="chart-area">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={benchmarkChartData} barSize={55}>
                        <CartesianGrid stroke="#27334b" strokeDasharray="4 4" vertical={false}/>
                        <XAxis dataKey="name" stroke="#8190aa" tickLine={false}/>
                        <YAxis stroke="#8190aa" tickLine={false} axisLine={false}/>
                        <Tooltip contentStyle={{background:"#111b2e",border:"1px solid #35435e",borderRadius:10}}/>
                        <Bar dataKey="duration" name="Average ms" fill="#8e7bfa" radius={[7,7,0,0]}/>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="benchmark-verification">
                  <div className="section-kicker">RESULT INTEGRITY</div>
                  <h3>Execution verification</h3>
                  <div className="verification-line">
                    <span>Cloud trials</span><b>{latestBenchmark.cloudTrials?.filter(t => t.status === "completed").length || 0} / {latestBenchmark.trialsPerNode}</b>
                  </div>
                  <div className="verification-line">
                    <span>Edge trials</span><b>{latestBenchmark.edgeTrials?.filter(t => t.status === "completed").length || 0} / {latestBenchmark.trialsPerNode}</b>
                  </div>
                  <div className="verification-line">
                    <span>Digest match</span>
                    <b className={latestBenchmark.digestMatch ? "verified" : "unverified"}>
                      {latestBenchmark.digestMatch ? "Verified" : "Not verified"}
                    </b>
                  </div>
                  <div className="verification-line">
                    <span>Workload size</span><b>{latestBenchmark.dataSizeMb} MB</b>
                  </div>
                  <div className="digest-value">
                    <small>SHA-256 result digest</small>
                    <code>{latestBenchmark.cloudTrials?.find(t => t.resultDigest)?.resultDigest || "Unavailable"}</code>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="empty-state">
              <Gauge size={25}/>
              <b>No benchmark history yet</b>
              <span>Run a benchmark to compare Cloud and Edge execution performance.</span>
            </div>
          )}

          <div className="benchmark-history">
            <div className="section-heading">
              <div><div className="section-kicker">MONGODB RECORDS</div><h3>Benchmark History</h3></div>
              <span className="record-count">{benchmarks.length} SAVED RUNS</span>
            </div>
            <div className="table-container">
              <table>
                <thead><tr><th>DATE</th><th>WORKLOAD</th><th>TRIALS / NODE</th><th>CLOUD AVG</th><th>EDGE AVG</th><th>DIGEST</th><th>STATUS</th></tr></thead>
                <tbody>
                  {benchmarks.map(b => (
                    <tr key={b._id}>
                      <td>{b.createdAt ? new Date(b.createdAt).toLocaleString() : "—"}</td>
                      <td>{b.dataSizeMb} MB CPU</td>
                      <td>{b.trialsPerNode}</td>
                      <td>{b.cloudAverageMs ?? "—"} ms</td>
                      <td>{b.edgeAverageMs ?? "—"} ms</td>
                      <td>{b.digestMatch ? "Matched" : "Unverified"}</td>
                      <td><span className={`task-status ${b.comparisonValid ? "completed" : "failed"}`}>{b.comparisonValid ? "Valid" : "Review"}</span></td>
                    </tr>
                  ))}
                  {!benchmarks.length && <tr><td colSpan="7" className="empty-table">No saved benchmark runs.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
          <div className="form-hint"><ShieldCheck size={14}/> Measurements are from local Docker executors. They are repeatable workload benchmarks, not a physical cloud-versus-edge hardware comparison.</div>
        </section>

        <section id="ledger" className="surface ledger-panel section-block">
          <div className="section-heading ledger-heading">
            <div><div className="section-kicker">EXECUTION AUDIT TRAIL</div><h2>Recent Workloads</h2><p>Track submitted tasks and their execution destinations.</p></div>
            <div className="ledger-tools"><div className="search-box"><Search size={16}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search workloadsâ€¦"/></div><span className="record-count">{filteredTasks.length} RECORDS</span></div>
          </div>
          <div className="table-container">
            <table>
              <thead><tr><th>WORKLOAD</th><th>TYPE</th><th>PRIORITY</th><th>DESTINATION</th><th>STATUS</th><th>DURATION</th><th>SUBMITTED</th></tr></thead>
              <tbody>
                {filteredTasks.map(t => (
                  <tr key={t._id}>
                    <td><b>{t.name}</b><small>ID: {String(t._id).slice(-8)}</small></td>
                    <td>{t.type}</td>
                    <td><span className={`priority-pill ${String(t.priority).toLowerCase()}`}>{t.priority}</span></td>
                    <td><span className={`destination-pill ${String(t.destination || "").toLowerCase()}`}>{t.destination || "Pending"}</span></td>
                    <td><span className={`task-status ${String(t.status).toLowerCase()}`}>{t.status}</span></td>
                    <td>{t.execution?.durationMs != null ? `${t.execution.durationMs} ms` : "â€”"}</td>
                    <td>{t.createdAt ? new Date(t.createdAt).toLocaleString() : "â€”"}</td>
                  </tr>
                ))}
                {!filteredTasks.length && <tr><td colSpan="7" className="empty-table">{loading ? "Loading task historyâ€¦" : "No matching workloads found."}</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        <footer className="app-footer"><span><BrainCircuit size={15}/> AGENTICEDGE</span><span>HYBRID CLOUDâ€“EDGE ORCHESTRATION</span><span>CONTROL PLANE Â· 2026</span></footer>
      </main>
    </div>
  );
}

function Stat({icon,label,value,note,color}) {
  return <div className="stat-card"><div className={`stat-icon ${color}`}>{icon}</div><div className="stat-copy"><span>{label}</span><b>{value}</b><small>{note}</small></div><ArrowUpRight className="stat-arrow" size={16}/></div>;
}

function InfrastructureCard({node,type,icon}) {
  const available = node?.available !== false && !!node;
  return (
    <div className={`infra-card ${type.toLowerCase()}`}>
      <div className="infra-top"><div className="infra-title"><div className="infra-icon">{icon}</div><div><b>{type} Node</b><small>{node?.name || "Waiting for node data"}</small></div></div><span className={`node-status ${available ? "available" : "unavailable"}`}><i/>{available ? "AVAILABLE" : "OFFLINE"}</span></div>
      <div className="resource-line"><span><Cpu size={14}/> CPU utilization</span><b>{node ? `${node.cpuUsage}%` : "â€”"}</b></div>
      <div className="resource-track"><i style={{width:`${Math.min(100,Math.max(0,node?.cpuUsage || 0))}%`}}/></div>
      <div className="resource-line"><span><Database size={14}/> Memory utilization</span><b>{node ? `${node.memoryUsage}%` : "â€”"}</b></div>
      <div className="resource-track memory"><i style={{width:`${Math.min(100,Math.max(0,node?.memoryUsage || 0))}%`}}/></div>
      <div className="infra-bottom"><span><Activity size={14}/> Network latency</span><b>{node ? `${node.networkLatencyMs} ms` : "â€”"}</b></div>
    </div>
  );
}

function FlowStep({number,title,text}) {
  return <div className="flow-step"><span>{number}</span><div><b>{title}</b><small>{text}</small></div><CheckCircle2 size={16}/></div>;
}

function formatDuration(cloud,edge) {
  if (cloud == null && edge == null) return "â€”";
  return `${cloud ?? 0} / ${edge ?? 0} ms`;
}
