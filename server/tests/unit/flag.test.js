import { expect, test } from "vitest";
import { Flag } from "../../src/models/Flag.js";
import { demoFlags } from "../../src/seed/demo.js";

test("all ShopFlow defaults are valid", async () => {
  for (const data of demoFlags) await new Flag(data).validate();
});

test.each([
  ["key", "Bad Key"],
  ["rolloutPercent", -1],
  ["rolloutPercent", 1.5],
  ["savedRolloutPercent", 101],
  ["fallbackValue", "  "],
  ["canaryStage", 10],
  ["rules.0.rolloutPercent", 101],
  ["rules.0.conditions.0.operator", "unknown"],
  ["rules.0.conditions.0.attribute", "user.__proto__.plan"]
])("rejects invalid %s", async (path, value) => {
  const flag = new Flag(demoFlags[0]);
  flag.set(path, value);
  await expect(flag.validate()).rejects.toMatchObject({ errors: { [path]: expect.anything() } });
});
