import { Flag } from "../models/Flag.js";
import { Workspace } from "../models/Workspace.js";
import { evaluateFlag } from "../domain/evaluateFlag.js";

export function listFlags() {
  return Flag.find({}, { _id: 0, key: 1, name: 1, state: 1 }).lean();
}

export async function evaluateByKey({ flagKey, context }) {
  const flag = await Flag.findOne({ key: flagKey }).lean();
  if (!flag) return null;
  const workspace = await Workspace.findOne({ slug: "default" }).lean();
  if (!workspace) throw new Error("Default workspace unavailable");
  return evaluateFlag(flag, context, workspace);
}
