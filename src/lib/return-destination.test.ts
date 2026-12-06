import { describe, expect, test } from "bun:test";
import { buildReauthReturn, readReauthIntent, resolveReturnDestination } from "./return-destination";

describe("pair re-authentication", () => {
  test("returns to the account page with the disconnect intent", () => {
    expect(buildReauthReturn({ kind: "pair" })).toBe("/account?reauth=pair");
    expect(readReauthIntent("?reauth=pair")).toEqual({ kind: "pair" });
    expect(readReauthIntent("?reauth=pair&session=x")).toBeNull();
    expect(resolveReturnDestination("?returnTo=%2Faccount%3Freauth%3Dpair", "https://auth.lomi.dev")).toBe("/account?reauth=pair");
  });
});
