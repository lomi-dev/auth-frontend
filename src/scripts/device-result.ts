const params = new URLSearchParams(window.location.search);
const statuses = params.getAll("status");
// Purpose changes descriptive copy only; this page does not authorize a request.
const host = params.getAll("purpose").length === 1 && params.get("purpose") === "host_enrollment";
const resultStatus = statuses.length === 1 ? statuses[0] : null;
const title = document.querySelector<HTMLHeadingElement>("#result-title");
const copy = document.querySelector<HTMLParagraphElement>("#result-copy");
const note = document.querySelector<HTMLElement>("#result-note");
const action = document.querySelector<HTMLAnchorElement>("#result-action");

if (title && copy && note && action) {
  note.textContent = "You can close this tab once you’re back in Lomi.";
  if (resultStatus === "approved") {
    title.textContent = "Device approved";
    copy.textContent = "Return to Lomi desktop to finish signing in. The app confirms when your session is saved.";
    action.href = "/account";
    action.textContent = "Go to your account";
  } else if (resultStatus === "denied") {
    title.textContent = "Request denied";
    copy.textContent = "Lomi desktop was not connected to your account. To sign in, start a new request in the app.";
    action.href = "/device";
    action.textContent = "Enter another code";
  } else if (resultStatus === "expired") {
    title.textContent = "This code has expired";
    copy.textContent = "The request expired or was already handled. Old codes can’t be reused, so start a new request in Lomi.";
    action.href = "/device";
    action.textContent = "Enter another code";
  } else {
    title.textContent = "Request status unavailable";
    copy.textContent = "Return to Lomi to check the current request status.";
    note.textContent = "This page doesn’t receive or store your Lomi session token.";
    action.href = "/login";
    action.textContent = "Go to your account";
  }

  if (host && resultStatus === "approved") {
    title.textContent = "Host authorized";
    copy.textContent = "Return to your host to finish setup. Projects are shared only when sharing is turned on there.";
  } else if (host && resultStatus === "denied") {
    copy.textContent = "The host was not authorized. To try again, start a new request on the host.";
  }
}

export {};
