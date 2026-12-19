import express from "express";
import cors from "cors";
import helmet from "helmet";
import { databaseReady } from "./config/db.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { flagRoutes } from "./routes/flagRoutes.js";
import { evaluateRoutes } from "./routes/evaluateRoutes.js";

export function createApp(clientOrigin) {
  const app = express();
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
  app.use(errorHandler);
  return app;
}
