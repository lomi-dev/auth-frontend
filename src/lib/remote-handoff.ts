const requestPattern = /^\?request=([A-Za-z0-9_-]{43})$/;
// Exact pairs: this portal origin may hand a code only to its own Remote origin. Production never
// accepts staging or local callbacks, even if an API response supplies one. Add a staging pair only
// to a build deployed on a staging portal.
const remoteOriginByPortal: Readonly<Record<string, string>> = {
  "https://auth.lomi.dev": "https://remote.lomi.dev",
  "http://localhost:4321": "http://localhost:4322",
  "https://localhost:8443": "https://localhost:8444",
};
export type RemoteConsentKind = "account" | "workspace";

/** Accept only the two scope sets issued by the Remote login flow. */
export function validateRemoteScope(value: unknown): RemoteConsentKind | null {
  if (!Array.isArray(value)) return null;
  if (value.length === 1 && value[0] === "remote:account:read") return "account";
  if (
    value.length === 2 &&
    value[0] === "remote:account:read" &&
    value[1] === "remote:v3:consumer"
  )
    return "workspace";
  return null;
}

export function readRemoteRequest(search: string, href: string): string | null {
  if (href.includes("#")) return null;
  return requestPattern.exec(search)?.[1] ?? null;
}
export function validateRemoteOrigin(value: unknown, identityOrigin?: string): string | null {
  if (typeof value !== "string" || identityOrigin === undefined) return null;
  return Object.hasOwn(remoteOriginByPortal, identityOrigin) && remoteOriginByPortal[identityOrigin] === value ? value : null;
}
/** Server-issued, exact registered origins only; never accept a browser-supplied callback. */
export function validateRemoteCallback(
  value: unknown,
  origin: string,
  action: "approve" | "deny",
  identityOrigin?: string,
): string | null {
  if (typeof value !== "string" || !validateRemoteOrigin(origin, identityOrigin)) return null;
  if (action === "deny")
    return value === `${origin}/?auth=cancelled` ? value : null;
  const escapedOrigin = origin.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(
    `^${escapedOrigin}/auth/callback\\?code=[A-Za-z0-9_-]{43}&state=[A-Za-z0-9_-]{43}$`,
  ).test(value)
    ? value
    : null;
}
