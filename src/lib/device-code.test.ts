import { expect, test } from "bun:test";
import { formatHostFingerprint } from "./device-code";

test("host approval needs a full key fingerprint to display (S1-7)", () => {
  expect(formatHostFingerprint("ab".repeat(32))).toBe(Array(8).fill("abababab").join(" "));
  for (const bad of [undefined, null, "", "ab", "AB".repeat(32), "ab".repeat(33)]) expect(formatHostFingerprint(bad)).toBeNull();
});
