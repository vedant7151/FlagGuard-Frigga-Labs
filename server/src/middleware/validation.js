import { z } from "zod";
import { states } from "../domain/lifecycle.js";
import { scenarios } from "../domain/simulator.js";
import { invalidRequest } from "./errorHandler.js";

const flagKey = z.string().min(3).max(64).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const fields = {
  userId: z.string().optional(),
  plan: z.string().optional(),
  region: z.string().optional()
};
const querySchema = z.strictObject({ flag: flagKey, ...fields })
  .transform(({ flag, ...context }) => ({ flagKey: flag, context }));
const bodySchema = z.strictObject({
  flagKey,
  context: z.looseObject(fields)
});

const forbidden = new Set(["__proto__", "constructor", "prototype"]);

function hasSafeKeys(value) {
  const pending = [value];
  while (pending.length) {
    const current = pending.pop();
    if (!current || typeof current !== "object") continue;
    for (const [key, child] of Object.entries(current)) {
      if (!key || key.startsWith("$") || key.includes(".") || forbidden.has(key)) return false;
      pending.push(child);
    }
  }
  return true;
}

export function validateEvaluation(req, res, next) {
  const post = req.method === "POST";
  const input = post ? req.body : req.query;
  if (!hasSafeKeys(input)) return invalidRequest(res);
  const result = (post ? bodySchema : querySchema).safeParse(input);
  if (!result.success) return invalidRequest(res);
  res.locals.evaluation = result.data;
  next();
}

const text = z.string().trim().min(1).max(256);
export const resetSchema = z.strictObject({ actor: text, confirm: z.literal("RESET_SHOPFLOW") });
export const emergencySchema = z.strictObject({ enabled: z.boolean(), actor: text, reason: text });
const scalar = z.union([text, z.number(), z.boolean()]);
const percent = z.number().int().min(0).max(100);
const criticality = z.enum(["critical", "non-critical"]);
const condition = z.strictObject({
  attribute: text.refine((path) => path.split(".").every((part) =>
    part.trim() && !part.startsWith("$") && !forbidden.has(part))),
  operator: z.enum(["eq", "neq", "in", "not_in", "contains"]),
  value: z.union([scalar, z.array(scalar).min(1)])
}).refine(({ operator, value }) => ["in", "not_in"].includes(operator) === Array.isArray(value));
const rule = z.strictObject({
  id: text, name: text, serveVariant: z.enum(["control", "treatment", "fallback"]),
  conditions: z.array(condition).min(1), rolloutPercent: percent.optional()
});
const threshold = z.number().min(0.1).max(100);
const editable = z.strictObject({
  name: text, owner: text.optional(), description: z.string().max(2000).optional(),
  controlValue: text, treatmentValue: text, fallbackValue: text,
  criticality: criticality.optional(), rolloutPercent: percent.optional(),
  overrides: z.strictObject({
    allowUserIds: z.array(text).optional(), blockUserIds: z.array(text).optional()
  }).optional(),
  rules: z.array(rule).refine((rules) => new Set(rules.map((item) => item.id)).size === rules.length).optional(),
  guardrails: z.strictObject({
    maxErrorDeltaPercent: threshold, maxTreatmentErrorPercent: threshold,
    sharedOutageErrorPercent: threshold, maxLatencyRatio: threshold,
    latencyOffsetMs: z.number().min(1).max(60000),
    minSamplesPerVariant: z.number().int().min(1).max(1000),
    consecutiveBreachesToTrip: z.number().int().min(1).max(10)
  }).partial().optional()
});
const attribution = { actor: text.default("local"), reason: text.optional() };
export const flagSchemas = {
  key: z.strictObject({ key: flagKey }),
  filters: z.strictObject({
    state: z.enum(states), criticality, stale: z.enum(["true", "false"]), view: z.literal("overview")
  }).partial(),
  create: editable.extend({ key: flagKey, ...attribution }),
  patch: editable.partial().extend(attribution).refine((data) =>
    Object.keys(data).some((key) => Object.hasOwn(editable.shape, key))),
  transition: z.strictObject({
    targetState: z.enum(states), actor: text, reason: text,
    acknowledgeTrip: z.boolean().optional(), canaryStage: z.union([z.literal(5), z.literal(25)]).optional()
  }),
  archive: z.strictObject(attribution)
};

export const simulationSchema = z.strictObject({
  scenario: z.enum(scenarios),
  batches: z.int().min(1).max(5).default(1)
});

const sample = z.strictObject({
  requests: z.int().nonnegative(),
  errors: z.int().nonnegative(),
  p95LatencyMs: z.number().finite().nonnegative()
}).refine((stats) => stats.errors <= stats.requests);
const instant = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

export const telemetrySchemas = {
  window: z.strictObject({
    flagKey, windowStart: instant, windowEnd: instant,
    control: sample, treatment: sample, notes: z.string().trim().max(500).optional()
  }).refine(({ windowStart, windowEnd }) => windowStart < windowEnd && windowEnd.getTime() <= Date.now()),
  params: z.strictObject({ flagKey }),
  query: z.strictObject({
    limit: z.string().regex(/^(?:[1-9][0-9]?|100)$/).transform(Number).default(10)
  })
};

export function validateFlag(schema, source = "body") {
  return (req, res, next) => {
    const input = req[source] ?? {};
    if (!hasSafeKeys(input)) return invalidRequest(res);
    const result = schema.safeParse(input);
    if (!result.success) return invalidRequest(res);
    res.locals[source] = result.data;
    next();
  };
}
