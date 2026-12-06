import { describe, expect, test } from "bun:test";
import { loginContext } from "./login-context";

describe("loginContext", () => {
  test("names the flow the user returns to", () => {
    expect(loginContext("/desktop?request=x")?.title).toBe("Sign in to Lomi Desktop");
    expect(loginContext("/remote?request=x")?.title).toBe("Sign in to Remote");
    expect(loginContext("/device?user_code=ABCD-EFGH")?.title).toBe("Sign in to connect a device");
    expect(loginContext("/device")?.title).toBe("Sign in to connect a device");
    expect(loginContext("/account?reauth=all")?.title).toBe("Confirm it’s you");
  });

  test("keeps the default copy for the plain account page", () => {
    expect(loginContext("/account")).toBeNull();
  });
});
