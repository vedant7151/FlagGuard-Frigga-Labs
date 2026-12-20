import { Flag } from "../models/Flag.js";
import { Workspace } from "../models/Workspace.js";

export const demoWorkspace = { slug: "default", name: "ShopFlow Storefront" };

export const demoFlags = [
  {
    key: "new-checkout-flow",
    name: "New Checkout Flow",
    owner: "checkout-team",
    description: "One-page checkout experience with express UPI/card flow",
    state: "ACTIVE",
    criticality: "critical",
    rolloutPercent: 40,
    savedRolloutPercent: 40,
    controlValue: "legacy-checkout",
    treatmentValue: "one-page-checkout",
    fallbackValue: "legacy-checkout",
    overrides: { allowUserIds: ["qa_user_1"], blockUserIds: ["vip_hold_9"] },
    rules: [{
      id: "rule_pro_in",
      name: "Pro users in India and Singapore",
      conditions: [
        { attribute: "plan", operator: "eq", value: "pro" },
        { attribute: "region", operator: "in", value: ["IN", "SG"] }
      ],
      serveVariant: "treatment",
      rolloutPercent: 100
    }]
  },
  {
    key: "ai-recommendations",
    name: "AI Recommendations",
    state: "TRIPPED",
    criticality: "non-critical",
    rolloutPercent: 50,
    savedRolloutPercent: 50,
    controlValue: "popular-items-list",
    treatmentValue: "personalized-recommendations",
    fallbackValue: "popular-items-list"
  },
  {
    key: "smart-search",
    name: "Smart Search",
    state: "CANARY",
    criticality: "non-critical",
    rolloutPercent: 5,
    savedRolloutPercent: 5,
    canaryStage: 5,
    controlValue: "basic-keyword-search",
    treatmentValue: "smart-search",
    fallbackValue: "basic-keyword-search"
  },
  {
    key: "express-refunds",
    name: "Express Refunds",
    state: "OFF",
    criticality: "non-critical",
    rolloutPercent: 0,
    savedRolloutPercent: 0,
    controlValue: "manual-ticket-queue",
    treatmentValue: "instant-refund",
    fallbackValue: "manual-ticket-queue"
  }
];

async function insertMissing(Model, filter, data) {
  const now = new Date();
  const document = new Model({ ...data, createdAt: now, updatedAt: now });
  await document.validate();
  // Mongoose would otherwise update updatedAt even when the record exists.
  const result = await Model.updateOne(filter, { $setOnInsert: document.toObject() }, {
    upsert: true, timestamps: false
  });
  return result.upsertedCount;
}

export async function seedDemo() {
  await Promise.all([Workspace.init(), Flag.init()]);
  const workspaceCount = await insertMissing(Workspace, { slug: demoWorkspace.slug }, demoWorkspace);
  let flagCount = 0;
  for (const flag of demoFlags) {
    flagCount += await insertMissing(Flag, { key: flag.key }, flag);
  }
  return { workspaceCount, flagCount };
}

export async function seedIfEmpty(enabled) {
  if (!enabled || await Workspace.exists({}) || await Flag.exists({})) return;
  await seedDemo();
}
