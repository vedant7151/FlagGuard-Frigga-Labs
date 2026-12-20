import { Router } from "express";
import { z } from "zod";
import { flagSchemas, validateFlag } from "../middleware/validation.js";
import { workspaceAccess } from "../middleware/workspaceAccess.js";
import { auditHistory } from "../services/auditService.js";

const cursor = z.string().length(66).regex(/^[A-Za-z0-9_-]+$/)
  .transform((value, ctx) => {
    const bytes = Buffer.from(value, "base64url");
    if (bytes.toString("base64url") !== value) {
      ctx.addIssue({ code: "custom", message: "Invalid cursor" });
      return z.NEVER;
    }
    return bytes.toString().split("|");
  })
  .pipe(z.tuple([z.iso.datetime({ precision: 3 }), z.string().regex(/^[a-f0-9]{24}$/)]))
  .transform(([timestamp, id]) => ({ createdAt: new Date(timestamp), id }));

const query = z.strictObject({
  flagKey: flagSchemas.key.shape.key.optional(),
  action: z.string().max(64).regex(/^[A-Z][A-Z0-9_]*$/).optional(),
  source: z.string().max(64).regex(/^[a-z][a-z0-9_-]*$/).optional(),
  limit: z.string().regex(/^(?:[1-9][0-9]?|100)$/).transform(Number).default(20),
  before: cursor.optional()
});

export const auditRoutes = Router();

auditRoutes.get("/", validateFlag(query, "query"), workspaceAccess(async (req, res) => {
  res.json(await auditHistory(res.locals.query));
}));
