import { apiRequest } from "./api";
import { timeAgo } from "./time";

// Shapes of GET /remote/pair (lomi-remote/docs/specs/pairing.md §7.4).
export type PairMemberKind = "desktop" | "host" | "mobile" | "web";
export type AccessPreset = "view" | "work" | "full" | "custom";

export interface PairMember {
  slot: 1 | 2;
  kind: PairMemberKind;
  name: string;
  lastSeenAt: string | null;
}

export interface PairAccessEdge {
  fromSlot: 1 | 2;
  toSlot: 1 | 2;
  access: { preset: AccessPreset; capabilities: string[] };
}

export interface Pair {
  pairId: string;
  members: [PairMember, PairMember];
  access: PairAccessEdge[];
}

export type PairState =
  | { kind: "loading" }
  | { kind: "empty" }
  | { kind: "paired"; pair: Pair }
  | { kind: "error" };

const KINDS: readonly string[] = ["desktop", "host", "mobile", "web"];
const PRESETS: readonly string[] = ["view", "work", "full", "custom"];

export const KIND_LABEL: Record<PairMemberKind, string> = {
  desktop: "Lomi desktop",
  host: "Lomi CLI host",
  mobile: "Lomi mobile",
  web: "Browser",
};

const PRESET_LABEL: Record<AccessPreset, string> = {
  view: "View",
  work: "Work",
  full: "Full",
  custom: "Custom",
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validMember(value: unknown, slot: 1 | 2): value is PairMember {
  return isRecord(value) && value.slot === slot && KINDS.includes(value.kind as string) &&
    typeof value.name === "string" && value.name.length >= 1 && [...value.name].length <= 40 /* code points, as Postgres char_length */ &&
    (value.lastSeenAt === null || (typeof value.lastSeenAt === "string" && /^\d{1,16}$/.test(value.lastSeenAt)));
}

function validEdge(value: unknown): value is PairAccessEdge {
  return isRecord(value) && (value.fromSlot === 1 || value.fromSlot === 2) &&
    (value.toSlot === 1 || value.toSlot === 2) && value.fromSlot !== value.toSlot &&
    isRecord(value.access) && PRESETS.includes(value.access.preset as string) &&
    Array.isArray(value.access.capabilities);
}

/** Parses the GET /remote/pair body; `null` means the account has no active pair. */
export function parsePairResult(value: unknown): Pair | null {
  if (!isRecord(value) || !("pair" in value)) throw new Error("INVALID_PAIR");
  const pair = value.pair;
  if (pair === null) return null;
  if (!isRecord(pair) || typeof pair.pairId !== "string" || !Array.isArray(pair.members) || pair.members.length !== 2 ||
    !validMember(pair.members[0], 1) || !validMember(pair.members[1], 2) ||
    !Array.isArray(pair.access) || pair.access.length > 2 || !pair.access.every(validEdge) ||
    new Set(pair.access.map((edge: PairAccessEdge) => edge.fromSlot)).size !== pair.access.length) throw new Error("INVALID_PAIR");
  return { pairId: pair.pairId, members: [pair.members[0], pair.members[1]], access: pair.access };
}

export async function fetchPair(): Promise<Pair | null> {
  return parsePairResult(await apiRequest<unknown>("/remote/pair", { signal: AbortSignal.timeout(8000) }));
}

export type DisconnectOutcome = "revoked" | "none" | "reauth" | "signin" | { error: unknown };

/** DELETE /remote/pair, sorted into what the page does next ("none": there was no active pair any more). */
export async function disconnectPair(): Promise<DisconnectOutcome> {
  try {
    const result = await apiRequest<unknown>("/remote/pair", { method: "DELETE", signal: AbortSignal.timeout(10000) });
    if (!isRecord(result) || typeof result.revoked !== "boolean") return { error: new Error("INVALID_PAIR_DELETE") };
    return result.revoked ? "revoked" : "none";
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    if (code === "REAUTH_REQUIRED") return "reauth";
    if (code === "SESSION_REQUIRED" || code === "AUTH_REQUIRED") return "signin";
    return { error };
  }
}

export function pairTitle(pair: Pair): string {
  return `${pair.members[0].name} ↔ ${pair.members[1].name}`;
}

/** "woro-macbook shares → iPhone: Work" for every direction the device shares, or a plain line when it shares nothing. */
export function accessLines(pair: Pair, member: PairMember): string[] {
  const lines = pair.access
    .filter(edge => edge.fromSlot === member.slot)
    .map(edge => `${member.name} shares → ${pair.members[edge.toSlot - 1]!.name}: ${PRESET_LABEL[edge.access.preset]}`);
  return lines.length ? lines : ["Doesn’t share its workspaces"];
}

export function lastSeen(member: PairMember, now = Date.now()): string {
  return member.lastSeenAt === null ? "Not seen yet" : timeAgo(new Date(Number(member.lastSeenAt)).toISOString(), now);
}

const ICONS: Record<PairMemberKind, string> = {
  host: "M5 3.5h14A1.5 1.5 0 0 1 20.5 5v4A1.5 1.5 0 0 1 19 10.5H5A1.5 1.5 0 0 1 3.5 9V5A1.5 1.5 0 0 1 5 3.5Zm0 2v3h14v-3H5Zm0 8h14a1.5 1.5 0 0 1 1.5 1.5v4a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19v-4A1.5 1.5 0 0 1 5 13.5Zm0 2v3h14v-3H5Zm2-9h2v1.5H7V6.5Zm0 10h2V18H7v-1.5Z",
  desktop: "M4 4.5h16A1.5 1.5 0 0 1 21.5 6v10A1.5 1.5 0 0 1 20 17.5h-6.8l.45 2h2.1v1.5h-7.5V19.5h2.1l.45-2H4A1.5 1.5 0 0 1 2.5 16V6A1.5 1.5 0 0 1 4 4.5Zm0 2v9h16v-9H4Z",
  mobile: "M7 2.5h10A2.5 2.5 0 0 1 19.5 5v14a2.5 2.5 0 0 1-2.5 2.5H7A2.5 2.5 0 0 1 4.5 19V5A2.5 2.5 0 0 1 7 2.5Zm0 2A.5.5 0 0 0 6.5 5v14c0 .28.22.5.5.5h10a.5.5 0 0 0 .5-.5V5a.5.5 0 0 0-.5-.5H7Zm3 12.5h4v1.5h-4V17Z",
  web: "M4 3.5h16A1.5 1.5 0 0 1 21.5 5v14a1.5 1.5 0 0 1-1.5 1.5H4A1.5 1.5 0 0 1 2.5 19V5A1.5 1.5 0 0 1 4 3.5Zm.5 5v10h15v-10h-15Zm0-3v1.5h15V5.5h-15Z",
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text = ""): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

export function deviceIcon(kind: PairMemberKind): HTMLSpanElement {
  const wrap = el("span", "row-icon");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", ICONS[kind]);
  svg.append(path);
  wrap.append(svg);
  return wrap;
}

function deviceCard(pair: Pair, member: PairMember): HTMLLIElement {
  const card = el("li", "panel device-card");
  const head = el("div", "device-head");
  const text = el("div", "device-text");
  text.append(el("h3", "device-name", member.name), el("p", "device-kind", KIND_LABEL[member.kind]));
  head.append(deviceIcon(member.kind), text);
  const details = el("dl", "device-details");
  const seen = el("div", "");
  seen.append(el("dt", "", "Last seen"), el("dd", "", lastSeen(member)));
  const access = el("div", "");
  access.append(el("dt", "", "Access"));
  for (const line of accessLines(pair, member)) access.append(el("dd", "", line));
  details.append(seen, access);
  card.append(head, details);
  return card;
}

/** Fills the Connected devices view: two cards, the empty line, or nothing while loading or after an error. */
export function renderPair(container: HTMLElement, state: PairState) {
  if (state.kind === "paired") {
    const list = el("ul", "device-grid");
    list.setAttribute("aria-label", "Connected devices");
    list.append(...state.pair.members.map(member => deviceCard(state.pair, member)));
    container.replaceChildren(list);
  } else if (state.kind === "empty") {
    container.replaceChildren(el("p", "panel pair-empty", "No connection. Pair devices in the Lomi app."));
  } else {
    container.replaceChildren();
  }
}
