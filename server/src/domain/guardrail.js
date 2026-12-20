function rates(stats) {
  const errorPercent = stats.requests ? stats.errors * 100 / stats.requests : null;
  return { ...stats, errorPercent };
}

function delta(control, treatment) {
  if (!control.requests || !treatment.requests) return null;
  // Subtract fractions before conversion so equal cutoffs such as 7% - 3% stay at 4%.
  const c = BigInt(control.requests);
  const t = BigInt(treatment.requests);
  const difference = BigInt(treatment.errors) * c - BigInt(control.errors) * t;
  return Number(100n * difference) / Number(c * t);
}

export function evaluateGuardrail(flag, controlStats, treatmentStats) {
  const { guardrails: limits, state } = flag;
  const control = rates(controlStats);
  const treatment = rates(treatmentStats);
  const errorDeltaPercent = delta(control, treatment);
  const count = flag.runtime?.consecutiveBreaches ?? 0;
  const metrics = { control, treatment, errorDeltaPercent };
  const unchanged = (verdict) => ({
    ...metrics, verdict, consecutiveBreachesAfter: count, targetState: state, shouldTrip: false
  });

  if (Math.min(control.requests, treatment.requests) < limits.minSamplesPerVariant) {
    return unchanged("INSUFFICIENT_DATA");
  }
  const highControl = control.errorPercent >= limits.sharedOutageErrorPercent;
  if (highControl && treatment.errorPercent >= limits.sharedOutageErrorPercent &&
      Math.abs(errorDeltaPercent) < limits.maxErrorDeltaPercent) {
    return unchanged("SHARED_OUTAGE");
  }
  const errors = errorDeltaPercent > limits.maxErrorDeltaPercent;
  const slow = treatment.p95LatencyMs > control.p95LatencyMs * limits.maxLatencyRatio + limits.latencyOffsetMs;
  if (errors || slow) {
    const required = limits.consecutiveBreachesToTrip;
    const next = state === "CANARY" ? required : count + 1;
    const shouldTrip = next >= required;
    return {
      ...metrics, verdict: "FEATURE_REGRESSION", consecutiveBreachesAfter: next, shouldTrip,
      targetState: shouldTrip ? "TRIPPED" : "WARNING",
      triggerReason: errors ? "ERROR_DELTA_EXCEEDED" : "LATENCY_EXCEEDED"
    };
  }
  if (highControl && errorDeltaPercent < -limits.maxErrorDeltaPercent) {
    return unchanged("BASELINE_ANOMALY");
  }
  return {
    ...unchanged("HEALTHY"), consecutiveBreachesAfter: 0,
    targetState: state === "WARNING" ? "ACTIVE" : state
  };
}
