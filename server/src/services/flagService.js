import { Flag } from "../models/Flag.js";
import { AuditLog } from "../models/AuditLog.js";
import { transition, InvalidTransitionError } from "../domain/lifecycle.js";

export class MissingFlagError extends Error {}

export async function flagDetail(key) {
  const flag = await Flag.findOne({ key });
  if (!flag) throw new MissingFlagError();
  const recentWindows = await Flag.db.collection("metric_windows")
    .find({ flagKey: key }, { projection: { _id: 0 } })
    .sort({ windowStart: -1 }).limit(10).toArray();
  return { ...publicFlag(flag), recentWindows };
}

export function publicFlag(document) {
  const { pendingAudit, _id, __v, ...data } = document.toObject();
  return data;
}

async function deliver(flagId, event) {
  await AuditLog.updateOne({ _id: event._id }, { $setOnInsert: event }, { upsert: true });
  await Flag.updateOne({ _id: flagId }, { $pull: { pendingAudit: { _id: event._id } } },
    { timestamps: false });
}

export async function retryAudit() {
  const queued = Flag.find({ "pendingAudit.0": { $exists: true } }).select("_id pendingAudit").lean();
  for await (const flag of queued) {
    for (const event of flag.pendingAudit) await deliver(flag._id, event);
  }
}

async function persist(flag, before, action, actor, reason, isConfigChange) {
  const full = flag.rolloutPercent === 100 && ["ACTIVE", "WARNING"].includes(flag.state);
  flag.atFullRolloutSince = full ? flag.atFullRolloutSince ?? new Date() : null;
  const after = publicFlag(flag);
  const event = new AuditLog({
    flagKey: flag.key, action, actor, summary: reason || action,
    before, after, isConfigChange
  }).toObject();
  // One version-checked write saves both the change and its durable audit event.
  flag.pendingAudit.push(event);
  await flag.save();
  try {
    await deliver(flag._id, event);
  } catch {
    console.warn("Audit delivery deferred until restart.");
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

async function forUpdate(key) {
  const flag = await Flag.findOne({ key }).select("+pendingAudit");
  if (!flag) throw new MissingFlagError();
  if (flag.state === "ARCHIVED") throw new InvalidTransitionError("Archived flags are read-only.");
  return flag;
}

export async function patchFlag(key, { actor, reason, ...changes }) {
  const flag = await forUpdate(key);
  const before = publicFlag(flag);
  if (["TRIPPED", "CANARY"].includes(flag.state) && changes.rolloutPercent !== undefined) {
    throw new InvalidTransitionError("Rollout is locked during trip and recovery.");
  }
  for (const field of ["overrides", "guardrails"]) {
    if (changes[field]) changes[field] = { ...before[field], ...changes[field] };
  }
  flag.set(changes);
  if (flag.state === "CANARY") flag.runtime.canaryHealthyWindows = 0;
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
