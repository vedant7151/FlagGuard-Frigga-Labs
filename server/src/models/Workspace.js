import mongoose from "mongoose";

const workspaceSchema = new mongoose.Schema({
  slug: { type: String, required: true, unique: true },
  name: { type: String, required: true, trim: true },
  emergencyDegradeMode: { type: Boolean, default: false },
  emergencyActivatedAt: { type: Date, default: null },
  emergencyReason: { type: String, default: null },
  updatedBy: { type: String, default: "system" },
  resetPending: { type: Boolean, default: false, select: false },
  pendingAudit: { type: [mongoose.Schema.Types.Mixed], select: false }
}, { timestamps: true, optimisticConcurrency: true });

export const Workspace = mongoose.model("Workspace", workspaceSchema);
