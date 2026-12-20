import mongoose from "mongoose";
import { setTimeout as delay } from "node:timers/promises";
import request from "supertest";
import { afterAll, beforeAll, beforeEach, expect, test } from "vitest";
import { createApp } from "../../src/app.js";
import { connectDatabase, disconnectDatabase } from "../../src/config/db.js";
import { Flag } from "../../src/models/Flag.js";
import { MetricWindow } from "../../src/models/MetricWindow.js";
import { AuditLog } from "../../src/models/AuditLog.js";
import { Workspace } from "../../src/models/Workspace.js";

const api = request(createApp("http://localhost:5173"));
const uri = "mongodb://127.0.0.1:27017/flagguard_test";
const flagKey = "telemetry-test";
const path = "/api/telemetry";
const stats = { requests: 100, errors: 0, p95LatencyMs: 100 };
const start = Date.now() - 60000;
const flagUrl = "/api/flags/" + flagKey;
let workspaceId;

function windowAt(index, overrides = {}) {
  return {
    flagKey, windowStart: new Date(start + index * 1000), windowEnd: new Date(start + (index + 1) * 1000),
    control: stats, treatment: stats, ...overrides
  };
}

function submit(data) {
  return api.post(path + "/window").send(data);
}

async function cleanup() {
  if (mongoose.connection.name !== "flagguard_test") throw new Error("Unsafe database");
  await MetricWindow.deleteMany({ flagKey });
  await AuditLog.deleteMany({ flagKey });
  await Flag.deleteOne({ key: flagKey });
}

beforeAll(async () => {
  await connectDatabase(uri);
  await Promise.all([Flag.init(), MetricWindow.init(), AuditLog.init()]);
  const workspace = await Workspace.updateOne({ slug: "default" },
    { $setOnInsert: { name: "Telemetry fixture" } }, { upsert: true, timestamps: false });
  workspaceId = workspace.upsertedId;
});

beforeEach(async () => {
  await cleanup();
  await Flag.create({
    key: flagKey, name: "Telemetry", state: "ACTIVE", criticality: "critical",
    controlValue: "old", treatmentValue: "new", fallbackValue: "safe",
    rolloutPercent: 100, savedRolloutPercent: 100
  });
});

afterAll(async () => {
  try {
    if (mongoose.connection.readyState === 1) {
      await cleanup();
      if (workspaceId) await Workspace.deleteOne({ _id: workspaceId });
    }
  } finally {
    await disconnectDatabase();
  }
});

test("history and detail show the newest measurements with server-computed rates", async () => {
  const result = await submit(windowAt(0, { treatment: { ...stats, errors: 7 } })).expect(201);
  expect(result.body).toMatchObject({
    state: "WARNING", verdict: "FEATURE_REGRESSION",
    window: { errorDeltaPercent: 7, consecutiveBreachesAfter: 1, treatment: { errorPercent: 7 } }
  });
  await submit(windowAt(1)).expect(201);
  const list = await api.get(path + "/" + flagKey).expect(200);
  expect(list.body.map((row) => row.verdict)).toEqual(["HEALTHY", "FEATURE_REGRESSION"]);
  const latest = await api.get(path + "/" + flagKey).query({ limit: 1 }).expect(200);
  expect(latest.body).toEqual(list.body.slice(0, 1));
  const detail = await api.get("/api/flags/" + flagKey).expect(200);
  expect(detail.body.recentWindows).toEqual(list.body);
  expect(detail.body).not.toHaveProperty("pendingWindow");
});

test("invalid, forged and unknown reports do not mutate flags or history", async () => {
  const before = await Flag.findOne({ key: flagKey }).lean();
  for (const changes of [
    { flagKey: { $ne: null } }, { actor: "admin" }, { verdict: "HEALTHY" },
    { windowEnd: new Date(start) }, { windowEnd: new Date(Date.now() + 60000) },
    { control: { ...stats, errors: 101 } }, { treatment: { ...stats, errorPercent: 0 } },
    { control: { ...stats, requests: -1 } }, { treatment: { ...stats, p95LatencyMs: -2 } }
  ]) await submit(windowAt(0, changes)).expect(400);
  await submit(windowAt(0, { flagKey: "missing-telemetry-test" })).expect(404);
  await api.get(path + "/missing-telemetry-test").expect(404);
  await api.get(path + "/" + flagKey + "?limit=101").expect(400);
  expect(await Flag.findOne({ key: flagKey }).lean()).toEqual(before);
  expect(await MetricWindow.countDocuments({ flagKey })).toBe(0);
  expect(await AuditLog.countDocuments({ flagKey })).toBe(0);
});

test("duplicate, overlapping and earlier windows conflict", async () => {
  await submit(windowAt(1)).expect(201);
  await submit(windowAt(1)).expect(409);
  await submit(windowAt(0)).expect(409);
  await submit(windowAt(1.5)).expect(409);
  expect(await MetricWindow.countDocuments({ flagKey })).toBe(1);
});

const regression = { ...stats, errors: 9 };

async function freshWindow(treatment = stats) {
  const windowStart = new Date();
  // Use completed intervals that begin after the preceding transition.
  while (Date.now() <= windowStart.getTime()) await delay(1);
  return { flagKey, windowStart, windowEnd: new Date(), control: stats, treatment };
}

function move(targetState, options = {}) {
  return api.post(flagUrl + "/transition").send({
    targetState, actor: "ops", reason: "Recovery check", ...options
  });
}

async function checkDecision(expected) {
  const context = { userId: "shopper" };
  const get = await api.get("/api/evaluate").query({ flag: flagKey, ...context }).expect(200);
  const post = await api.post("/api/evaluate").send({ flagKey, context }).expect(200);
  expect(post.body).toEqual(get.body);
  expect(get.body).toMatchObject(expected);
}

test("automatic fallback survives reconnect and restoration requires healthy traffic at each stage", async () => {
  await api.patch(flagUrl).send({ actor: "ops", reason: "Launch", rolloutPercent: 100 }).expect(200);
  await checkDecision({ variant: "treatment", value: "new" });
  for (const state of ["WARNING", "WARNING", "TRIPPED"]) {
    const result = await submit(await freshWindow(regression)).expect(201);
    expect(result.body.state).toBe(state);
  }
  await disconnectDatabase();
  await connectDatabase(uri);
  await checkDecision({ variant: "fallback", value: "safe", reason: "FLAG_TRIPPED_SAFE_MODE" });
  const detail = await api.get(flagUrl).expect(200);
  expect(detail.body.recentWindows).toHaveLength(3);
  expect(detail.body.lastTripSnapshot).toMatchObject({
    triggerReason: "ERROR_DELTA_EXCEEDED", errorDeltaPercent: 9,
    precedingChange: { actor: "ops", summary: "Launch" }
  });
  const trip = await AuditLog.findOne({ flagKey, action: "AUTO_TRIPPED" }).lean();
  expect(trip.source).toBe("auto");
  expect(String(trip.metadata.windowId)).toBe(detail.body.lastTripSnapshot.windowId);

  await move("ACTIVE").expect(409);
  await move("CANARY", { acknowledgeTrip: true, canaryStage: 5 }).expect(200);
  await checkDecision({ effectivePercent: 5 });
  await move("CANARY", { canaryStage: 25 }).expect(409);
  const first = await freshWindow();
  await submit(first).expect(201);
  await move("CANARY", { canaryStage: 25 }).expect(200);
  await checkDecision({ effectivePercent: 25 });
  await submit(first).expect(409);
  await move("ACTIVE").expect(409);
  await submit(await freshWindow()).expect(201);
  await move("ACTIVE").expect(200);
  await checkDecision({ flagState: "ACTIVE", effectivePercent: 100, variant: "treatment" });
}, 15000);

test("a latency regression immediately trips a canary without losing the saved rollout", async () => {
  await move("TRIPPED").expect(200);
  await move("CANARY", { acknowledgeTrip: true }).expect(200);
  await submit(windowAt(0)).expect(409);
  const result = await submit(await freshWindow({ ...stats, p95LatencyMs: 451 })).expect(201);
  expect(result.body).toMatchObject({ state: "TRIPPED", window: { triggerReason: "LATENCY_EXCEEDED" } });
  const flag = await Flag.findOne({ key: flagKey }).lean();
  expect(flag.savedRolloutPercent).toBe(100);
  expect(flag.lastTripSnapshot.acknowledged).toBe(false);
  await checkDecision({ reason: "FLAG_TRIPPED_SAFE_MODE" });
});

test("low samples and shared outages preserve warning evidence without triggering fallback", async () => {
  await submit(windowAt(0, { treatment: regression })).expect(201);
  const low = await submit(windowAt(1, { control: { ...stats, requests: 0 } })).expect(201);
  expect(low.body).toMatchObject({ verdict: "INSUFFICIENT_DATA", window: { consecutiveBreachesAfter: 1 } });
  const high = { ...stats, errors: 15 };
  const outage = await submit(windowAt(2, { control: high, treatment: high })).expect(201);
  expect(outage.body).toMatchObject({
    verdict: "SHARED_OUTAGE", state: "WARNING", window: { consecutiveBreachesAfter: 1 }
  });
  expect(await AuditLog.countDocuments({ flagKey, action: "SHARED_OUTAGE_DETECTED" })).toBe(1);
  await checkDecision({ variant: "treatment" });
  await submit(windowAt(3)).expect(201);
  expect(await Flag.findOne({ key: flagKey }).lean()).toMatchObject({
    state: "ACTIVE", runtime: { consecutiveBreaches: 0, sharedOutageDetected: false }
  });
});

test("two concurrent reports of a single regression advance the counter once", async () => {
  const data = windowAt(0, { treatment: regression });
  const results = await Promise.all([submit(data), submit(data)]);
  expect(results.map((res) => res.status).sort()).toEqual([201, 409]);
  expect(await MetricWindow.countDocuments({ flagKey })).toBe(1);
  expect(await AuditLog.countDocuments({ flagKey, action: "STATE_CHANGED" })).toBe(1);
  expect((await Flag.findOne({ key: flagKey }).lean()).runtime.consecutiveBreaches).toBe(1);
});
