import mongoose from "mongoose";
import request from "supertest";
import { afterAll, beforeAll, expect, test } from "vitest";
import { createApp } from "../../src/app.js";
import { connectDatabase, disconnectDatabase } from "../../src/config/db.js";
import { AuditLog } from "../../src/models/AuditLog.js";

const app = createApp("http://localhost:5173");
const api = request(app);
const path = "/api/audit";
const source = "audit-" + new mongoose.Types.ObjectId();
const filters = { source, flagKey: "audit-cart", action: "UPDATED" };
const snapshots = {
  before: { rolloutPercent: 10 }, after: { rolloutPercent: 20 },
  metadata: { windowId: "window-1", verdict: "healthy" }
};
const fixtures = [
  { summary: "old", createdAt: new Date(0) },
  { summary: "first" }, { summary: "second" }, { summary: "third", ...snapshots },
  { action: "CREATED" }, { flagKey: "audit-other" }, { source: "manual" },
  { action: "EMERGENCY_MODE_ON", flagKey: null }
].map((fields) => ({
  _id: new mongoose.Types.ObjectId(), actor: "tester", createdAt: new Date(1000),
  ...filters, ...fields
}));
const fixtureIds = { _id: { $in: fixtures.map((row) => row._id) } };
const linkedSource = source + "-links";
const linked = ["CONFIG", "CONFIG", "AUTO_TRIPPED"].map((action) => ({
  _id: new mongoose.Types.ObjectId(), action, source: linkedSource, flagKey: "audit-link",
  createdAt: new Date(2000), actor: "tester", isConfigChange: action === "CONFIG"
}));
linked[2].after = { lastTripSnapshot: { precedingChange: { auditId: linked[1]._id } } };
fixtureIds._id.$in.push(...linked.map((row) => row._id));

beforeAll(async () => {
  await connectDatabase("mongodb://127.0.0.1:27017/flagguard_test");
  if (mongoose.connection.name !== "flagguard_test") throw new Error("Unsafe database");
  await AuditLog.insertMany([...fixtures, ...linked]);
});

afterAll(async () => {
  try {
    if (mongoose.connection.name === "flagguard_test") await AuditLog.deleteMany(fixtureIds);
  } finally {
    await disconnectDatabase();
  }
});

test("links a trip across equal-time page boundaries without linking unrelated changes", async () => {
  const query = { source: linkedSource, limit: 1 };
  const trip = (await api.get(path).query(query).expect(200)).body;
  const change = (await api.get(path).query({ ...query, before: trip.nextBefore }).expect(200)).body;
  const other = (await api.get(path).query({ ...query, before: change.nextBefore }).expect(200)).body;
  expect(trip.events[0].correlation.changeRef).toBe(change.events[0].correlation.changeRef);
  expect(other.events[0]).not.toHaveProperty("correlation");
});

test("returns workspace events without database fields", async () => {
  const { body } = await api.get(path).query({ source }).expect(200);
  expect(body.events[0]).toMatchObject({ flagKey: null, action: "EMERGENCY_MODE_ON" });
  expect(body.events[0]).not.toHaveProperty("_id");
  expect(body.events[0]).not.toHaveProperty("__v");
});

test("combined filters page through ties exactly once and preserve history", async () => {
  const read = () => AuditLog.find(fixtureIds).sort({ _id: 1 }).lean();
  const original = await read();
  const query = { ...filters, limit: 2 };
  const first = (await api.get(path).query(query).expect(200)).body;
  expect(first.events.map((event) => event.summary)).toEqual(["third", "second"]);
  expect(first.events[0]).toMatchObject(snapshots);
  expect(first.nextBefore).toEqual(expect.any(String));
  const last = (await api.get(path).query({ ...query, before: first.nextBefore }).expect(200)).body;
  expect(last.events.map((event) => event.summary)).toEqual(["first", "old"]);
  expect(last.nextBefore).toBeNull();
  expect(await read()).toEqual(original);
});

test("no matches return an empty final page", async () => {
  const { body } = await api.get(path).query({ source, flagKey: "audit-empty", limit: 100 }).expect(200);
  expect(body).toEqual({ events: [], nextBefore: null });
});

test.each([
  "limit=0", "limit=101", "limit=1.5", "limit=1&limit=2", "action=", "source=%20",
  "flagKey=Bad", "source=auto&source=manual", "flagKey[$ne]=x", "actor=x", "before=bad"
])("rejects %s", async (query) => {
  await api.get(path + "?" + query).expect(400);
});

test.each([["resetting", 409], ["interrupted", 503]])("blocks reads while %s", async (state, status) => {
  app.locals.workspaceAccess[state] = true;
  try {
    await api.get(path).expect(status);
  } finally {
    app.locals.workspaceAccess[state] = false;
  }
});
