import { AuditLog } from "../models/AuditLog.js";
import { createHash } from "node:crypto";
import { MetricWindow } from "../models/MetricWindow.js";

function changeId(trip) {
  return trip.after?.lastTripSnapshot?.precedingChange?.auditId;
}

export function linkAuditEvents(rows, trips, changes) {
  const byId = new Map(changes.map((row) => [String(row._id), row]));
  const links = new Map();
  for (const trip of trips) {
    const change = byId.get(String(changeId(trip)));
    const start = trip.after?.lastTripSnapshot?.windowStart ?? trip.createdAt;
    if (trip.action !== "AUTO_TRIPPED" || !change?.isConfigChange || change.flagKey !== trip.flagKey ||
      change.createdAt > start || start > trip.createdAt) continue;
    const id = String(change._id);
    const info = {
      changeRef: createHash("sha256").update(id).digest("hex").slice(0, 16),
      summary: change.summary, changedAt: change.createdAt
    };
    links.set(String(trip._id), info);
    links.set(id, { ...info, tripCount: (links.get(id)?.tripCount ?? 0) + 1 });
  }
  return rows.map(({ _id, ...event }) => {
    for (const key of ["before", "after"]) {
      const snapshot = event[key];
      const last = snapshot?.lastTripSnapshot;
      if (!last?.precedingChange?.auditId) continue;
      const { auditId, ...precedingChange } = last.precedingChange;
      event[key] = { ...snapshot, lastTripSnapshot: { ...last, precedingChange } };
    }
    const correlation = links.get(String(_id));
    return correlation ? { ...event, correlation } : event;
  });
}

async function correlatedPage(rows) {
  const configs = rows.filter((row) => row.isConfigChange);
  const trips = new Map(rows.filter((row) => row.action === "AUTO_TRIPPED").map((row) => [String(row._id), row]));
  if (configs.length) {
    const related = await AuditLog.find({
      action: "AUTO_TRIPPED", flagKey: { $in: configs.map((row) => row.flagKey) },
      $or: [
        { "after.lastTripSnapshot.precedingChange.auditId": { $in: configs.map((row) => row._id) } },
        { source: "seed", "after.lastTripSnapshot": { $exists: false } }
      ]
    }).select("flagKey action source createdAt metadata.windowId after.lastTripSnapshot").lean();
    for (const trip of related) trips.set(String(trip._id), trip);
  }
  // Older seeded events retain the exact triggering window but no snapshot.
  for (const trip of trips.values()) {
    if (trip.source !== "seed" || trip.after?.lastTripSnapshot || !/^[a-f\d]{24}$/i.test(String(trip.metadata?.windowId))) continue;
    const window = await MetricWindow.findOne({ _id: trip.metadata.windowId, flagKey: trip.flagKey, source: "seed" })
      .select("windowStart").lean();
    if (!window) continue;
    const prior = await AuditLog.findOne({ flagKey: trip.flagKey, isConfigChange: true, createdAt: { $lte: window.windowStart } })
      .sort({ createdAt: -1, _id: -1 }).select("_id").lean();
    if (prior) trips.set(String(trip._id), { ...trip, after: { lastTripSnapshot: {
      windowStart: window.windowStart, precedingChange: { auditId: prior._id }
    } } });
  }
  const ids = [...trips.values()].map(changeId).filter((id) => /^[a-f\d]{24}$/i.test(String(id)));
  const changes = ids.length ? await AuditLog.find({ _id: { $in: ids }, isConfigChange: true })
    .select("flagKey createdAt summary isConfigChange").lean() : [];
  return linkAuditEvents(rows, [...trips.values()], changes);
}

export async function auditHistory({ flagKey, action, source, limit, before }) {
  const filter = {};
  if (flagKey) filter.flagKey = flagKey;
  if (action) filter.action = action;
  if (source) filter.source = source;
  if (before) {
    filter.$or = [
      { createdAt: { $lt: before.createdAt } },
      { createdAt: before.createdAt, _id: { $lt: before.id } }
    ];
  }

  const rows = await AuditLog.find(filter)
    .select("flagKey action actor source summary metadata before after isConfigChange createdAt")
    .sort({ createdAt: -1, _id: -1 })
    .limit(limit + 1)
    .lean();

  let nextBefore = null;
  if (rows.length > limit) {
    rows.pop();
    const last = rows.at(-1);
    nextBefore = Buffer.from(last.createdAt.toISOString() + "|" + last._id).toString("base64url");
  }
  return { events: await correlatedPage(rows), nextBefore };
}
