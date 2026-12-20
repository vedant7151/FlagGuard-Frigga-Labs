import { Flag } from "../models/Flag.js";
import { MetricWindow } from "../models/MetricWindow.js";
import { Workspace } from "../models/Workspace.js";
import { evaluateFlag } from "../domain/evaluateFlag.js";

export async function listFlags({ state, criticality, stale, view } = {}) {
  const filter = {};
  const cutoff = new Date(Date.now() - 30 * 86400000);
  if (state) filter.state = state;
  if (criticality) filter.criticality = criticality;
  if (stale !== undefined) {
    filter.atFullRolloutSince = stale === "true" ? { $lte: cutoff } : { $not: { $lte: cutoff } };
  }
  const fields = { _id: 0, key: 1, name: 1, state: 1 };
  if (view !== "overview") return Flag.find(filter, fields).lean();
  const rows = await Flag.find(filter, {
    ...fields, criticality: 1, rolloutPercent: 1, canaryStage: 1, atFullRolloutSince: 1
  }).lean();
  if (!rows.length) return [];
  const latest = await MetricWindow.aggregate([
    { $match: { flagKey: { $in: rows.map((row) => row.key) } } },
    { $sort: { flagKey: 1, windowEnd: -1, _id: -1 } },
    { $group: { _id: "$flagKey", delta: { $first: "$errorDeltaPercent" } } }
  ]);
  const deltas = new Map(latest.map(({ _id, delta }) => [_id, delta]));
  return rows.map(({ atFullRolloutSince, canaryStage, ...flag }) => ({
    ...flag,
    errorDeltaPercent: deltas.get(flag.key) ?? null,
    ...(canaryStage != null && { canaryStage }),
    stale: atFullRolloutSince != null && atFullRolloutSince <= cutoff
  }));
}

export async function evaluateByKey({ flagKey, context }) {
  const flag = await Flag.findOne({ key: flagKey }).lean();
  if (!flag) return null;
  const workspace = await Workspace.findOne({ slug: "default" }).lean();
  if (!workspace) throw new Error("Default workspace unavailable");
  return evaluateFlag(flag, context, workspace);
}
