import mongoose from "mongoose";
import { afterAll, beforeAll, expect, test } from "vitest";
import { connectDatabase, disconnectDatabase } from "../../src/config/db.js";
import { Flag } from "../../src/models/Flag.js";
import { Workspace } from "../../src/models/Workspace.js";
import { seedDemo, seedIfEmpty } from "../../src/seed/demo.js";

async function clearDemo() {
  if (mongoose.connection.name !== "flagguard_test") throw new Error("Unsafe database");
  await Flag.deleteMany({});
  await Workspace.deleteMany({});
}

beforeAll(async () => {
  await connectDatabase("mongodb://127.0.0.1:27017/flagguard_test");
  await clearDemo();
});

afterAll(async () => {
  try {
    if (mongoose.connection.readyState === 1) await clearDemo();
  } finally {
    await disconnectDatabase();
  }
});

test("automatic seed requires an empty database, explicit seed restores only missing records", async () => {
  await seedIfEmpty(false);
  expect(await Workspace.countDocuments()).toBe(0);
  expect(await Flag.countDocuments()).toBe(0);
  await seedIfEmpty(true);
  expect(await Workspace.findOne().lean()).toMatchObject({
    slug: "default", name: "ShopFlow Storefront", emergencyDegradeMode: false
  });
  const flags = await Flag.find().sort({ key: 1 }).lean();
  expect(flags).toMatchObject([
    { key: "ai-recommendations", state: "TRIPPED", savedRolloutPercent: 50 },
    { key: "express-refunds", state: "OFF", rolloutPercent: 0 },
    { key: "new-checkout-flow", state: "ACTIVE", rolloutPercent: 40 },
    { key: "smart-search", state: "CANARY", rolloutPercent: 5, canaryStage: 5 }
  ]);

  const checkout = { key: "new-checkout-flow" };
  await Flag.updateOne(checkout, { rolloutPercent: 12 });
  await Workspace.updateOne({ slug: "default" }, { emergencyDegradeMode: true });
  const edited = await Flag.findOne(checkout).lean();
  const workspace = await Workspace.findOne().lean();
  await Flag.deleteOne({ key: "smart-search" });
  await seedIfEmpty(true);
  expect(await Flag.countDocuments()).toBe(3);
  await seedDemo();
  await seedDemo();
  expect(await Flag.countDocuments()).toBe(4);
  expect(await Workspace.find().lean()).toEqual([workspace]);
  expect(await Flag.findOne(checkout).lean()).toEqual(edited);
}, 15000);
