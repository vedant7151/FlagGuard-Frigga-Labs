import { AuditLog } from "../models/AuditLog.js";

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
  return { events: rows.map(({ _id, ...event }) => event), nextBefore };
}
