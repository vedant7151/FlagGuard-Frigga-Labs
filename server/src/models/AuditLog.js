import mongoose from "mongoose";

const auditSchema = new mongoose.Schema({
  flagKey: { type: String, required: true },
  action: { type: String, required: true },
  actor: { type: String, required: true },
  source: { type: String, default: "manual" },
  summary: String,
  before: mongoose.Schema.Types.Mixed,
  after: mongoose.Schema.Types.Mixed,
  isConfigChange: Boolean,
  createdAt: { type: Date, default: Date.now }
}, { collection: "audit_logs" });

auditSchema.index({ flagKey: 1, createdAt: -1 });
auditSchema.index({ action: 1, createdAt: -1 });
auditSchema.index({ isConfigChange: 1, flagKey: 1, createdAt: -1 });

export const AuditLog = mongoose.model("AuditLog", auditSchema);
