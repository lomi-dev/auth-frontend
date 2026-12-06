const relative = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
/** "just now", "5 minutes ago", "yesterday"; older than four weeks falls back to a date. */
export function timeAgo(value: string, now = Date.now()): string {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return "at an unknown time";
  const minutes = Math.floor((now - time) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return relative.format(-minutes, "minute");
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return relative.format(-hours, "hour");
  const days = Math.floor(hours / 24);
  if (days < 7) return relative.format(-days, "day");
  if (days < 28) return relative.format(-Math.floor(days / 7), "week");
  return `on ${formatDay(value)}`;
}

/** A date without the time of day, e.g. "Dec 3, 2026". */
export function formatDay(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "an unknown date";
  return new Intl.DateTimeFormat("en", { dateStyle: "medium" }).format(date);
}
