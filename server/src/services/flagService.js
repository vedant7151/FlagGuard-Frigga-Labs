import { Flag } from "../models/Flag.js";
import { AuditLog } from "../models/AuditLog.js";
import { MetricWindow, recentWindows } from "../models/MetricWindow.js";
import { transition, InvalidTransitionError } from "../domain/lifecycle.js";

export class MissingFlagError extends Error {}

export async function flagDetail(key) {
  const flag = await Flag.findOne({ key });
  if (!flag) throw new MissingFlagError();
  return { ...publicFlag(flag), recentWindows: await recentWindows(key) };
}

export function publicFlag(document) {
  const { pendingAudit, pendingWindow, _id, __v, ...data } = document.toObject();
  return data;
}

async function deliver(flagId, event) {
  await AuditLog.updateOne({ _id: event._id }, { $setOnInsert: event }, { upsert: true });
  await Flag.updateOne({ _id: flagId }, { $pull: { pendingAudit: { _id: event._id } } },
    { timestamps: false });
}

export async function drainPending(flag) {
  const window = flag.pendingWindow;
  if (window) {
    await MetricWindow.updateOne({ _id: window._id }, { $setOnInsert: window }, { upsert: true });
    // A concurrent retry must never clear a later window.
    await Flag.updateOne({ _id: flag._id, "pendingWindow._id": window._id },
      { $unset: { pendingWindow: 1 } }, { timestamps: false });
  }
  for (const event of flag.pendingAudit ?? []) await deliver(flag._id, event);
}

export async function retryAudit() {
  const queued = Flag.find({ $or: [
    { "pendingAudit.0": { $exists: true } }, { pendingWindow: { $exists: true } }
  ] }).select("_id pendingAudit pendingWindow").lean();
  for await (const flag of queued) await drainPending(flag);
}

export async function persist(flag, before, action, actor, reason, isConfigChange, window) {
  const full = flag.rolloutPercent === 100 && ["ACTIVE", "WARNING"].includes(flag.state);
  flag.atFullRolloutSince = full ? flag.atFullRolloutSince ?? new Date() : null;
  if (window) flag.pendingWindow = window;
  const event = action && new AuditLog({
    flagKey: flag.key, action, actor, summary: reason || action, source: window ? "auto" : "manual",
    before, after: publicFlag(flag), isConfigChange,
    metadata: window && { windowId: window._id, verdict: window.verdict }
  }).toObject();
  if (event) flag.pendingAudit.push(event);
  // Commit counters, pending measurement and any audit event in one version-checked write.
  await flag.save();
  try {
    await drainPending({ _id: flag._id, pendingWindow: window, pendingAudit: event ? [event] : [] });
  } catch {
    console.warn("Flag history delivery deferred until retry.");
  }
  return publicFlag(flag);
}

export function createFlag({ actor, reason, ...data }) {
  const flag = new Flag({
    criticality: "non-critical", rolloutPercent: 0, ...data,
    state: "DRAFT", savedRolloutPercent: data.rolloutPercent ?? 0
  });
  return persist(flag, null, "CREATED", actor, reason, true);
}

export async function forUpdate(key) {
  const flag = await Flag.findOne({ key }).select("+pendingAudit +pendingWindow");
  if (!flag) throw new MissingFlagError();
  if (flag.state === "ARCHIVED") throw new InvalidTransitionError("Archived flags are read-only.");
  return flag;
}

export async function patchFlag(key, { actor, reason, ...changes }) {
  const flag = await forUpdate(key);
  const before = publicFlag(flag);
  const locked = ["TRIPPED", "CANARY"].includes(flag.state) || flag.runtime?.recoveryPaused;
  if (locked && changes.rolloutPercent !== undefined) {
    throw new InvalidTransitionError("Rollout is locked during trip and recovery.");
  }
  for (const field of ["overrides", "guardrails"]) {
    if (changes[field]) changes[field] = { ...before[field], ...changes[field] };
  }
  flag.set(changes);
  if (flag.state === "CANARY") {
    flag.runtime.canaryHealthyWindows = 0;
    flag.runtime.canaryStageStartedAt = new Date();
  }
  if (changes.rolloutPercent !== undefined) flag.savedRolloutPercent = changes.rolloutPercent;
  const action = changes.rolloutPercent !== undefined ? "ROLLOUT_CHANGED"
    : changes.rules ? "RULE_CHANGED" : "UPDATED_CONFIG";
  return persist(flag, before, action, actor, reason, true);
}

export async function transitionFlag(key, command) {
  const flag = await forUpdate(key);
  const before = publicFlag(flag);
  const next = transition(before, command);
  for (const field of ["state", "runtime", "canaryStage", "rolloutPercent", "savedRolloutPercent", "lastTripSnapshot"]) {
    flag.set(field, next[field]);
  }
  let action = "STATE_CHANGED";
  if (next.state === "OFF" || next.state === "TRIPPED") action = "MANUAL_KILL";
  if (next.state === "CANARY") action = "CANARY_STARTED";
  if (before.state === "CANARY" && ["ACTIVE", "CANARY"].includes(next.state)) action = "CANARY_PROMOTED";
  return persist(flag, before, action, command.actor, command.reason, false);
}
