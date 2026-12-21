import { loadEnvFile } from "node:process";
import { z } from "zod";

const schema = z.object({
  HOST: z.string().trim().min(1).optional(),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  MONGODB_URI: z.string().regex(/^mongodb(?:\+srv)?:\/\/[^/\s?#]+(?:\/[^/\s?#]*)?(?:\?\S*)?$/)
    .default("mongodb://127.0.0.1:27017/flagguard"),
  CLIENT_ORIGIN: z.url({ protocol: /^https?$/ })
    .refine((value) => URL.canParse(value) && new URL(value).origin === value)
    .default("http://localhost:5173"),
  AUTO_SEED_IF_EMPTY: z.enum(["true", "false"]).default("true")
    .transform((value) => value === "true"),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development")
});

export function loadConfig() {
  try {
    loadEnvFile(new URL("../../.env", import.meta.url));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const config = schema.parse(process.env);
  config.HOST ??= config.NODE_ENV === "production" ? "0.0.0.0" : "127.0.0.1";
  return config;
}
