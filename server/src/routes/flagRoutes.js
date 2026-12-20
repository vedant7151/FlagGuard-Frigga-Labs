import { workspaceAccess } from "../middleware/workspaceAccess.js";
import { Router } from "express";
import { listFlags } from "../services/evaluationService.js";
import { createFlag, flagDetail, patchFlag, transitionFlag } from "../services/flagService.js";
import { flagSchemas, validateFlag } from "../middleware/validation.js";

export const flagRoutes = Router();

const validateKey = validateFlag(flagSchemas.key, "params");

flagRoutes.get("/", validateFlag(flagSchemas.filters, "query"), workspaceAccess(async (req, res) => {
  res.json(await listFlags(res.locals.query));
}));

flagRoutes.get("/:key", validateKey, workspaceAccess(async (req, res) => {
  res.json(await flagDetail(res.locals.params.key));
}));

flagRoutes.post("/", validateFlag(flagSchemas.create), workspaceAccess(async (req, res) => {
  res.status(201).json(await createFlag(res.locals.body));
}));

flagRoutes.patch("/:key", validateKey, validateFlag(flagSchemas.patch), workspaceAccess(async (req, res) => {
  res.json(await patchFlag(res.locals.params.key, res.locals.body));
}));

flagRoutes.post("/:key/transition", validateKey, validateFlag(flagSchemas.transition), workspaceAccess(async (req, res) => {
  res.json(await transitionFlag(res.locals.params.key, res.locals.body));
}));

flagRoutes.delete("/:key", validateKey, validateFlag(flagSchemas.archive), workspaceAccess(async (req, res) => {
  res.json(await transitionFlag(res.locals.params.key, { ...res.locals.body, targetState: "ARCHIVED" }));
}));
