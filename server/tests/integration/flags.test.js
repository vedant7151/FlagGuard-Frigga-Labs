import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createApp } from "../../src/app.js";
import { connectDatabase, disconnectDatabase } from "../../src/config/db.js";
import { Flag } from "../../src/models/Flag.js";
import { MetricWindow } from "../../src/models/MetricWindow.js";
import { AuditLog } from "../../src/models/AuditLog.js";
import { Workspace } from "../../src/models/Workspace.js";
import { demoFlags, seedDemo } from "../../src/seed/demo.js";

const api = request(createApp("http://localhost:5173"));
const path = "/api/flags";
const demo = {
  key: "management-smoke", name: "Smoke", controlValue: "old",
  treatmentValue: "new", fallbackValue: "safe", actor: "tester"
};
const url = path + "/" + demo.key;
const workflow = "management-workflow";
const recovery = "management-recovery";
const overviewKeys = ["overview-old", "overview-new", "overview-canary"];
const keys = [demo.key, workflow, recovery, "paused-recovery", ...overviewKeys];

async function cleanup() {
  if (mongoose.connection.name !== "flagguard_test") throw new Error("Unsafe database");
  await MetricWindow.deleteMany({ flagKey: { $in: overviewKeys } });
  await Flag.deleteMany({ key: { $in: [...keys, ...demoFlags.map((flag) => flag.key)] } });
  await Workspace.deleteOne({ slug: "default" });
  await AuditLog.deleteMany({ flagKey: { $in: keys } });
}

beforeAll(async () => {
  await connectDatabase("mongodb://127.0.0.1:27017/flagguard_test");
  await Flag.init();
  await cleanup();
  await seedDemo();
});

afterAll(async () => {
  try {
    if (mongoose.connection.readyState === 1) await cleanup();
  } finally {
    await disconnectDatabase();
  }
});

test("overview adds only public rollout fields and shares the stale filter cutoff", async () => {
  const [old, recent, canary] = overviewKeys;
  const base = { name: "Overview", criticality: "critical", state: "ACTIVE", rolloutPercent: 100 };
  const fixture = { ...demo, ...base, savedRolloutPercent: 100 };
  const daysAgo = (days) => new Date(Date.now() - days * 86400000);
  await Flag.create([
    { ...fixture, key: old, atFullRolloutSince: daysAgo(30) },
    { ...fixture, key: recent, atFullRolloutSince: daysAgo(29) },
    { ...fixture, key: canary, state: "CANARY", canaryStage: 5 }
  ]);
  const sample = { requests: 100, errors: 0, p95LatencyMs: 100 };
  await MetricWindow.insertMany([9, 0].map((errorDeltaPercent, i) => ({
    flagKey: old, windowStart: new Date(i * 1000), windowEnd: new Date((i + 1) * 1000),
    control: sample, treatment: { ...sample, errors: errorDeltaPercent }, errorDeltaPercent, verdict: "HEALTHY"
  })));
  const list = await api.get(path).expect(200);
  expect(list.body).toContainEqual({ key: old, name: base.name, state: base.state });
  const overview = await api.get(path).query({ view: "overview" }).expect(200);
  expect(overview.body).toContainEqual({ ...base, key: old, stale: true, errorDeltaPercent: 0 });
  expect(overview.body).toContainEqual({ ...base, key: recent, stale: false, errorDeltaPercent: null });
  expect(overview.body).toContainEqual({ ...base, key: canary, state: "CANARY", canaryStage: 5, stale: false, errorDeltaPercent: null });
  const filtered = await api.get(path).query({
    view: "overview", stale: "true", state: "ACTIVE", criticality: "critical"
  }).expect(200);
  expect(filtered.body.filter((flag) => overviewKeys.includes(flag.key))).toEqual([{ ...base, key: old, stale: true, errorDeltaPercent: 0 }]);
  await api.get(path + "?view=invalid").expect(400);
  await api.get(path + "?view=overview&view=overview").expect(400);
});

test("management validates requests and keeps archived records", async () => {
  await api.get(url).expect(404);
  await api.post(path).send({ ...demo, state: "ACTIVE" }).expect(400);
  const created = await api.post(path).send(demo).expect(201);
  expect(created.body).toMatchObject({ state: "DRAFT", rolloutPercent: 0 });
  expect(created.body).not.toHaveProperty("pendingAudit");
  await api.post(path).send(demo).expect(409);
  await api.patch(url).send({ runtime: { canaryHealthyWindows: 1 } }).expect(400);
  await api.patch(url).send({ rolloutPercent: 40 }).expect(200);
  const detail = await api.get(url).expect(200);
  expect(detail.body).toMatchObject({ rolloutPercent: 40, recentWindows: [], lastTripSnapshot: null });
  const list = await api.get(path).query({ state: "DRAFT", criticality: "non-critical", stale: "false" }).expect(200);
  expect(list.body).toContainEqual({ key: demo.key, name: demo.name, state: "DRAFT" });
  await api.get(path).query({ stale: "maybe" }).expect(400);
  await api.post(url + "/transition").send({ targetState: "ACTIVE", actor: "tester", reason: "launch" }).expect(200);
  await api.delete(url).expect(200);
  expect((await api.get(url)).body.state).toBe("ARCHIVED");
  await api.patch(url).send({ name: "Changed" }).expect(409);
  expect(await AuditLog.countDocuments({ flagKey: demo.key })).toBe(4);
});

async function checkDecision(flagKey, expected, userId = "regular") {
  const get = await api.get("/api/evaluate").query({ flag: flagKey, userId }).expect(200);
  const post = await api.post("/api/evaluate").send({ flagKey, context: { userId } }).expect(200);
  expect(post.body).toEqual(get.body);
  expect(get.body).toMatchObject(expected);
}

function move(key, targetState, options = {}) {
  return api.post(`${path}/${key}/transition`).send({
    actor: demo.actor, reason: "Lifecycle test", targetState, ...options
  });
}

test("both evaluation methods reflect each saved change and preserve seeded decisions", async () => {
  const target = path + "/" + workflow;
  await api.post(path).send({ ...demo, key: workflow }).expect(201);
  await checkDecision(workflow, { flagState: "DRAFT", value: "old", reason: "FLAG_IN_DRAFT" });
  await move(workflow, "ACTIVE").expect(200);
  await checkDecision(workflow, { variant: "control", value: "old", effectivePercent: 0 });
  await api.patch(target).send({ actor: demo.actor, rolloutPercent: 100 }).expect(200);
  await checkDecision(workflow, { variant: "treatment", value: "new", effectivePercent: 100 });
  await move(workflow, "OFF").expect(200);
  await checkDecision(workflow, { flagState: "OFF", value: "safe", reason: "FLAG_DISABLED" });
  await api.delete(target).send({ actor: demo.actor }).expect(200);
  await checkDecision(workflow, { flagState: "ARCHIVED", value: "safe", reason: "FLAG_DISABLED" });

  const history = await AuditLog.find({ flagKey: workflow }).sort({ createdAt: 1, _id: 1 }).lean();
  expect(history.map((entry) => entry.action)).toEqual([
    "CREATED", "STATE_CHANGED", "ROLLOUT_CHANGED", "MANUAL_KILL", "STATE_CHANGED"
  ]);
  expect(history[2]).toMatchObject({
    actor: demo.actor, isConfigChange: true, before: { rolloutPercent: 0 }, after: { rolloutPercent: 100 }
  });
  await checkDecision("new-checkout-flow", { reason: "OVERRIDE_ALLOWED" }, "qa_user_1");
  await checkDecision("ai-recommendations", { reason: "FLAG_TRIPPED_SAFE_MODE" }, "qa_user_1");
});

test("switching off during a trip or canary preserves the recovery requirement", async () => {
  const key = "paused-recovery";
  await api.post(path).send({ ...demo, key, rolloutPercent: 40 }).expect(201);
  await move(key, "ACTIVE").expect(200);
  await move(key, "TRIPPED").expect(200);
  for (const source of ["TRIPPED", "CANARY"]) {
    await api.get(path + "/" + key).expect(200).expect(({ body }) => expect(body.state).toBe(source));
    await move(key, "OFF").expect(200);
    await move(key, "ACTIVE").expect(409);
    await move(key, "DRAFT").expect(409);
    await api.patch(path + "/" + key).send({ rolloutPercent: 100 }).expect(409);
    await move(key, "CANARY").expect(409);
    await move(key, "CANARY", { acknowledgeTrip: true, canaryStage: 25 }).expect(409);
    await move(key, "CANARY", { acknowledgeTrip: true }).expect(200);
    await checkDecision(key, { flagState: "CANARY", effectivePercent: 5 });
    await move(key, "CANARY", { canaryStage: 25 }).expect(409);
  }
});

test("rejected transitions preserve state and history until both canary stages have evidence", async () => {
  const target = path + "/" + recovery;
  await api.post(path).send({ ...demo, key: recovery, rolloutPercent: 40 }).expect(201);
  await move(recovery, "ACTIVE").expect(200);
  await move(recovery, "TRIPPED").expect(200);
  const snapshot = async () => ({
    flag: await Flag.findOne({ key: recovery }).lean(),
    events: await AuditLog.find({ flagKey: recovery }).sort({ _id: 1 }).lean()
  });
  const tripped = await snapshot();
  await move(recovery, "ACTIVE").expect(409);
  await move(recovery, "CANARY").expect(409);
  await api.patch(target).send({ rolloutPercent: 100 }).expect(409);
  expect(await snapshot()).toEqual(tripped);
  await checkDecision(recovery, { reason: "FLAG_TRIPPED_SAFE_MODE", value: "safe" });

  await move(recovery, "CANARY", { acknowledgeTrip: true, canaryStage: 5 }).expect(200);
  await checkDecision(recovery, { effectivePercent: 5 });
  const first = await snapshot();
  await move(recovery, "CANARY", { canaryStage: 25 }).expect(409);
  await api.patch(target).send({ runtime: { canaryHealthyWindows: 1 } }).expect(400);
  expect(await snapshot()).toEqual(first);

  // Simulate trusted telemetry only in the isolated database fixture.
  const healthy = () => Flag.updateOne({ key: recovery }, { $set: { "runtime.canaryHealthyWindows": 1 } });
  await healthy();
  await move(recovery, "CANARY", { canaryStage: 25 }).expect(200);
  await checkDecision(recovery, { effectivePercent: 25 });
  await move(recovery, "ACTIVE").expect(409);
  await healthy();
  await move(recovery, "ACTIVE").expect(200);
  await checkDecision(recovery, { flagState: "ACTIVE", effectivePercent: 40 });
});
