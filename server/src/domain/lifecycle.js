const transitions = {
  DRAFT: ["ACTIVE", "OFF", "ARCHIVED"],
  ACTIVE: ["WARNING", "TRIPPED", "OFF", "ARCHIVED"],
  WARNING: ["ACTIVE", "TRIPPED", "OFF"],
  TRIPPED: ["CANARY", "OFF", "ARCHIVED"],
  CANARY: ["CANARY", "ACTIVE", "TRIPPED", "OFF"],
  OFF: ["ACTIVE", "DRAFT", "ARCHIVED"],
  ARCHIVED: []
};

export const states = Object.keys(transitions);
export class InvalidTransitionError extends Error {}

export function transition(flag, command, now = new Date()) {
  const { state, runtime = {} } = flag;
  const { targetState, actor, reason, acknowledgeTrip, canaryStage } = command;
  const paused = state === "OFF" && runtime.recoveryPaused;
  const allowed = paused ? ["CANARY", "ARCHIVED"] : transitions[state];
  if (paused && !allowed.includes(targetState)) {
    throw new InvalidTransitionError("Recovery paused. Acknowledge the trip and restart CANARY at 5%.");
  }
  if (!allowed?.includes(targetState)) {
    const hint = state === "TRIPPED" ? " Acknowledge the trip and start CANARY at 5%." : "";
    throw new InvalidTransitionError(`Cannot transition from ${state} to ${targetState}.${hint}`);
  }

  const next = {
    ...flag, state: targetState, canaryStage: null,
    runtime: {
      ...runtime, canaryHealthyWindows: 0,
      recoveryPaused: targetState === "OFF" && ["TRIPPED", "CANARY"].includes(state)
    }
  };
  if (targetState === "TRIPPED") {
    if (state !== "CANARY") next.savedRolloutPercent = flag.rolloutPercent;
    next.lastTripSnapshot = { trippedAt: now, triggerReason: reason, acknowledged: false };
  }
  if (targetState === "CANARY" && (state === "TRIPPED" || paused)) {
    if (!acknowledgeTrip || !actor || (canaryStage ?? 5) !== 5) {
      throw new InvalidTransitionError("Acknowledge the trip to start CANARY at 5%.");
    }
    next.canaryStage = 5;
    next.lastTripSnapshot = { ...flag.lastTripSnapshot, acknowledged: true, acknowledgedBy: actor };
  }
  if (state === "CANARY" && ["CANARY", "ACTIVE"].includes(targetState)) {
    if (!(runtime.canaryHealthyWindows >= 1)) {
      throw new InvalidTransitionError("A healthy window is required at the current canary stage.");
    }
    if (targetState === "CANARY") {
      if (flag.canaryStage !== 5 || canaryStage !== 25) {
        throw new InvalidTransitionError("Canary can only advance from 5% to 25%.");
      }
      next.canaryStage = 25;
    } else {
      if (flag.canaryStage !== 25) throw new InvalidTransitionError("Complete the 25% stage first.");
      next.rolloutPercent = flag.savedRolloutPercent;
    }
  }
  if (targetState === "ACTIVE") next.runtime.consecutiveBreaches = 0;
  next.runtime.canaryStageStartedAt = targetState === "CANARY" ? now : null;
  return next;
}
