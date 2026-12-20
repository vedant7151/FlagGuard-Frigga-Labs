import express from "express";
import cors from "cors";
import helmet from "helmet";
import { databaseReady } from "./config/db.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { flagRoutes } from "./routes/flagRoutes.js";
import { evaluateRoutes } from "./routes/evaluateRoutes.js";
import { telemetryRoutes } from "./routes/telemetryRoutes.js";
import { simulatorRoutes } from "./routes/simulatorRoutes.js";
import { workspaceRoutes } from "./routes/workspaceRoutes.js";
import { auditRoutes } from "./routes/auditRoutes.js";

export function createApp(clientOrigin, environment = process.env.NODE_ENV || "development") {
  const app = express();
  app.set("env", environment);
  app.locals.workspaceAccess = { active: 0, resetting: false, interrupted: false };
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(cors({ origin: [clientOrigin], methods: ["GET", "POST", "PATCH", "DELETE"] }));
  app.use(express.json({ limit: "32kb" }));

  app.get("/api/health", (req, res) => {
    if (!databaseReady()) {
      return res.status(503).json({ status: "unavailable", db: "disconnected" });
    }
    res.json({ status: "ok", db: "connected" });
  });

  app.use("/api/flags", flagRoutes);
  app.use("/api/evaluate", evaluateRoutes);
  app.use("/api/telemetry", telemetryRoutes);
  app.use("/api/simulator", simulatorRoutes);
  app.use("/api/workspace", workspaceRoutes);
  app.use("/api/audit", auditRoutes);
  app.use(errorHandler);
  return app;
}
