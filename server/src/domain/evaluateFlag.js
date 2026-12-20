import { computeBucket } from "./bucket.js";
import { matchesRule } from "./rules.js";

export function evaluateFlag(flag, context, workspace) {
  const trace = [];
  function targeted(variant, reason, bucket = null, percent = null) {
    if (flag.state !== "CANARY" || variant !== "treatment") {
      return finish(variant, reason, bucket, percent);
    }
    // All treatment paths share one cohort, even when a rule has its own bucket.
    const cohort = computeBucket(flag.key, context.userId);
    const cap = Math.min(flag.rolloutPercent, flag.canaryStage);
    trace.push(`${reason} selected treatment. Canary bucket ${cohort}, cap ${cap}%`);
    return cohort < cap
      ? finish("treatment", reason, cohort, cap)
      : finish("control", "CANARY_CAP", cohort, cap);
  }

  function finish(variant, reason, bucket = null, effectivePercent = null) {
    trace.push(`${reason}: ${variant}`);
    return {
      flagKey: flag.key, flagState: flag.state, variant, value: flag[variant + "Value"],
      reason, bucket, effectivePercent, trace
    };
  }

  const emergency = workspace.emergencyDegradeMode;
  trace.push(emergency ? `Emergency mode enabled for non-critical flags (flag is ${flag.criticality})`
    : "Emergency mode is off");
  if (emergency && flag.criticality === "non-critical") {
    return finish("fallback", "EMERGENCY_DEGRADE_MODE");
  }

  trace.push(`Flag state is ${flag.state}`);
  switch (flag.state) {
    case "DRAFT": return finish("control", "FLAG_IN_DRAFT");
    case "OFF":
    case "ARCHIVED": return finish("fallback", "FLAG_DISABLED");
    case "TRIPPED": return finish("fallback", "FLAG_TRIPPED_SAFE_MODE");
  }

  const userId = context?.userId;
  if (typeof userId !== "string" || !userId.trim()) {
    return finish("fallback", "MISSING_USER_CONTEXT");
  }
  if (flag.overrides?.blockUserIds?.includes(userId)) return finish("control", "OVERRIDE_BLOCKED");
  if (flag.overrides?.allowUserIds?.includes(userId)) return targeted("treatment", "OVERRIDE_ALLOWED");
  trace.push("No explicit user override");

  for (const rule of flag.rules ?? []) {
    const matched = matchesRule(rule, context);
    trace.push(`Rule "${rule.name}" ${matched ? "matched" : "did not match"}`);
    if (!matched) continue;
    const percent = rule.rolloutPercent ?? 100;
    if (percent === 100) return targeted(rule.serveVariant, "RULE_MATCH");
    const bucket = computeBucket(`${flag.key}:${rule.id}`, userId);
    trace.push(`Rule bucket ${bucket}, allocation ${percent}%`);
    if (bucket >= percent) return finish("control", "RULE_ROLLOUT_CONTROL", bucket, percent);
    return targeted(rule.serveVariant, "RULE_MATCH", bucket, percent);
  }

  let percent = flag.rolloutPercent;
  if (flag.state === "CANARY") {
    percent = Math.min(percent, flag.canaryStage);
    trace.push(`Canary cap is ${flag.canaryStage}%`);
  }
  const bucket = computeBucket(flag.key, userId);
  const included = bucket < percent;
  trace.push(`Bucket ${bucket} ${included ? "<" : ">="} ${percent}% rollout`);
  return included
    ? finish("treatment", "PERCENTAGE_ROLLOUT_MATCH", bucket, percent)
    : finish("control", "PERCENTAGE_ROLLOUT_CONTROL", bucket, percent);
}
