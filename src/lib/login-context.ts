/** Headline copy for the flow the user returns to after GitHub. */
export function loginContext(returnTo: string): { title: string; description: string } | null {
  const path = returnTo.split("?")[0];
  if (path === "/desktop") {
    return { title: "Sign in to Lomi Desktop", description: "Sign in with GitHub, then approve your desktop app on the next screen." };
  }
  if (path === "/remote") {
    return { title: "Sign in to Remote", description: "Use your Lomi account to open your shared workspaces." };
  }
  if (path === "/device") {
    return { title: "Sign in to connect a device", description: "Sign in, then check the code and approve the device." };
  }
  if (returnTo.startsWith("/account?reauth=")) {
    return { title: "Confirm it’s you", description: "Sign in again before you change your sessions or connected devices." };
  }
  return null;
}
