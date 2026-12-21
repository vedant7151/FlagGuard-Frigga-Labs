import { createApp } from "./app.js";
import { connectDatabase, disconnectDatabase } from "./config/db.js";
import { loadConfig } from "./config/env.js";
import { seedIfEmpty } from "./seed/demo.js";
import { retryAudit } from "./services/flagService.js";
import { retryWorkspaceAudit } from "./services/workspaceService.js";
import { Workspace } from "./models/Workspace.js";

async function shutdown(server) {
  if (server?.listening) {
    await new Promise((resolve) => server.close(resolve));
  }
  try {
    await disconnectDatabase();
  } catch {
    console.error("Failed to close MongoDB connection.");
    process.exitCode = 1;
  }
}

let stage = "loading configuration";
try {
  const config = loadConfig();
  stage = "initializing Express";
  const app = createApp(config.CLIENT_ORIGIN, config.NODE_ENV);
  stage = "connecting to MongoDB";
  await connectDatabase(config.MONGODB_URI);
  app.locals.workspaceAccess.interrupted = Boolean(await Workspace.exists({ slug: "default", resetPending: true }));
  stage = "seeding ShopFlow";
  await seedIfEmpty(config.AUTO_SEED_IF_EMPTY);
  stage = "recovering pending flag audit records";
  await retryAudit();
  stage = "recovering pending workspace audit records";
  await retryWorkspaceAudit();
  stage = "opening the HTTP port";
  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(config.PORT, config.HOST, (error) => {
      if (error) reject(error);
      else resolve(listener);
    });
  });
  console.log(`FlagGuard API listening on ${config.HOST} port ${config.PORT}`);
  process.once("SIGINT", () => shutdown(server));
  process.once("SIGTERM", () => shutdown(server));
} catch (error) {
  const fields = stage === "loading configuration" && error.issues?.map((issue) => issue.path[0]);
  const detail = fields?.length ? ` Check ${fields.join(", ")}.` : "";
  console.error(`FlagGuard startup failed while ${stage}.${detail}`);
  process.exitCode = 1;
  await shutdown();
}
