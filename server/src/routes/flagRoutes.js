import { Router } from "express";
import { listFlags } from "../services/evaluationService.js";

export const flagRoutes = Router();

flagRoutes.get("/", async (req, res) => {
  res.json(await listFlags());
});
