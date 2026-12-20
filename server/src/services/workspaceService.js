import { states } from "../domain/lifecycle.js";
import { Workspace } from "../models/Workspace.js";
import { Flag } from "../models/Flag.js";
import { AuditLog } from "../models/AuditLog.js";
import { MetricWindow } from "../models/MetricWindow.js";
import { demoFlags, demoWorkspace } from "../seed/demo.js";
import { buildDemoHistory } from "../seed/demoHistory.js";

export class MissingWorkspaceError extends Error {}

function metadata(workspace) {
  const { slug, name, emergencyDegradeMode, emergencyActivatedAt, emergencyReason, updatedBy } = workspace;
  return { slug, name, emergencyDegradeMode, emergencyActivatedAt, emergencyReason, updatedBy };
}

async function getWorkspace() {
  const workspace = await Workspace.findOne({ slug: demoWorkspace.slug }).select("+pendingAudit +resetPending");
  if (!workspace) throw new MissingWorkspaceError();
  return workspace;
}

export async function workspaceSummary() {
  const workspace = await getWorkspace();
  const groups = await Flag.aggregate([
    { $group: { _id: { state: "$state", criticality: "$criticality" }, count: { $sum: 1 } } }
  ]);
  const byState = Object.fromEntries(states.map((state) => [state, 0]));
  const byCriticality = { critical: 0, "non-critical": 0 };
  let total = 0;
  for (const { _id, count } of groups) {
    total += count;
    byState[_id.state] += count;
    byCriticality[_id.criticality] += count;
  }
  return { ...metadata(workspace), summary: { total, byState, byCriticality, archived: byState.ARCHIVED } };
}

async function deliver(workspaceId, event) {
  await AuditLog.updateOne({ _id: event._id }, { $setOnInsert: event }, { upsert: true });
  await Workspace.updateOne({ _id: workspaceId }, { $pull: { pendingAudit: { _id: event._id } } },
    { timestamps: false });
}

export async function retryWorkspaceAudit() {
  const queued = Workspace.find({ "pendingAudit.0": { $exists: true } }).select("_id pendingAudit").lean();
  for await (const workspace of queued) {
    for (const event of workspace.pendingAudit) await deliver(workspace._id, event);
  }
}

async function saveChange(workspace, before, action, reason) {
  const after = metadata(workspace);
  const event = new AuditLog({
    flagKey: null, action, actor: workspace.updatedBy, summary: reason, before, after, isConfigChange: false
  });
  await event.validate();
  const record = event.toObject();
  workspace.pendingAudit.push(record);
  await workspace.save();
  try {
    await deliver(workspace._id, record);
  } catch {
    console.warn("Workspace audit delivery deferred until restart.");
  }
  return after;
}

export async function setEmergency({ enabled, actor, reason }) {
  const workspace = await getWorkspace();
  const before = metadata(workspace);
  if (before.emergencyDegradeMode === enabled) return before;
  workspace.emergencyDegradeMode = enabled;
  workspace.emergencyActivatedAt = enabled ? new Date() : null;
  workspace.emergencyReason = enabled ? reason : null;
  workspace.updatedBy = actor;
  return saveChange(workspace, before, enabled ? "EMERGENCY_MODE_ON" : "EMERGENCY_MODE_OFF", reason);
}

export async function resetDemo(actor, onStarted) {
  const workspace = await getWorkspace();
  const before = metadata(workspace);
  const { flags, windows, events } = buildDemoHistory();
  await Promise.all([...flags, ...windows, ...events].map((document) => document.validate()));

  // Standalone MongoDB cannot commit multiple collections atomically. Keep the
  // workspace unavailable until a complete reset succeeds, including on retry.
  workspace.resetPending = true;
  await workspace.save();
  onStarted();
  const scope = { $in: demoFlags.map(({ key }) => key) };
  await Flag.deleteMany({ key: scope });
  await MetricWindow.deleteMany({ flagKey: scope });
  await AuditLog.deleteMany({ flagKey: scope });
  await Flag.insertMany(flags);
  await MetricWindow.insertMany(windows);
  await AuditLog.insertMany(events);

  workspace.set({
    ...demoWorkspace, emergencyDegradeMode: false, emergencyActivatedAt: null,
    emergencyReason: null, updatedBy: actor, resetPending: false
  });
  return saveChange(workspace, before, "DEMO_RESET", "Restored ShopFlow demo flags and history");
}
