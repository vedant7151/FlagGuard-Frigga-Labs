import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { createApp } from "../../src/app.js";
import { connectDatabase, disconnectDatabase } from "../../src/config/db.js";
import { Flag } from "../../src/models/Flag.js";
import { Workspace } from "../../src/models/Workspace.js";
import { AuditLog } from "../../src/models/AuditLog.js";
import { MetricWindow } from "../../src/models/MetricWindow.js";
import { demoFlags } from "../../src/seed/demo.js";

const api = request(createApp("http://localhost:5173"));
const path = "/api/workspace";
const actor = "workspace-test";
const keys = ["workspace-cart", "workspace-offers", "workspace-archive"];
const demoKeys = demoFlags.map((item) => item.key);
const reset = { actor, confirm: "RESET_SHOPFLOW" };
const emergency = (enabled) => api.patch(path + "/emergency").send({ enabled, actor, reason: "Drill" });

async function cleanup() {
  if (mongoose.connection.name !== "flagguard_test") throw new Error("Unsafe database");
  await Workspace.deleteOne({ slug: "default" });
  const fixtureKeys = { $in: [...keys, ...demoKeys] };
  await Flag.deleteMany({ key: fixtureKeys });
  await MetricWindow.deleteMany({ flagKey: fixtureKeys });
  await AuditLog.deleteMany({ flagKey: fixtureKeys });
  await AuditLog.deleteMany({ flagKey: null, actor });
}

beforeAll(async () => {
  await connectDatabase("mongodb://127.0.0.1:27017/flagguard_test");
  await Promise.all([Workspace.init(), Flag.init(), AuditLog.init()]);
});

beforeEach(async () => {
  await cleanup();
  await Workspace.create({ slug: "default", name: "ShopFlow Storefront" });
  await Flag.create(keys.map((key, index) => ({
    key, name: key, state: index === 2 ? "ARCHIVED" : "ACTIVE",
    criticality: index === 0 ? "critical" : "non-critical",
    controlValue: "old", treatmentValue: "new", fallbackValue: "safe",
    rolloutPercent: 0, savedRolloutPercent: 0, overrides: { allowUserIds: ["tester"] }
  })));
});

afterAll(async () => {
  try {
    if (mongoose.connection.readyState === 1) await cleanup();
  } finally {
    await disconnectDatabase();
  }
});

test("workspace reports totals including archived flags without exposing internal fields", async () => {
  const { body } = await api.get(path).expect(200);
  expect(body).toMatchObject({ slug: "default", emergencyDegradeMode: false });
  expect(body).not.toHaveProperty("pendingAudit");
  const { total, byState, byCriticality, archived } = body.summary;
  expect(total).toBe(await Flag.countDocuments());
  expect(byState.ACTIVE).toBeGreaterThanOrEqual(2);
  expect(archived).toBe(byState.ARCHIVED);
  expect(archived).toBeGreaterThan(0);
  expect(byCriticality.critical + byCriticality["non-critical"]).toBe(total);
});

test("emergency overrides non-critical targeting until disabled and logs each change once", async () => {
  const flags = () => Flag.find({ key: { $in: keys } }).sort({ key: 1 }).lean();
  const before = await flags();
  const preview = async (flag) => (await api.get("/api/evaluate").query({ flag, userId: "tester" }).expect(200)).body;
  const initial = await preview(keys[1]);
  expect(initial.reason).toBe("OVERRIDE_ALLOWED");
  const enabled = await emergency(true).expect(200);
  expect(enabled.body).toMatchObject({ emergencyDegradeMode: true, emergencyReason: "Drill", updatedBy: actor });
  expect(enabled.body.emergencyActivatedAt).toBeTruthy();
  expect((await emergency(true).expect(200)).body).toEqual(enabled.body);
  expect(await preview(keys[1])).toMatchObject({ reason: "EMERGENCY_DEGRADE_MODE", value: "safe" });
  expect(await preview(keys[0])).toMatchObject({ reason: "OVERRIDE_ALLOWED", value: "new" });
  const disabled = await emergency(false).expect(200);
  expect(disabled.body).toMatchObject({ emergencyDegradeMode: false, emergencyReason: null, emergencyActivatedAt: null });
  await emergency(false).expect(200);
  expect(await preview(keys[1])).toEqual(initial);
  expect(await flags()).toEqual(before);
  const events = await AuditLog.find({ flagKey: null, actor }).sort({ _id: 1 }).lean();
  expect(events.map((entry) => entry.action)).toEqual(["EMERGENCY_MODE_ON", "EMERGENCY_MODE_OFF"]);
  expect(events[0]).toMatchObject({
    summary: "Drill", before: { emergencyDegradeMode: false }, after: { emergencyDegradeMode: true }
  });
});

test("invalid changes leave workspace and history untouched", async () => {
  const before = await Workspace.findOne({ slug: "default" }).lean();
  for (const changes of [{ enabled: "true" }, { actor: "" }, { reason: " " }, { updatedBy: "x" }, { $set: {} }]) {
    await api.patch(path + "/emergency").send({ enabled: true, actor, reason: "Drill", ...changes }).expect(400);
  }
  expect(await Workspace.findOne({ slug: "default" }).lean()).toEqual(before);
  expect(await AuditLog.countDocuments({ flagKey: null, actor })).toBe(0);
});

test("concurrent enable requests produce only one activation event", async () => {
  const results = await Promise.all([emergency(true), emergency(true)]);
  expect(results.some((result) => result.status === 200)).toBe(true);
  expect(results.every((result) => [200, 409].includes(result.status))).toBe(true);
  expect(await AuditLog.countDocuments({ flagKey: null, actor })).toBe(1);
});

test("reset requires explicit confirmation and is unavailable in production", async () => {
  await emergency(true).expect(200);
  for (const body of [{ actor }, { ...reset, actor: " " }, { ...reset, confirm: true }, { ...reset, keys }]) {
    await api.post(path + "/reset").send(body).expect(400);
  }
  const production = request(createApp("http://localhost:5173", "production"));
  await production.post(path + "/reset").send(reset).expect(403);
  expect(await Flag.countDocuments({ key: { $in: demoKeys } })).toBe(0);
  expect((await api.get(path)).body.emergencyDegradeMode).toBe(true);
});

test("repeat reset restores only demo records with linked history and preserves unrelated data", async () => {
  await emergency(true).expect(200);
  await api.patch("/api/flags/" + keys[0]).send({ rolloutPercent: 12, actor }).expect(200);
  await api.post("/api/simulator/" + keys[0] + "/run").send({ scenario: "normal" }).expect(200);
  async function customData() {
    return {
      flag: await Flag.findOne({ key: keys[0] }).lean(),
      windows: await MetricWindow.find({ flagKey: keys[0] }).lean(),
      events: await AuditLog.find({ flagKey: keys[0] }).lean()
    };
  }
  const original = await customData();
  await api.post(path + "/reset").send(reset).expect(200);
  const firstCount = await MetricWindow.countDocuments({ flagKey: { $in: demoKeys } });
  await api.patch("/api/flags/new-checkout-flow").send({ actor, rolloutPercent: 0 }).expect(200);
  await api.post("/api/simulator/new-checkout-flow/run").send({ scenario: "normal" }).expect(200);
  const result = await api.post(path + "/reset").send(reset).expect(200);
  expect(result.body).toMatchObject({ emergencyDegradeMode: false, emergencyReason: null, updatedBy: actor });
  for (const { key, state, rolloutPercent } of demoFlags) {
    expect(await Flag.findOne({ key }).lean()).toMatchObject({ state, rolloutPercent });
  }
  expect(await MetricWindow.countDocuments({ flagKey: { $in: demoKeys } })).toBe(firstCount);
  const { lastTripSnapshot } = await Flag.findOne({ key: "ai-recommendations" }).lean();
  expect(await MetricWindow.findById(lastTripSnapshot.windowId).lean()).toMatchObject({
    verdict: "FEATURE_REGRESSION", treatment: { errorPercent: 9.2 }, control: { errorPercent: 0.6 }
  });
  expect(await AuditLog.findById(lastTripSnapshot.precedingChange.auditId).lean())
    .toMatchObject({ action: "ROLLOUT_CHANGED", before: { rolloutPercent: 20 }, after: { rolloutPercent: 50 } });
  expect(await customData()).toEqual(original);
  expect(await AuditLog.countDocuments({ actor, action: "DEMO_RESET" })).toBe(2);
  expect(await AuditLog.countDocuments({ actor, action: "EMERGENCY_MODE_ON" })).toBe(1);
});

test("an interrupted reset blocks partial results until a confirmed retry succeeds", async () => {
  const isolated = request(createApp("http://localhost:5173"));
  const fault = vi.spyOn(MetricWindow, "insertMany").mockRejectedValueOnce(new Error("interrupted"));
  try {
    await isolated.post(path + "/reset").send(reset).expect(500);
  } finally {
    fault.mockRestore();
  }
  expect(await Workspace.exists({ slug: "default", resetPending: true })).toBeTruthy();
  await isolated.get("/api/flags").expect(503);
  await isolated.patch("/api/flags/" + keys[0]).send({ actor, rolloutPercent: 5 }).expect(503);
  await isolated.post(path + "/reset").send(reset).expect(200);
  await isolated.get("/api/flags").expect(200);
  expect(await Workspace.exists({ slug: "default", resetPending: true })).toBeNull();
  expect(await AuditLog.countDocuments({ actor, action: "DEMO_RESET" })).toBe(1);
});

test("emergency and reset preserve custom targeting and restore the seeded checkout", async () => {
  const preview = async (flag, userId) =>
    (await api.get("/api/evaluate").query({ flag, userId }).expect(200)).body;
  const custom = await preview(keys[1], "tester");
  expect(custom.reason).toBe("OVERRIDE_ALLOWED");
  await api.post(path + "/reset").send(reset).expect(200);
  const checkout = await preview("new-checkout-flow", "qa_user_1");
  expect(checkout.variant).toBe("treatment");
  await emergency(true).expect(200);
  expect((await preview(keys[1], "tester")).reason).toBe("EMERGENCY_DEGRADE_MODE");
  expect((await preview("new-checkout-flow", "qa_user_1")).variant).toBe("treatment");
  await api.post("/api/simulator/new-checkout-flow/run").send({ scenario: "bad_deploy", batches: 3 }).expect(200);
  expect((await preview("new-checkout-flow", "qa_user_1")).reason).toBe("FLAG_TRIPPED_SAFE_MODE");
  await api.post(path + "/reset").send(reset).expect(200);
  expect(await preview("new-checkout-flow", "qa_user_1")).toEqual(checkout);
  expect(await preview(keys[1], "tester")).toEqual(custom);
  const history = await api.get("/api/telemetry/new-checkout-flow").expect(200);
  expect(history.body.map((row) => row.source)).toEqual(["seed", "seed", "seed"]);
});
