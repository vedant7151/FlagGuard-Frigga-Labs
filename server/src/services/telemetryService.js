import { evaluateGuardrail } from "../domain/guardrail.js";
import { precedingChange } from "../domain/correlation.js";
import { transition } from "../domain/lifecycle.js";
import { MetricWindow, recentWindows } from "../models/MetricWindow.js";
import { Flag } from "../models/Flag.js";
import { AuditLog } from "../models/AuditLog.js";
import { drainPending, forUpdate, MissingFlagError, persist, publicFlag } from "./flagService.js";

export class WindowConflictError extends Error {}

export async function history(flagKey, limit) {
  if (!await Flag.exists({ key: flagKey })) throw new MissingFlagError();
  return recentWindows(flagKey, limit);
}

async function tripDetails(window) {
  const { flagKey, windowStart, control, treatment, errorDeltaPercent } = window;
  const events = await AuditLog.find({ flagKey, isConfigChange: true, createdAt: { $lte: windowStart } })
    .sort({ createdAt: -1, _id: -1 }).limit(1).lean();
  return {
    windowId: window._id, windowStart, windowEnd: window.windowEnd,
    controlErrorPercent: control.errorPercent, treatmentErrorPercent: treatment.errorPercent,
    controlP95Ms: control.p95LatencyMs, treatmentP95Ms: treatment.p95LatencyMs,
    errorDeltaPercent, precedingChange: precedingChange(events, flagKey, windowStart)
  };
}

export async function ingestWindow(input, source = "api") {
  const flag = await forUpdate(input.flagKey);
  const before = publicFlag(flag);
  const { state, runtime } = before;
  if (!["ACTIVE", "WARNING", "CANARY"].includes(state)) {
    throw new WindowConflictError("Flag is not serving traffic.");
  }
  await drainPending(flag);
  if (runtime.lastWindowEnd && input.windowStart < runtime.lastWindowEnd) {
    throw new WindowConflictError("Window overlaps or precedes accepted telemetry.");
  }
  const stageStart = runtime.canaryStageStartedAt ?? before.createdAt;
  if (state === "CANARY" && stageStart && input.windowStart < stageStart) {
    throw new WindowConflictError("Window predates the current recovery stage.");
  }

  const now = new Date();
  const { targetState, shouldTrip, ...metrics } = evaluateGuardrail(before, input.control, input.treatment);
  const window = new MetricWindow({ ...input, ...metrics, source, createdAt: now }).toObject();
  const { verdict, triggerReason, consecutiveBreachesAfter } = metrics;
  let action;
  if (targetState !== state) {
    const next = transition(before, { targetState, reason: triggerReason ?? verdict }, now);
    flag.set({ state: next.state, canaryStage: next.canaryStage, savedRolloutPercent: next.savedRolloutPercent,
      runtime: next.runtime });
    action = "STATE_CHANGED";
    if (shouldTrip) {
      flag.lastTripSnapshot = { ...next.lastTripSnapshot, ...await tripDetails(window) };
      action = "AUTO_TRIPPED";
    }
  }
  if (verdict === "SHARED_OUTAGE") {
    if (!runtime.sharedOutageDetected) action = "SHARED_OUTAGE_DETECTED";
    flag.runtime.sharedOutageDetected = true;
  }
  if (verdict === "HEALTHY") {
    flag.runtime.sharedOutageDetected = false;
    if (state === "CANARY") flag.runtime.canaryHealthyWindows += 1;
  }
  flag.runtime.lastVerdict = verdict;
  flag.runtime.lastEvaluatedAt = now;
  flag.runtime.lastWindowEnd = input.windowEnd;
  flag.runtime.consecutiveBreaches = consecutiveBreachesAfter;
  await persist(flag, before, action, "guardrail-engine", triggerReason ?? verdict, false, window);
  return { window, verdict, state: flag.state };
}
