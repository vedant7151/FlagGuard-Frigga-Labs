import { evaluateGuardrail } from "../domain/guardrail.js";
import { precedingChange } from "../domain/correlation.js";
import { AuditLog } from "../models/AuditLog.js";
import { Flag } from "../models/Flag.js";
import { MetricWindow } from "../models/MetricWindow.js";
import { demoFlags } from "./demo.js";

export function buildDemoHistory(now = new Date()) {
  const ago = (seconds) => new Date(now.getTime() - seconds * 1000);
  const flags = demoFlags.map((data) => new Flag({ ...data, createdAt: ago(600) }));
  const events = [];
  const windows = [];
  const control = { requests: 500, errors: 3, p95LatencyMs: 150 };

  for (const flag of flags) {
    const flagKey = flag.key;
    const audit = (action, createdAt, fields) => {
      const event = new AuditLog({
        flagKey, source: "seed", actor: "system", isConfigChange: false, action, createdAt, ...fields
      });
      events.push(event);
      return event;
    };
    if (flag.state === "OFF") continue;
    const ramped = flagKey === "ai-recommendations";
    if (ramped) {
      audit("ROLLOUT_CHANGED", ago(180), {
        isConfigChange: true, summary: "Rollout increased from 20% to 50%",
        before: { rolloutPercent: 20 }, after: { rolloutPercent: 50 }
      });
    }

    const treatment = { ...control, errors: ramped ? 46 : 4, p95LatencyMs: flag.state === "CANARY" ? 650 : 160 };
    let last;
    let state = "ACTIVE";
    for (const seconds of [90, 80, 70]) {
      const metrics = evaluateGuardrail({ guardrails: flag.guardrails, runtime: flag.runtime, state }, control, treatment);
      const windowEnd = ago(seconds - 10);
      last = new MetricWindow({
        ...metrics, flagKey, windowStart: ago(seconds), windowEnd, source: "seed", createdAt: windowEnd
      });
      windows.push(last);
      state = metrics.targetState;
      flag.runtime.consecutiveBreaches = metrics.consecutiveBreachesAfter;
      flag.runtime.lastVerdict = metrics.verdict;
      flag.runtime.lastWindowEnd = windowEnd;
      flag.runtime.lastEvaluatedAt = windowEnd;
    }
    if (state !== "TRIPPED") continue;

    const recovering = flag.state === "CANARY";
    flag.lastTripSnapshot = {
      trippedAt: last.windowEnd, windowId: last._id, windowStart: last.windowStart, windowEnd: last.windowEnd,
      triggerReason: last.triggerReason, controlErrorPercent: last.control.errorPercent,
      treatmentErrorPercent: last.treatment.errorPercent, errorDeltaPercent: last.errorDeltaPercent,
      controlP95Ms: last.control.p95LatencyMs, treatmentP95Ms: last.treatment.p95LatencyMs,
      precedingChange: precedingChange(events, flagKey, last.windowStart),
      acknowledged: recovering, acknowledgedBy: recovering ? "system" : null
    };
    audit("AUTO_TRIPPED", last.windowEnd, {
      summary: last.triggerReason, before: { state: "WARNING" },
      after: { state: "TRIPPED", lastTripSnapshot: {
        precedingChange: flag.lastTripSnapshot.precedingChange, windowStart: last.windowStart
      } },
      metadata: { windowId: last._id, verdict: last.verdict }
    });
    if (recovering) {
      flag.runtime.canaryStageStartedAt = now;
      audit("CANARY_STARTED", now, {
        summary: "Acknowledged latency regression", before: { state: "TRIPPED" },
        after: { state: "CANARY", canaryStage: flag.canaryStage }
      });
    }
  }
  return { flags, events, windows };
}
