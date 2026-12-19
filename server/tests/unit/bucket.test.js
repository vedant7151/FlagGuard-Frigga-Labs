import { expect, test } from "vitest";
import { computeBucket } from "../../src/domain/bucket.js";

test.each([["demo", "a", 71], ["demo", "c", 17], ["demo:r", "a", 2], ["other", "a", 69]])(
  "stable bucket for %s and %s", (key, user, expected) => {
    expect(computeBucket(key, user)).toBe(expected);
    expect(computeBucket(key, user)).toBe(expected);
  }
);
