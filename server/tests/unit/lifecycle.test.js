import { expect, test } from "vitest";
import { transition, InvalidTransitionError } from "../../src/domain/lifecycle.js";

const allowed = {
  DRAFT: ["ACTIVE", "OFF", "ARCHIVED"],
  ACTIVE: ["WARNING", "TRIPPED", "OFF", "ARCHIVED"],
  WARNING: ["ACTIVE", "TRIPPED", "OFF"],
  TRIPPED: ["CANARY", "OFF", "ARCHIVED"],
  CANARY: ["CANARY", "ACTIVE", "TRIPPED", "OFF"],
  OFF: ["ACTIVE", "DRAFT", "ARCHIVED"],
  ARCHIVED: []
};
const base = { state: "ACTIVE", rolloutPercent: 40, savedRolloutPercent: 40 };
const move = (flag, targetState, options = {}) =>
  transition(flag, { targetState, actor: "ops", reason: "manual", ...options });

for (const [state, targets] of Object.entries(allowed)) {
  test.each(Object.keys(allowed))(`${state} to %s`, (target) => {
    const flag = { ...base, state, runtime: { canaryHealthyWindows: 1 } };
    if (state === "CANARY") flag.canaryStage = target === "ACTIVE" ? 25 : 5;
    const change = () => move(flag, target, target === "CANARY"
      ? { canaryStage: state === "TRIPPED" ? 5 : 25, acknowledgeTrip: state === "TRIPPED" }
      : {});
    if (targets.includes(target)) expect(change().state).toBe(target);
    else expect(change).toThrow(InvalidTransitionError);
  });
}

test("recovery requires acknowledgement and fresh evidence at both stages", () => {
  const trip = move(base, "TRIPPED");
  expect(trip.lastTripSnapshot.triggerReason).toBe("manual");
  expect(() => move(trip, "CANARY")).toThrow(InvalidTransitionError);
  expect(() => move(trip, "CANARY", { acknowledgeTrip: true, canaryStage: 25 })).toThrow();
  const first = move(trip, "CANARY", { acknowledgeTrip: true });
  expect(first.lastTripSnapshot.acknowledgedBy).toBe("ops");
  expect(trip.lastTripSnapshot.acknowledged).toBe(false);
  expect(() => move(first, "CANARY", { canaryStage: 25 })).toThrow();
  first.runtime.canaryHealthyWindows = 1;
  expect(() => move(first, "ACTIVE")).toThrow();
  const second = move(first, "CANARY", { canaryStage: 25 });
  expect(() => move(second, "ACTIVE")).toThrow();
  expect(move(second, "TRIPPED").savedRolloutPercent).toBe(40);
  second.runtime.canaryHealthyWindows = 1;
  expect(move(second, "ACTIVE")).toMatchObject({ rolloutPercent: 40, canaryStage: null });
});

test("legacy trip acknowledgement does not fabricate metrics", () => {
  const result = move({ ...base, state: "TRIPPED" }, "CANARY", { acknowledgeTrip: true });
  expect(result.lastTripSnapshot).toEqual({ acknowledged: true, acknowledgedBy: "ops" });
});
