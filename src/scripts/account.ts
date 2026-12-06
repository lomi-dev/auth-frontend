import { formatDay, timeAgo } from "../lib/time";
import { apiRequest, formatDate, initials, userFacingError, type AccountSession, type MeResponse, type SessionListResponse } from "../lib/api";
import { authClient } from "../lib/auth-client";
import { validateAccountImage } from "../lib/account-image";
import { disconnectPair, deviceIcon, fetchPair, KIND_LABEL, pairTitle, renderPair, type Pair, type PairState } from "../lib/pairing";
import { buildLoginUrl, buildReauthReturn, readReauthIntent, type ReauthIntent } from "../lib/return-destination";

type SessionAction = { kind: "single"; sessionId: string; label: string } | { kind: "all" } | { kind: "pair" };

const pageStatus = document.querySelector<HTMLParagraphElement>("#account-status");
const content = document.querySelector<HTMLElement>("#account-content");
const profileImage = document.querySelector<HTMLImageElement>("#profile-image");
const profileInitials = document.querySelector<HTMLElement>("#profile-initials");
const profileName = document.querySelector<HTMLElement>("#profile-name");
const profileHandle = document.querySelector<HTMLElement>("#profile-handle");
const profileEmail = document.querySelector<HTMLElement>("#profile-email");
const profileStatus = document.querySelector<HTMLElement>("#profile-status");
const sessionsList = document.querySelector<HTMLUListElement>("#sessions-list");
const sessionListStatus = document.querySelector<HTMLParagraphElement>("#session-list-status");
const sessionsEmpty = document.querySelector<HTMLElement>("#sessions-empty");
const loadMoreButton = document.querySelector<HTMLButtonElement>("#load-more-sessions");
const revokeAllButton = document.querySelector<HTMLButtonElement>("#revoke-all-sessions");
const confirmDialog = document.querySelector<HTMLDialogElement>("#confirm-dialog");
const confirmTitle = document.querySelector<HTMLHeadingElement>("#confirm-title");
const confirmCopy = document.querySelector<HTMLParagraphElement>("#confirm-copy");
const confirmButton = document.querySelector<HTMLButtonElement>("#confirm-action");
const cancelButton = document.querySelector<HTMLButtonElement>("#confirm-cancel");
const reauthPanel = document.querySelector<HTMLElement>("#reauth-panel");
const reauthTitle = document.querySelector<HTMLElement>("#reauth-title");
const reauthDescription = document.querySelector<HTMLParagraphElement>("#reauth-description");
const reauthStartButton = document.querySelector<HTMLButtonElement>("#reauth-start");
const reauthContinueButton = document.querySelector<HTMLButtonElement>("#reauth-continue");
const userName = document.querySelector<HTMLElement>("#user-name");
const userHandle = document.querySelector<HTMLElement>("#user-handle");
const userInitials = document.querySelector<HTMLElement>("#user-initials");
const sessionExpiry = document.querySelector<HTMLElement>("#session-expiry");
const pairView = document.querySelector<HTMLElement>("#pair-view");
const pairStatus = document.querySelector<HTMLParagraphElement>("#pair-status");
const refreshPairButton = document.querySelector<HTMLButtonElement>("#refresh-pair");
const disconnectPairButton = document.querySelector<HTMLButtonElement>("#disconnect-pair");
const VIEWS = ["overview", "sessions", "devices"];
const signOutButton = document.querySelector<HTMLButtonElement>("#sign-out");

let nextCursor: string | null = null;
let totalShown = 0;
const shownSessions: AccountSession[] = [];
let pendingAction: SessionAction | null = null;
let reauthIntent: ReauthIntent | null = null;
let currentPair: Pair | null = null;
const seenSessions = new Set<string>();

function setPageStatus(message: string, tone: "info" | "success" | "warning" | "danger" = "info", requestId: string | null = null) {
  if (!pageStatus) return;
  pageStatus.className = `notice notice-${tone} account-status`;
  pageStatus.replaceChildren(document.createTextNode(message));
  if (requestId) {
    const reference = document.createElement("code");
    reference.className = "request-id";
    reference.textContent = `Reference: ${requestId}`;
    pageStatus.append(reference);
  }
  pageStatus.hidden = false;
}

function hidePageStatus() {
  if (pageStatus) pageStatus.hidden = true;
}

function showSessionStatus(message: string, tone: "info" | "success" | "warning" | "danger" | "quiet" = "info", requestId: string | null = null) {
  if (!sessionListStatus) return;
  sessionListStatus.className = tone === "quiet" ? "visually-hidden" : `loading-line list-status ${tone === "danger" ? "list-error" : ""}`;
  sessionListStatus.replaceChildren(document.createTextNode(message));
  if (requestId) {
    const reference = document.createElement("code");
    reference.className = "request-id";
    reference.textContent = `Reference: ${requestId}`;
    sessionListStatus.append(reference);
  }
  sessionListStatus.hidden = false;
}

function validIsoDate(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) && date.toISOString() === value;
}

function cell(label: string, text: string): HTMLSpanElement {
  const element = textElement("span", "cell", text);
  element.dataset.label = label;
  return element;
}

function textElement<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text: string): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
}

/** Fills one of the overview's short lists and shows its empty line when there is nothing to list. */
function renderOverviewList<T>(id: string, items: T[], render: (item: T) => HTMLLIElement) {
  const list = document.getElementById(id);
  if (!list) return;
  list.replaceChildren(...items.slice(0, 4).map(render));
  const empty = document.querySelector<HTMLElement>(`[data-empty-for="${id}"]`);
  if (empty) empty.hidden = items.length !== 0;
}

function apiErrorCode(error: unknown): string | null {
  if (typeof error === "object" && error !== null && "code" in error) return String(error.code);
  return null;
}
function validSession(value: unknown): value is AccountSession {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Partial<AccountSession>;
  return typeof item.id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(item.id) &&
    (item.kind === "desktop" || item.kind === "browser" || item.kind === "unknown") &&
    typeof item.createdAt === "string" && typeof item.updatedAt === "string" &&
    typeof item.expiresAt === "string" && typeof item.isCurrent === "boolean";
}

function sessionTitle(session: AccountSession): string {
  if (session.isCurrent) return "This browser";
  if (session.kind === "desktop") return "Lomi desktop";
  if (session.kind === "browser") return "Browser session";
  return "Other session";
}

function sessionHead(session: AccountSession, titleClass: string): HTMLElement[] {
  // Sessions keep their old look: a monitor for desktop, the narrow device for everything else.
  const icon = deviceIcon(session.kind === "desktop" ? "desktop" : "mobile");
  const title = textElement("span", titleClass, sessionTitle(session));
  if (session.isCurrent) title.append(textElement("span", "badge badge-neutral", "Current"));
  return [icon, title];
}

function createSessionItem(session: AccountSession): HTMLLIElement {
  const item = document.createElement("li");
  item.className = "row";

  const main = document.createElement("div");
  main.className = "cell cell-main";
  main.append(...sessionHead(session, "row-title"));

  const active = cell("Last active", timeAgo(session.updatedAt));
  active.title = formatDate(session.updatedAt);
  const created = cell("Signed in", formatDay(session.createdAt));
  created.title = formatDate(session.createdAt);
  const expires = cell("Expires", formatDay(session.expiresAt));
  expires.title = formatDate(session.expiresAt);

  const actions = document.createElement("div");
  actions.className = "cell cell-actions";
  const revoke = document.createElement("button");
  revoke.type = "button";
  revoke.className = "button button-quiet button-danger button-small";
  revoke.textContent = "Revoke";
  revoke.setAttribute("aria-label", `Revoke ${sessionTitle(session)} session`);
  revoke.addEventListener("click", () => openConfirm({ kind: "single", sessionId: session.id, label: sessionTitle(session) }));
  actions.append(revoke);

  item.append(main, active, created, expires, actions);
  return item;
}

function createSessionSummary(session: AccountSession): HTMLLIElement {
  const item = document.createElement("li");
  item.className = "mini-row";
  const when = textElement("span", "mini-meta", timeAgo(session.updatedAt));
  when.title = formatDate(session.updatedAt);
  item.append(...sessionHead(session, "mini-title"), when);
  return item;
}

function setProfile(me: MeResponse) {
  const name = me.user.displayName || "Lomi account";
  if (profileInitials) profileInitials.textContent = initials(name);
  const image = validateAccountImage(me.user.image);
  if (profileImage && image) {
    profileImage.onload = () => {
      profileImage.hidden = false;
      if (profileInitials) profileInitials.hidden = true;
    };
    profileImage.onerror = () => {
      profileImage.hidden = true;
      if (profileInitials) profileInitials.hidden = false;
    };
    profileImage.src = image;
  }
  if (profileName) profileName.textContent = name;
  const handle = me.user.githubLogin ? `@${me.user.githubLogin}` : "GitHub account";
  const email = me.user.email || "Not shared with Lomi";
  if (userName) userName.textContent = name;
  if (userHandle) userHandle.textContent = handle;
  if (userInitials) userInitials.textContent = initials(name);
  if (profileHandle) profileHandle.textContent = handle;
  if (profileEmail) profileEmail.textContent = email;
  if (sessionExpiry && validIsoDate(me.session?.expiresAt)) {
    sessionExpiry.textContent = formatDay(me.session.expiresAt);
    sessionExpiry.title = formatDate(me.session.expiresAt);
  }
  if (profileStatus) {
    const statusText = profileStatus.querySelector("span:last-child");
    if (statusText) statusText.textContent = me.user.status === "active" ? "Active" : "Unavailable";
    profileStatus.classList.toggle("status-pill-inactive", me.user.status !== "active");
  }
}

function setCount(selector: string, text: string) {
  for (const element of document.querySelectorAll<HTMLElement>(selector)) element.textContent = text;
}

function setSessionCount(count: number) {
  setCount("[data-session-count]", `${count}${nextCursor ? "+" : ""}`);
}

/** Shows the view named by the URL hash; unknown hashes fall back to the overview. */
function showView(moveFocus: boolean) {
  const hash = window.location.hash.slice(1);
  const view = VIEWS.includes(hash) ? hash : "overview";
  for (const section of document.querySelectorAll<HTMLElement>("[data-view]")) section.hidden = section.dataset.view !== view;
  for (const link of document.querySelectorAll<HTMLAnchorElement>("[data-nav]")) {
    if (link.dataset.nav === view) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  // The reauth panel belongs to the view its pending action came from.
  if (reauthPanel && reauthIntent) reauthPanel.hidden = view !== (reauthIntent.kind === "pair" ? "devices" : "sessions");
  const crumb = document.querySelector<HTMLElement>("#crumb-current");
  const section = document.querySelector<HTMLElement>(`[data-view="${view}"]`);
  if (crumb && section?.dataset.title) crumb.textContent = section.dataset.title;
  if (moveFocus) {
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>(`[data-view="${view}"] h1`)?.focus();
  }
}

async function loadSessions(append = false) {
  if (!sessionsList) return;
  const query = new URLSearchParams();
  if (append && nextCursor) query.set("cursor", nextCursor);
  const path = `/v1/account/sessions${query.size ? `?${query.toString()}` : ""}`;
  if (loadMoreButton) {
    loadMoreButton.disabled = true;
    loadMoreButton.setAttribute("aria-busy", "true");
  }
  showSessionStatus(append ? "Loading more sessions…" : "Loading sessions…");

  try {
    const response = await apiRequest<SessionListResponse>(path);
    const sessions = Array.isArray(response.sessions) ? response.sessions.filter(validSession) : [];
    for (const session of sessions) {
      if (seenSessions.has(session.id)) continue;
      seenSessions.add(session.id);
      sessionsList.append(createSessionItem(session));
      shownSessions.push(session);
      totalShown += 1;
    }
    nextCursor = typeof response.nextCursor === "string" && response.nextCursor.length <= 256 ? response.nextCursor : null;
    if (loadMoreButton) loadMoreButton.hidden = !nextCursor;
    if (sessionsEmpty) sessionsEmpty.hidden = totalShown !== 0;
    setSessionCount(totalShown);
    renderOverviewList("overview-sessions", shownSessions, createSessionSummary);
    showSessionStatus(totalShown ? `${totalShown} ${totalShown === 1 ? "session" : "sessions"} shown` : "No active sessions were returned.", "quiet");
  } catch (error) {
    const friendly = userFacingError(error);
    showSessionStatus(friendly.message, "danger", friendly.requestId);
    if (apiErrorCode(error) === "SESSION_REQUIRED") {
      const intent = readReauthIntent(window.location.search);
      window.location.replace(buildLoginUrl(intent ? buildReauthReturn(intent) : "/account"));
    }
  } finally {
    if (loadMoreButton) {
      loadMoreButton.disabled = false;
      loadMoreButton.removeAttribute("aria-busy");
    }
  }
}

function showPairStatus(message: string, tone: "info" | "success" | "danger" | "quiet" = "info") {
  if (!pairStatus) return;
  pairStatus.className = tone === "quiet" ? "visually-hidden" : `notice notice-${tone} pair-status`;
  pairStatus.textContent = message;
}

function setPairState(state: PairState) {
  currentPair = state.kind === "paired" ? state.pair : null;
  if (pairView) renderPair(pairView, state);
  if (disconnectPairButton) disconnectPairButton.hidden = state.kind !== "paired";
  const overview = document.querySelector<HTMLElement>("#overview-pair");
  if (overview) overview.textContent = state.kind === "paired" ? pairTitle(state.pair) : state.kind === "empty" ? "Not connected" : "—";
  renderOverviewList("overview-devices", currentPair?.members ?? [], member => {
    const item = document.createElement("li");
    item.className = "mini-row";
    item.append(deviceIcon(member.kind), textElement("span", "mini-title", member.name), textElement("span", "mini-meta", KIND_LABEL[member.kind]));
    return item;
  });
  setCount("[data-device-count]", state.kind === "paired" ? "2" : state.kind === "empty" ? "0" : "—");
}

/** Loads the pair into the view; `false` when it could not be loaded. */
async function loadPair(): Promise<boolean> {
  if (refreshPairButton) refreshPairButton.disabled = true;
  showPairStatus("Loading connected devices…", "quiet");
  try {
    const pair = await fetchPair();
    setPairState(pair ? { kind: "paired", pair } : { kind: "empty" });
    showPairStatus(pair ? `Connected: ${pairTitle(pair)}.` : "No connection.", "quiet");
    return true;
  } catch (error) {
    setPairState({ kind: "error" });
    if (apiErrorCode(error) === "SESSION_REQUIRED" || apiErrorCode(error) === "AUTH_REQUIRED") {
      const intent = readReauthIntent(window.location.search);
      window.location.replace(buildLoginUrl(intent ? buildReauthReturn(intent) : "/account"));
      return false;
    }
    showPairStatus(`We couldn’t load your connected devices. ${userFacingError(error).message}`, "danger");
    return false;
  } finally {
    if (refreshPairButton) refreshPairButton.disabled = false;
  }
}

async function performDisconnect() {
  if (confirmButton) {
    confirmButton.disabled = true;
    confirmButton.setAttribute("aria-busy", "true");
  }
  try {
    const outcome = await disconnectPair();
    if (confirmDialog?.open) confirmDialog.close();
    if (outcome === "reauth") {
      setReauthPanel({ kind: "pair" }, false);
      showPairStatus("A fresh sign-in is required to disconnect devices.", "info");
      reauthStartButton?.focus();
      return;
    }
    if (outcome === "signin") {
      window.location.replace(buildLoginUrl(buildReauthReturn({ kind: "pair" })));
      return;
    }
    // The disconnect button may disappear below, so focus goes to the view heading.
    if (typeof outcome === "object") {
      // A timeout may still have disconnected on the server: show the state as it is now.
      const loaded = await loadPair();
      const certain = (outcome.error as { effect?: unknown } | null)?.effect === "none";
      if (loaded) showPairStatus(`${certain ? "The devices were not disconnected." : "Lomi couldn’t confirm the disconnect; the list shows the current state."} ${userFacingError(outcome.error).message}`, "danger");
      document.querySelector<HTMLElement>("#devices-title")?.focus();
      return;
    }
    reauthIntent = null;
    if (reauthPanel) reauthPanel.hidden = true;
    if (await loadPair()) showPairStatus(outcome === "revoked" ? "Devices disconnected. They no longer see each other’s workspaces." : "There was no connection to disconnect.", "success");
    document.querySelector<HTMLElement>("#devices-title")?.focus();
  } finally {
    if (confirmButton) {
      confirmButton.disabled = false;
      confirmButton.removeAttribute("aria-busy");
    }
  }
}

function setReauthPanel(intent: ReauthIntent, afterLogin: boolean) {
  reauthIntent = intent;
  if (reauthPanel) reauthPanel.hidden = false;
  if (reauthTitle) reauthTitle.textContent = afterLogin ? "Continue your account security change" : "Verify with GitHub to continue";
  if (reauthDescription) {
    reauthDescription.textContent = afterLogin
      ? "Your GitHub sign-in is complete. Continue to apply the change you requested."
      : "A fresh sign-in is required before Lomi can make this account security change.";
  }
  if (reauthStartButton) reauthStartButton.hidden = afterLogin;
  if (reauthContinueButton) {
    reauthContinueButton.hidden = !afterLogin;
    reauthContinueButton.textContent = intent.kind === "all" ? "Continue revoking all sessions"
      : intent.kind === "pair" ? "Continue disconnecting devices" : "Continue revoking session";
  }
}

function openConfirm(action: SessionAction) {
  pendingAction = action;
  if (!confirmDialog || !confirmTitle || !confirmCopy || !confirmButton) return;
  if (action.kind === "all") {
    confirmTitle.textContent = "Sign out everywhere?";
    confirmCopy.textContent = "This revokes every active Lomi session, including Lomi desktop and this browser. You’ll need to sign in again for online account services; local desktop work remains available.";
    confirmButton.textContent = "Revoke all sessions";
  } else if (action.kind === "single") {
    confirmTitle.textContent = `Revoke ${action.label.toLowerCase()}?`;
    confirmCopy.textContent = "That session will no longer be able to access Lomi. This action can’t be undone.";
    confirmButton.textContent = "Revoke session";
  } else {
    confirmTitle.textContent = "Disconnect these devices?";
    confirmCopy.textContent = `${currentPair ? pairTitle(currentPair) : "Your connected devices"} will stop seeing each other’s workspaces right away. No projects or files are deleted. To connect devices again, pair them in the Lomi app.`;
    confirmButton.textContent = "Disconnect";
  }
  if (typeof confirmDialog.showModal === "function") confirmDialog.showModal();
  else if (window.confirm(confirmCopy.textContent)) void performAction(action);
}

async function performAction(action: SessionAction) {
  if (action.kind === "pair") {
    await performDisconnect();
    return;
  }
  if (confirmButton) {
    confirmButton.disabled = true;
    confirmButton.setAttribute("aria-busy", "true");
  }
  const intent: ReauthIntent = action.kind === "all" ? { kind: "all" } : { kind: "single", sessionId: action.sessionId };

  try {
    if (action.kind === "all") {
      await apiRequest<void>("/v1/account/sessions/revoke-all", { method: "POST", body: {} });
    } else {
      await apiRequest<void>(`/v1/account/sessions/${encodeURIComponent(action.sessionId)}`, { method: "DELETE" });
    }
    if (confirmDialog?.open) confirmDialog.close();
    hidePageStatus();
    setPageStatus(action.kind === "all" ? "All Lomi sessions were revoked." : `${action.label} session was revoked.`, "success");

    if (action.kind === "all" || action.label === "This browser") {
      window.setTimeout(() => window.location.replace("/login"), 900);
      return;
    }

    totalShown = 0;
    shownSessions.length = 0;
    seenSessions.clear();
    if (sessionsList) sessionsList.replaceChildren();
    await loadSessions();
  } catch (error) {
    if (apiErrorCode(error) === "REAUTH_REQUIRED") {
      if (confirmDialog?.open) confirmDialog.close();
      setReauthPanel(intent, false);
      setPageStatus("A fresh sign-in is required to finish this change.", "warning");
      reauthStartButton?.focus();
      return;
    }
    const friendly = userFacingError(error);
    if (apiErrorCode(error) === "SESSION_REQUIRED") {
      window.location.replace(buildLoginUrl("/account"));
      return;
    }
    setPageStatus(friendly.message, "danger", friendly.requestId);
  } finally {
    if (confirmButton) {
      confirmButton.disabled = false;
      confirmButton.removeAttribute("aria-busy");
    }
  }
}

async function startGithubReauth() {
  if (!reauthIntent || !reauthStartButton) return;
  reauthStartButton.disabled = true;
  reauthStartButton.setAttribute("aria-busy", "true");
  reauthStartButton.textContent = "Connecting to GitHub…";
  try {
    const callbackURL = buildReauthReturn(reauthIntent);
    const errorCallbackURL = `/error?returnTo=${encodeURIComponent(callbackURL)}`;
    const result = await authClient.signIn.social({
      provider: "github",
      callbackURL,
      errorCallbackURL,
      disableRedirect: true,
    });
    if (result.error || !result.data?.url) throw new Error("REAUTH_START_FAILED");
    const providerUrl = new URL(result.data.url, window.location.origin);
    if (providerUrl.protocol !== "https:" || providerUrl.hostname !== "github.com") throw new Error("REAUTH_START_FAILED");
    window.location.assign(providerUrl.href);
  } catch {
    setPageStatus("We couldn’t start GitHub verification. Try again in a moment.", "danger");
    reauthStartButton.disabled = false;
    reauthStartButton.removeAttribute("aria-busy");
    reauthStartButton.textContent = "Verify with GitHub";
  }
}

async function continueReauthenticatedAction() {
  if (!reauthIntent) return;
  reauthContinueButton?.setAttribute("aria-busy", "true");
  if (reauthContinueButton) reauthContinueButton.disabled = true;
  const action: SessionAction = reauthIntent.kind === "single"
    ? { kind: "single", sessionId: reauthIntent.sessionId, label: "Selected" }
    : reauthIntent;
  await performAction(action);
  if (reauthContinueButton) {
    reauthContinueButton.disabled = false;
    reauthContinueButton.removeAttribute("aria-busy");
  }
}

async function loadAccount() {
  try {
    const me = await apiRequest<MeResponse>("/v1/me");
    if (!me.user || me.user.status !== "active") {
      setPageStatus("This Lomi account is currently unavailable.", "danger");
      return;
    }
    setProfile(me);
    if (content) content.hidden = false;
    hidePageStatus();

    const intent = readReauthIntent(window.location.search);
    if (intent) {
      history.replaceState(null, "", intent.kind === "pair" ? "#devices" : "#sessions");
      showView(false);
      setReauthPanel(intent, true);
    }
    void loadSessions();
    void loadPair();
  } catch (error) {
    if (apiErrorCode(error) === "SESSION_REQUIRED") {
      const intent = readReauthIntent(window.location.search);
      const returnTo = intent ? buildReauthReturn(intent) : "/account";
      window.location.replace(buildLoginUrl(returnTo));
      return;
    }
    const friendly = userFacingError(error);
    setPageStatus(friendly.message, "danger", friendly.requestId);
  }
}

loadMoreButton?.addEventListener("click", () => void loadSessions(true));
refreshPairButton?.addEventListener("click", () => void loadPair());
disconnectPairButton?.addEventListener("click", () => openConfirm({ kind: "pair" }));
revokeAllButton?.addEventListener("click", () => openConfirm({ kind: "all" }));
confirmButton?.addEventListener("click", () => {
  if (pendingAction) void performAction(pendingAction);
});
cancelButton?.addEventListener("click", () => confirmDialog?.close());
confirmDialog?.addEventListener("close", () => { pendingAction = null; });
reauthStartButton?.addEventListener("click", () => void startGithubReauth());
reauthContinueButton?.addEventListener("click", () => void continueReauthenticatedAction());

signOutButton?.addEventListener("click", async () => {
  signOutButton.disabled = true;
  try {
    const result = await authClient.signOut();
    if (result.error) throw new Error("SIGN_OUT_FAILED");
    window.location.replace("/login");
  } catch {
    signOutButton.disabled = false;
    setPageStatus("We couldn’t sign you out. Try again in a moment.", "danger");
  }
});

window.addEventListener("hashchange", () => showView(true));
showView(false);
void loadAccount();
