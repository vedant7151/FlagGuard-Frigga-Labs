import { workspaceAccess } from "../middleware/workspaceAccess.js";
import { Router } from "express";
import { telemetrySchemas, validateFlag as validate } from "../middleware/validation.js";
import { history, ingestWindow } from "../services/telemetryService.js";

export const telemetryRoutes = Router();

telemetryRoutes.post("/window", validate(telemetrySchemas.window), workspaceAccess(async (req, res) => {
  res.status(201).json(await ingestWindow(res.locals.body));
}));

telemetryRoutes.get("/:flagKey",
  validate(telemetrySchemas.params, "params"),
  validate(telemetrySchemas.query, "query"),
  workspaceAccess(async (req, res) => {
    res.json(await history(res.locals.params.flagKey, res.locals.query.limit));
  })
);
