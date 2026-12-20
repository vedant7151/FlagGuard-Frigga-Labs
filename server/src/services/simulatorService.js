import { setTimeout as delay } from "node:timers/promises";
import mongoose from "mongoose";
import { generateSamples } from "../domain/simulator.js";
import { InvalidTransitionError } from "../domain/lifecycle.js";
import { ingestWindow, WindowConflictError } from "./telemetryService.js";

export class PartialSimulationError extends Error {
  constructor(results, cause) {
    super("Flag changed during simulation. Earlier batches were saved.", { cause });
    this.results = results;
  }
}

export async function runSimulation(flagKey, { scenario, batches }) {
  const results = [];
  for (let index = 0; index < batches; index++) {
    // Each batch starts after the preceding write. Never date a window in the future.
    const windowStart = new Date();
    const samples = generateSamples(scenario);
    while (Date.now() <= windowStart.getTime()) await delay(1);
    const input = {
      flagKey, windowStart, windowEnd: new Date(), ...samples,
      notes: `Simulated ${scenario} batch ${index + 1}`
    };
    try {
      const result = await ingestWindow(input, "simulator");
      results.push(result);
      if (result.state === "TRIPPED") break;
    } catch (error) {
      const conflict = error instanceof WindowConflictError || error instanceof InvalidTransitionError ||
        error instanceof mongoose.Error.VersionError || error.code === 11000;
      if (results.length && conflict) throw new PartialSimulationError(results, error);
      throw error;
    }
  }
  return { flagKey, scenario, results, state: results.at(-1).state };
}
