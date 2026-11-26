import mongoose from 'mongoose';

const trialSchema = new mongoose.Schema({
  node: String,
  status: String,
  durationMs: Number,
  workUnits: Number,
  iterationsCompleted: Number,
  throughputUnitsPerSecond: Number,
  workloadType: String,
  error: String,
  resultDigest: String,
  resourceBefore: mongoose.Schema.Types.Mixed,
  resourceAfter: mongoose.Schema.Types.Mixed
}, { _id: false });

const benchmarkSchema = new mongoose.Schema({
  name: { type: String, default: 'Cloud vs Edge Benchmark' },
  dataSizeMb: Number,
  trialsPerNode: Number,
  cloudTrials: [trialSchema],
  edgeTrials: [trialSchema],
  cloudAverageMs: Number,
  edgeAverageMs: Number,
  cloudMedianMs: Number,
  edgeMedianMs: Number,
  cloudAverageThroughput: Number,
  edgeAverageThroughput: Number,
  digestMatch: Boolean,
  comparisonValid: Boolean,
  simulation: { type: Boolean, default: true },
  createdAt: { type: Date, default: Date.now }
}, { versionKey: false });

export default mongoose.models.Benchmark ||
  mongoose.model('Benchmark', benchmarkSchema);
