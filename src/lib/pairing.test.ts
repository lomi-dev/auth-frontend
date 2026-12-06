import { afterEach, beforeAll, describe, expect, test } from "bun:test";
import { Window } from "happy-dom";
import { accessLines, disconnectPair, fetchPair, lastSeen, parsePairResult, renderPair, type Pair } from "./pairing";

// Bodies copied from lomi-remote/docs/specs/pairing.md §7.4 and §7.6.
const WORK = ["workspace.read", "terminal.observe", "terminal.control", "terminal.manage", "files.read", "files.write", "git.read", "git.write", "chat.read", "chat.send", "workspace.open"];
const PAIRED = {
  pair: {
    pairId: "5b0e6c1a-8f2d-4c3b-9a7e-1d2c3b4a5f60",
    epoch: "2",
    createdAt: "1765031300000",
    you: null,
    members: [
      { slot: 1, kind: "desktop", name: "woro-macbook", deviceId: "1c8b7a6f-5e4d-4c3b-8a2f-1e0d9c8b7a6f", hostId: "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d", deviceFingerprint: "8f".repeat(32), hostFingerprint: "ac".repeat(32), lastSeenAt: "1765031900000" },
      { slot: 2, kind: "mobile", name: "iPhone", deviceId: "9c8b7a6f-5e4d-4c3b-8a2f-1e0d9c8b7a6f", hostId: null, deviceFingerprint: "8f".repeat(32), hostFingerprint: null, lastSeenAt: null },
    ],
    access: [
      { fromSlot: 1, toSlot: 2, access: { preset: "work", capabilities: WORK }, version: "1765031301000", updatedAt: "1765031301100" },
    ],
  },
};

const realFetch = globalThis.fetch;
const requests: { url: string; method: string; csrf: string | null }[] = [];

/** Serves one canned response the way auth-app does: JSON body, RemoteError on failure. */
function mockApi(status: number, body: unknown) {
  globalThis.fetch = (async (input: string, init: RequestInit) => {
    requests.push({ url: String(input), method: init.method ?? "GET", csrf: new Headers(init.headers).get("X-Lomi-Request") });
    return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
  }) as typeof fetch;
}

beforeAll(() => {
  const window = new Window();
  globalThis.document = window.document as unknown as Document;
});

afterEach(() => {
  globalThis.fetch = realFetch;
  requests.length = 0;
});

function render(state: Parameters<typeof renderPair>[1]): HTMLElement {
  const container = document.createElement("div");
  renderPair(container, state);
  return container;
}

describe("parsePairResult", () => {
  test("reads the spec body and the empty state", () => {
    const pair = parsePairResult(PAIRED)!;
    expect(pair.members.map(member => member.name)).toEqual(["woro-macbook", "iPhone"]);
    expect(parsePairResult({ pair: null })).toBeNull();    // 40 emoji are 40 characters in Postgres but 80 UTF-16 units.
    expect(parsePairResult({ pair: { ...PAIRED.pair, members: [{ ...PAIRED.pair.members[0], name: "📱".repeat(40) }, PAIRED.pair.members[1]] } })?.members[0].name).toHaveLength(80);
  });

  test("rejects bodies that are not a pair", () => {
    for (const body of [null, {}, { pair: { ...PAIRED.pair, members: [PAIRED.pair.members[0]] } },
      { pair: { ...PAIRED.pair, members: [PAIRED.pair.members[1], PAIRED.pair.members[0]] } },
      { pair: { ...PAIRED.pair, members: [{ ...PAIRED.pair.members[0], kind: "tv" }, PAIRED.pair.members[1]] } },
      { pair: { ...PAIRED.pair, members: [{ ...PAIRED.pair.members[0], name: "" }, PAIRED.pair.members[1]] } },
      { pair: { ...PAIRED.pair, access: [{ ...PAIRED.pair.access[0], toSlot: 1 }] } },
      { pair: { ...PAIRED.pair, access: [PAIRED.pair.access[0], PAIRED.pair.access[0]] } },
      { pair: { ...PAIRED.pair, access: [{ ...PAIRED.pair.access[0], access: { preset: "admin", capabilities: [] } }] } }]) {
      expect(() => parsePairResult(body)).toThrow("INVALID_PAIR");
    }
  });
});

describe("pair view", () => {
  test("paired: two cards with kind, last seen and read-only access", () => {
    const view = render({ kind: "paired", pair: parsePairResult(PAIRED)! });
    const cards = [...view.querySelectorAll(".device-card")];
    expect(view.querySelector("ul")?.getAttribute("aria-label")).toBe("Connected devices");
    expect(cards).toHaveLength(2);
    expect(cards[0]!.querySelector(".device-name")?.textContent).toBe("woro-macbook");
    expect(cards[0]!.querySelector(".device-kind")?.textContent).toBe("Lomi desktop");
    expect(cards[0]!.textContent).toContain("woro-macbook shares → iPhone: Work");
    expect(cards[1]!.querySelector(".device-kind")?.textContent).toBe("Lomi mobile");
    expect(cards[1]!.textContent).toContain("Not seen yet");
    expect(cards[1]!.textContent).toContain("Doesn’t share its workspaces");
    expect(view.querySelectorAll("button")).toHaveLength(0);
    expect(view.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  test("empty: tells the user to pair in the app and offers no way to connect", () => {
    const view = render({ kind: "empty" });
    expect(view.textContent).toBe("No connection. Pair devices in the Lomi app.");
    expect(view.querySelectorAll("button, a, form")).toHaveLength(0);
  });

  test("error and loading leave the view empty for the status line", () => {
    expect(render({ kind: "error" }).childNodes).toHaveLength(0);
    expect(render({ kind: "loading" }).childNodes).toHaveLength(0);
  });

  test("describes both directions between two desktops", () => {
    const both: Pair = parsePairResult({ pair: { ...PAIRED.pair, members: [PAIRED.pair.members[0], { ...PAIRED.pair.members[1], kind: "desktop", name: "woro-linux" }],
      access: [PAIRED.pair.access[0], { ...PAIRED.pair.access[0], fromSlot: 2, toSlot: 1, access: { preset: "view", capabilities: [] } }] } })!;
    expect(accessLines(both, both.members[1])).toEqual(["woro-linux shares → woro-macbook: View"]);
    expect(lastSeen(both.members[0], 1765031900000 + 5 * 60_000)).toBe("5 minutes ago");
  });
});

describe("pair API", () => {
  test("GET /remote/pair loads the pair", async () => {
    mockApi(200, PAIRED);
    expect((await fetchPair())?.pairId).toBe(PAIRED.pair.pairId);
    expect(requests).toEqual([{ url: "/remote/pair", method: "GET", csrf: null }]);
  });

  test("GET failure surfaces the API error", async () => {
    mockApi(503, { code: "SERVICE_UNAVAILABLE", message: "down", retryable: true, effect: "none", details: {} });
    await expect(fetchPair()).rejects.toMatchObject({ code: "SERVICE_UNAVAILABLE", status: 503 });
  });

  test("DELETE /remote/pair sends the CSRF header and reports the result", async () => {
    mockApi(200, { revoked: true });
    expect(await disconnectPair()).toBe("revoked");
    expect(requests).toEqual([{ url: "/remote/pair", method: "DELETE", csrf: "1" }]);
    mockApi(200, { revoked: false });
    expect(await disconnectPair()).toBe("none");
  });

  test("an old sign-in asks for a fresh one; an ended session asks to sign in", async () => {
    mockApi(401, { code: "REAUTH_REQUIRED", message: "Sign in again.", retryable: false, effect: "none", details: {} });
    expect(await disconnectPair()).toBe("reauth");
    mockApi(401, { code: "SESSION_REQUIRED" });
    expect(await disconnectPair()).toBe("signin");
  });

  test("other failures and malformed bodies are errors", async () => {
    mockApi(503, { code: "SERVICE_UNAVAILABLE", message: "down", retryable: true, effect: "none", details: {} });
    expect(await disconnectPair()).toMatchObject({ error: { code: "SERVICE_UNAVAILABLE" } });
    mockApi(200, { ok: true });
    expect(await disconnectPair()).toMatchObject({ error: new Error("INVALID_PAIR_DELETE") });
  });
});
