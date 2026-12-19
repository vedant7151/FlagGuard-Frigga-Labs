import { createHash } from "node:crypto";

export function computeBucket(flagKey, userId) {
  const hash = createHash("sha256").update(`${flagKey}:${userId}`).digest();
  return hash.readUInt32BE(0) % 100;
}
