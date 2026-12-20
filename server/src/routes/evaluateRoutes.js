import { workspaceAccess } from "../middleware/workspaceAccess.js";
import { Router } from "express";
import { validateEvaluation } from "../middleware/validation.js";
import { evaluateByKey } from "../services/evaluationService.js";

export const evaluateRoutes = Router();

async function evaluate(req, res) {
  const decision = await evaluateByKey(res.locals.evaluation);
  if (!decision) {
    return res.status(404).json({ error: { code: "FLAG_NOT_FOUND", message: "Flag not found." } });
  }
  res.json(decision);
}

evaluateRoutes.get("/", validateEvaluation, workspaceAccess(evaluate));
evaluateRoutes.post("/", validateEvaluation, workspaceAccess(evaluate));
