import { expect, test } from "bun:test";
import { validateRemoteCallback, validateRemoteOrigin } from "./remote-handoff";

test("local Remote origins are accepted only as exact loopback pairs", () => {
  expect(validateRemoteOrigin("http://localhost:4322", "http://localhost:4321")).toBe("http://localhost:4322");
  expect(validateRemoteOrigin("https://localhost:8444", "https://localhost:8443")).toBe("https://localhost:8444");
  expect(validateRemoteOrigin("https://localhost:8444", "http://localhost:4321")).toBeNull();
  expect(validateRemoteOrigin("https://localhost:8444", "https://auth.lomi.dev")).toBeNull();
  expect(validateRemoteOrigin("http://localhost:4322", "https://auth.lomi.dev")).toBeNull();
});

test("the production portal accepts only the production Remote origin (S2-9)", () => {
  const portal = "https://auth.lomi.dev";
  expect(validateRemoteOrigin("https://remote.lomi.dev", portal)).toBe("https://remote.lomi.dev");
  expect(validateRemoteOrigin("https://remote-staging.lomi.dev", portal)).toBeNull();
  expect(validateRemoteOrigin("https://remote.lomi.dev", undefined)).toBeNull();
  expect(validateRemoteOrigin("https://remote.lomi.dev", "http://localhost:4321")).toBeNull();
  expect(validateRemoteOrigin("https://remote.lomi.dev", "__proto__")).toBeNull();
  const code = "A".repeat(43);
  expect(validateRemoteCallback(`https://remote-staging.lomi.dev/auth/callback?code=${code}&state=${code}`, "https://remote-staging.lomi.dev", "approve", portal)).toBeNull();
});
