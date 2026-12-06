import { describe, expect, test } from "bun:test";
import { formatDay, timeAgo } from "./time";

const now = Date.parse("2026-12-06T12:00:00Z");
const ago = (seconds: number) => new Date(now - seconds * 1000).toISOString();

describe("timeAgo", () => {
  test("covers each unit", () => {
    expect(timeAgo(ago(20), now)).toBe("just now");
    expect(timeAgo(ago(5 * 60), now)).toBe("5 minutes ago");
    expect(timeAgo(ago(3 * 3600), now)).toBe("3 hours ago");
    expect(timeAgo(ago(26 * 3600), now)).toBe("yesterday");
    expect(timeAgo(ago(3 * 86400), now)).toBe("3 days ago");
    expect(timeAgo(ago(15 * 86400), now)).toBe("2 weeks ago");
  });

  test("falls back to a date after four weeks", () => {
    expect(timeAgo(ago(40 * 86400), now)).toBe(`on ${formatDay(ago(40 * 86400))}`);
  });

  test("handles bad input", () => {
    expect(timeAgo("nope", now)).toBe("at an unknown time");
  });
});
