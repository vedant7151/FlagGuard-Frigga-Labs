import { workspaceAccess } from "../middleware/workspaceAccess.js";
import { Router } from "express";
import { emergencySchema, resetSchema, validateFlag as validate } from "../middleware/validation.js";
import { resetDemo, setEmergency, workspaceSummary } from "../services/workspaceService.js";

export const workspaceRoutes = Router();

workspaceRoutes.get("/", workspaceAccess(async (req, res) => {
  res.json(await workspaceSummary());
}));

workspaceRoutes.patch("/emergency", validate(emergencySchema), workspaceAccess(async (req, res) => {
  res.json(await setEmergency(res.locals.body));
}));

workspaceRoutes.post("/reset", validate(resetSchema), workspaceAccess(async (req, res) => {
  if (req.app.get("env") === "production") {
    return res.status(403).json({ error: { code: "RESET_DISABLED", message: "Reset is disabled in production." } });
  }
  const access = req.app.locals.workspaceAccess;
  const result = await resetDemo(res.locals.body.actor, () => { access.interrupted = true; });
  access.interrupted = false;
  res.json(result);
}, { reset: true }));
