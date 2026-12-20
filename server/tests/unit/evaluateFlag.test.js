import { expect, test } from "vitest";
import { evaluateFlag } from "../../src/domain/evaluateFlag.js";

const base = {
  key: "demo", state: "ACTIVE", criticality: "non-critical", rolloutPercent: 100,
  controlValue: "old", treatmentValue: "new", fallbackValue: "safe"
};
const overrides = { allowUserIds: ["a"], blockUserIds: ["a"] };
const rule = {
  id: "r", name: "Pro", serveVariant: "treatment",
  conditions: [{ attribute: "plan", operator: "eq", value: "pro" }]
};
const user = { userId: "a", plan: "pro" };
function decide(changes, context = user, emergencyDegradeMode = false) {
  return evaluateFlag({ ...base, ...changes }, context, { emergencyDegradeMode });
}

test("emergency precedes state gates only for non-critical flags", () => {
  expect(decide({ state: "DRAFT" }, null, true).reason).toBe("EMERGENCY_DEGRADE_MODE");
  expect(decide({ criticality: "critical" }, user, true).value).toBe("new");
});

test.each([
  ["DRAFT", "old", "FLAG_IN_DRAFT"], ["ARCHIVED", "safe", "FLAG_DISABLED"],
  ["OFF", "safe", "FLAG_DISABLED"], ["TRIPPED", "safe", "FLAG_TRIPPED_SAFE_MODE"]
])("%s bypasses overrides", (state, value, reason) => {
  expect(decide({ state, overrides })).toMatchObject({ value, reason, bucket: null, effectivePercent: null });
});

test.each([null, {}, { userId: " " }, { userId: 7 }])("missing user skips targeting", (context) => {
  expect(decide({ rules: [rule] }, context)).toMatchObject({
    reason: "MISSING_USER_CONTEXT", variant: "fallback", value: "safe", bucket: null
  });
});

test("block beats allow and overrides precede rules", () => {
  expect(decide({ overrides, rules: [rule] }).reason).toBe("OVERRIDE_BLOCKED");
  expect(decide({ overrides: { allowUserIds: ["a"] }, rolloutPercent: 0 }).reason).toBe("OVERRIDE_ALLOWED");
});

test("ordered rules require every condition and support nested attributes", () => {
  const conditions = [
    ...rule.conditions,
    { attribute: "region", operator: "in", value: ["IN", "SG"] },
    { attribute: "region", operator: "not_in", value: ["US"] },
    { attribute: "profile.age", operator: "neq", value: 12 },
    { attribute: "tags", operator: "contains", value: "beta" }
  ];
  const rules = [{ ...rule, conditions }, { ...rule, id: "second", serveVariant: "fallback" }];
  const context = { ...user, region: "IN", tags: ["beta"] };
  expect(decide({ rules }, context).variant).toBe("fallback");
  expect(decide({ rules }, { ...context, profile: { age: 18 } }).variant).toBe("treatment");
});

test.each([[2, "control"], [3, "treatment"]])("partial rule uses its own bucket at %i", (rolloutPercent, variant) => {
  const rules = [{ ...rule, rolloutPercent }, { ...rule, id: "other" }];
  expect(decide({ rules })).toMatchObject({ bucket: 2, effectivePercent: rolloutPercent, variant });
});

test.each([
  { overrides: { allowUserIds: ["a"] } },
  { rules: [rule] },
  { rules: [{ ...rule, rolloutPercent: 3 }] }
])("canary caps targeted treatment using the flag bucket for %j", (targeting) => {
  const result = decide({ ...targeting, state: "CANARY", canaryStage: 5 });
  expect(result).toMatchObject({ variant: "control", reason: "CANARY_CAP", bucket: 71, effectivePercent: 5 });
});

test("canary retains targeting inside the cohort and respects non-treatment decisions", () => {
  const flag = { state: "CANARY", canaryStage: 25, rules: [rule] };
  expect(decide(flag, { ...user, userId: "c" })).toMatchObject({ variant: "treatment", bucket: 17 });
  expect(decide({ ...flag, rolloutPercent: 10 }, { ...user, userId: "c" }).variant).toBe("control");
  expect(decide({ ...flag, overrides }).reason).toBe("OVERRIDE_BLOCKED");
  expect(decide({ ...flag, rules: [{ ...rule, serveVariant: "fallback" }] }).variant).toBe("fallback");
});

test.each([[0, "control"], [71, "control"], [72, "treatment"], [100, "treatment"]])(
  "bucket stays fixed as rollout grows to %i", (rolloutPercent, variant) => {
    expect(decide({ rolloutPercent })).toMatchObject({ bucket: 71, effectivePercent: rolloutPercent, variant });
  }
);

test.each([[5, 100, 5, "control"], [25, 100, 25, "treatment"], [25, 10, 10, "control"]])(
  "canary stage %i caps rollout %i", (canaryStage, rolloutPercent, effectivePercent, variant) => {
    expect(decide({ state: "CANARY", canaryStage, rolloutPercent }, { userId: "c" }))
      .toMatchObject({ bucket: 17, effectivePercent, variant });
  }
);
