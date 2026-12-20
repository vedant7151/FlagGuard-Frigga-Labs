import { Flag } from "../models/Flag.js";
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
  return rows.map(({ atFullRolloutSince, canaryStage, ...flag }) => ({
    ...flag,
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
