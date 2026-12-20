import { workspaceAccess } from "../middleware/workspaceAccess.js";
import { Router } from "express";
import { simulationSchema, telemetrySchemas, validateFlag as validate } from "../middleware/validation.js";
import { PartialSimulationError, runSimulation } from "../services/simulatorService.js";

export const simulatorRoutes = Router();

simulatorRoutes.post("/:flagKey/run",
  validate(telemetrySchemas.params, "params"),
  validate(simulationSchema),
  workspaceAccess(async (req, res) => {
    try {
      res.json(await runSimulation(res.locals.params.flagKey, res.locals.body));
    } catch (error) {
      if (!(error instanceof PartialSimulationError)) throw error;
      res.status(409).json({
        error: { code: "SIMULATION_CONFLICT", message: error.message },
        results: error.results, state: error.results.at(-1).state
      });
    }
  })
);
