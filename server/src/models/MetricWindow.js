import mongoose from "mongoose";

const sample = {
  requests: { type: Number, required: true },
  errors: { type: Number, required: true },
  p95LatencyMs: { type: Number, required: true },
  errorPercent: Number
};

const schema = new mongoose.Schema({
  flagKey: { type: String, required: true },
  windowStart: { type: Date, required: true },
  windowEnd: { type: Date, required: true },
  source: { type: String, default: "api" },
  control: sample,
  treatment: sample,
  errorDeltaPercent: Number,
  verdict: { type: String, required: true },
  consecutiveBreachesAfter: Number,
  triggerReason: String,
  notes: String,
  createdAt: { type: Date, default: Date.now }
}, { collection: "metric_windows", versionKey: false });

schema.index({ flagKey: 1, windowEnd: -1 });
schema.index({ flagKey: 1, windowStart: 1 }, { unique: true });

export const MetricWindow = mongoose.model("MetricWindow", schema);

export function recentWindows(flagKey, limit = 10) {
  return MetricWindow.find({ flagKey }, { _id: 0 }).sort({ windowEnd: -1 }).limit(limit).lean();
}
