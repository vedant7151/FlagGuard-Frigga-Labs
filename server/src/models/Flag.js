import mongoose from "mongoose";
import { states } from "../domain/lifecycle.js";

const requiredText = { type: String, trim: true, required: true };
const percent = { type: Number, min: 0, max: 100, required: true, validate: Number.isInteger };
const conditionSchema = new mongoose.Schema({
  attribute: {
    ...requiredText,
    validate: (path) => path.split(".").every((part) =>
      part && !part.startsWith("$") && !["__proto__", "prototype", "constructor"].includes(part))
  },
  operator: { type: String, required: true, enum: ["eq", "neq", "in", "not_in", "contains"] },
  value: { type: mongoose.Schema.Types.Mixed, required: true }
}, { _id: false });

const ruleSchema = new mongoose.Schema({
  id: requiredText,
  name: requiredText,
  conditions: { type: [conditionSchema], required: true, validate: (items) => items.length > 0 },
  serveVariant: { type: String, required: true, enum: ["control", "treatment", "fallback"] },
  rolloutPercent: { ...percent, default: 100 }
}, { _id: false });

const flagSchema = new mongoose.Schema({
  key: { ...requiredText, unique: true, match: /^[a-z0-9]+(-[a-z0-9]+)*$/, minlength: 3, maxlength: 64 },
  name: requiredText,
  description: String,
  owner: String,
  state: {
    type: String, required: true, index: true,
    enum: states
  },
  criticality: { type: String, required: true, index: true, enum: ["critical", "non-critical"] },
  rolloutPercent: percent,
  savedRolloutPercent: percent,
  canaryStage: {
    type: Number, enum: [5, 25], default: null,
    required() { return this.state === "CANARY"; }
  },
  controlValue: requiredText,
  treatmentValue: requiredText,
  fallbackValue: requiredText,
  overrides: { allowUserIds: [String], blockUserIds: [String] },
  rules: [ruleSchema],
  guardrails: {
    maxErrorDeltaPercent: { type: Number, min: 0.1, max: 100, default: 4 },
    maxTreatmentErrorPercent: { type: Number, min: 0.1, max: 100, default: 8 },
    maxLatencyRatio: { type: Number, min: 0.1, max: 100, default: 2 },
    latencyOffsetMs: { type: Number, min: 1, max: 60000, default: 250 },
    sharedOutageErrorPercent: { type: Number, min: 0.1, max: 100, default: 10 },
    minSamplesPerVariant: { type: Number, min: 1, max: 1000, default: 10, validate: Number.isInteger },
    consecutiveBreachesToTrip: { type: Number, min: 1, max: 10, default: 3, validate: Number.isInteger }
  },
  runtime: {
    recoveryPaused: { type: Boolean, default: false },
    consecutiveBreaches: { type: Number, default: 0 },
    canaryHealthyWindows: { type: Number, default: 0 },
    sharedOutageDetected: { type: Boolean, default: false },
    lastVerdict: String,
    lastEvaluatedAt: Date,
    lastWindowEnd: Date,
    canaryStageStartedAt: Date
  },
  lastTripSnapshot: { type: mongoose.Schema.Types.Mixed, default: null },
  atFullRolloutSince: { type: Date, default: null },
  pendingAudit: { type: [mongoose.Schema.Types.Mixed], select: false },
  pendingWindow: { type: mongoose.Schema.Types.Mixed, select: false }
}, { timestamps: true, optimisticConcurrency: true });

export const Flag = mongoose.model("Flag", flagSchema);
