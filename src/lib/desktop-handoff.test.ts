import { expect, test } from "bun:test";
import { validateDesktopPreview } from "./desktop-handoff";

test("desktop consent preview accepts only a loopback port and a short code (S1-2)", () => {
  expect(validateDesktopPreview({ port: 54321, fingerprint: "AB12-CD34" })).toEqual({ port: 54321, fingerprint: "AB12-CD34" });
  for (const bad of [null, "x", {}, { port: 80, fingerprint: "AB12-CD34" }, { port: 54321, fingerprint: "ab12-cd34" },
    { port: "54321", fingerprint: "AB12-CD34" }, { port: 54321 }]) expect(validateDesktopPreview(bad)).toBeNull();
});
