import { DateTime } from "luxon";
import { describe, expect, it } from "vitest";
import { MIN_TASKS_FOR_STREAK } from "../constants";
import { getLocalDateFromUtcIso } from "../timezone";
import { computeStreaks, type DailyStatEntry } from "./streaks";

function stat(
  date: string,
  completed_tasks: number,
  total_tasks = completed_tasks,
): DailyStatEntry {
  return { date, total_tasks, completed_tasks };
}

describe("computeStreaks", () => {
  const TZ = "Asia/Kolkata";

  it("exports MIN_TASKS_FOR_STREAK = 1", () => {
    expect(MIN_TASKS_FOR_STREAK).toBe(1);
  });

  it("returns zeros for empty history", () => {
    expect(computeStreaks([], TZ, "2026-12-11")).toEqual({
      currentStreak: 0,
      longestStreak: 0,
      qualifyingDays: 0,
    });
  });

  it("counts a single qualifying day today", () => {
    const result = computeStreaks([stat("2026-12-11", 1)], TZ, "2026-12-11");
    expect(result).toEqual({
      currentStreak: 1,
      longestStreak: 1,
      qualifyingDays: 1,
    });
  });

  it("resets current streak after a gap while preserving longest streak", () => {
    const stats = [
      stat("2026-12-06", 2),
      stat("2026-12-07", 1),
      stat("2026-12-08", 3),
      // 2026-12-09 skipped (or 0 completed)
      stat("2026-12-09", 0, 2),
      stat("2026-12-10", 1),
      stat("2026-12-11", 1),
    ];

    expect(computeStreaks(stats, TZ, "2026-12-11")).toEqual({
      currentStreak: 2,
      longestStreak: 3,
      qualifyingDays: 5,
    });
  });

  it("preserves current streak when today is not done yet (ending yesterday)", () => {
    const stats = [
      stat("2026-12-08", 1),
      stat("2026-12-09", 2),
      stat("2026-12-10", 1),
      // Today has 0 completed tasks so far
      stat("2026-12-11", 0, 3),
    ];

    expect(computeStreaks(stats, TZ, "2026-12-11")).toEqual({
      currentStreak: 3,
      longestStreak: 3,
      qualifyingDays: 3,
    });
  });

  it("resets current streak to 0 when both today and yesterday have 0 completions", () => {
    const stats = [
      stat("2026-12-08", 2),
      stat("2026-12-09", 1),
      stat("2026-12-10", 0, 1),
    ];

    expect(computeStreaks(stats, TZ, "2026-12-11")).toEqual({
      currentStreak: 0,
      longestStreak: 2,
      qualifyingDays: 2,
    });
  });

  it("separates 11:50 PM and 12:10 AM local completions into two distinct days", () => {
    // 2026-12-10 23:50 Asia/Kolkata -> 2026-12-10T18:20:00Z
    const lateNightUtc = DateTime.fromISO("2026-12-10T23:50:00", {
      zone: TZ,
    })
      .toUTC()
      .toISO()!;
    // 2026-12-11 00:10 Asia/Kolkata -> 2026-12-10T18:40:00Z (same UTC date, next IST date!)
    const earlyMorningUtc = DateTime.fromISO("2026-12-11T00:10:00", {
      zone: TZ,
    })
      .toUTC()
      .toISO()!;

    const date1 = getLocalDateFromUtcIso(lateNightUtc, TZ);
    const date2 = getLocalDateFromUtcIso(earlyMorningUtc, TZ);

    expect(date1).toBe("2026-12-10");
    expect(date2).toBe("2026-12-11");

    const result = computeStreaks(
      [stat(date1, 1), stat(date2, 1)],
      TZ,
      "2026-12-11",
    );
    expect(result).toEqual({
      currentStreak: 2,
      longestStreak: 2,
      qualifyingDays: 2,
    });
  });

  it("handles month and year rollovers cleanly", () => {
    const stats = [
      stat("2025-12-30", 1),
      stat("2025-12-31", 2),
      stat("2026-01-01", 1),
      stat("2026-01-02", 1),
      // February -> March non-leap year rollover
      stat("2026-02-28", 1),
      stat("2026-03-01", 1),
    ];

    expect(computeStreaks(stats, TZ, "2026-03-01")).toEqual({
      currentStreak: 2,
      longestStreak: 4,
      qualifyingDays: 6,
    });
  });
});
