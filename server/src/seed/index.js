import { connectDatabase, disconnectDatabase } from "../config/db.js";
import { loadConfig } from "../config/env.js";
import { seedDemo } from "./demo.js";

try {
  const config = loadConfig();
  await connectDatabase(config.MONGODB_URI);
  const { workspaceCount, flagCount } = await seedDemo();
  console.log(`ShopFlow inserted ${workspaceCount} workspace(s) and ${flagCount} flag(s).`);
} catch {
  console.error("ShopFlow seed failed. Check configuration and MongoDB connectivity.");
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
}
