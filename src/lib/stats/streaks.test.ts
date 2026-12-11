import { DateTime } from "luxon";
import { describe, expect, it } from "vitest";
import {
  DAILY_COMPLETION_THRESHOLD,
  WEEKLY_COMPLETION_THRESHOLD,
} from "../constants";
import { getLocalDateFromUtcIso, isCompletedOnTime } from "../timezone";
import {
  computeDailyStreaks,
  computeSeriesStreaks,
  computeWeeklyStreaks,
  type DailyStatEntry,
  type SeriesTaskInput,
} from "./streaks";

function stat(
  date: string,
  total_tasks: number,
  completed_on_time_count: number,
  completed_tasks = completed_on_time_count,
): DailyStatEntry {
  return {
    date,
    total_tasks,
    completed_tasks,
    completed_on_time_count,
  };
}

describe("Streak Constants", () => {
  it("exports DAILY_COMPLETION_THRESHOLD = 1.0 and WEEKLY_COMPLETION_THRESHOLD = 0.8", () => {
    expect(DAILY_COMPLETION_THRESHOLD).toBe(1.0);
    expect(WEEKLY_COMPLETION_THRESHOLD).toBe(0.8);
  });
});

describe("computeDailyStreaks", () => {
  const TZ = "Asia/Kolkata";

  it("returns zeros for empty history", () => {
    expect(computeDailyStreaks([], TZ, "2026-12-11")).toEqual({
      currentStreak: 0,
      longestStreak: 0,
    });
  });

  it("10 tasks with 3 done then a skip yields broken streak (0)", () => {
    const stats = [stat("2026-12-10", 10, 3)];
    expect(computeDailyStreaks(stats, TZ, "2026-12-11")).toEqual({
      currentStreak: 0,
      longestStreak: 0,
    });
  });

  it("10/10 tasks done on time qualifies the day", () => {
    const stats = [stat("2026-12-11", 10, 10)];
    expect(computeDailyStreaks(stats, TZ, "2026-12-11")).toEqual({
      currentStreak: 1,
      longestStreak: 1,
    });
  });

  it("neutral rest day (0 scheduled tasks) between two qualifying days keeps streak intact", () => {
    const stats = [
      stat("2026-12-09", 4, 4),
      stat("2026-12-10", 0, 0),
      stat("2026-12-11", 2, 2),
    ];
    expect(computeDailyStreaks(stats, TZ, "2026-12-11")).toEqual({
      currentStreak: 2,
      longestStreak: 2,
    });
  });

  it("today in progress (3/4 done) does not break streak from yesterday", () => {
    const stats = [
      stat("2026-12-09", 2, 2),
      stat("2026-12-10", 4, 4),
      stat("2026-12-11", 4, 3),
    ];
    expect(computeDailyStreaks(stats, TZ, "2026-12-11")).toEqual({
      currentStreak: 2,
      longestStreak: 2,
    });
  });

  it("late completion today does NOT repair yesterday (completed_on_time stays false)", () => {
    // Yesterday had 4 tasks: 3 completed on time yesterday, 1 completed late today -> completed_tasks = 4, onTime = 3
    const yesterdayScheduled = DateTime.fromISO("2026-12-10T10:00:00", {
      zone: TZ,
    })
      .toUTC()
      .toISO()!;
    const completedTodayLate = DateTime.fromISO("2026-12-11T09:00:00", {
      zone: TZ,
    })
      .toUTC()
      .toISO()!;

    expect(isCompletedOnTime(yesterdayScheduled, completedTodayLate, TZ)).toBe(
      false,
    );

    const stats = [
      stat("2026-12-09", 2, 2),
      stat("2026-12-10", 4, 3, 4), // 4 total, 4 done, only 3 on time!
      stat("2026-12-11", 2, 2),
    ];
    expect(computeDailyStreaks(stats, TZ, "2026-12-11")).toEqual({
      currentStreak: 1,
      longestStreak: 1,
    });
  });

  it("handles timezone boundary (11:50 PM vs 12:10 AM local) as separate local days", () => {
    const lateNightUtc = DateTime.fromISO("2026-12-10T23:50:00", { zone: TZ })
      .toUTC()
      .toISO()!;
    const earlyMorningUtc = DateTime.fromISO("2026-12-11T00:10:00", {
      zone: TZ,
    })
      .toUTC()
      .toISO()!;

    const day1 = getLocalDateFromUtcIso(lateNightUtc, TZ);
    const day2 = getLocalDateFromUtcIso(earlyMorningUtc, TZ);

    expect(day1).toBe("2026-12-10");
    expect(day2).toBe("2026-12-11");
    expect(isCompletedOnTime(lateNightUtc, lateNightUtc, TZ)).toBe(true);
    expect(isCompletedOnTime(lateNightUtc, earlyMorningUtc, TZ)).toBe(false);

    const stats = [stat(day1, 1, 1), stat(day2, 1, 1)];
    expect(computeDailyStreaks(stats, TZ, "2026-12-11")).toEqual({
      currentStreak: 2,
      longestStreak: 2,
    });
  });

  it("handles month and year rollovers", () => {
    const stats = [
      stat("2025-12-30", 1, 1),
      stat("2025-12-31", 2, 2),
      stat("2026-01-01", 1, 1),
      stat("2026-01-02", 3, 3),
    ];
    expect(computeDailyStreaks(stats, TZ, "2026-01-02")).toEqual({
      currentStreak: 4,
      longestStreak: 4,
    });
  });
});

describe("computeWeeklyStreaks", () => {
  const TZ = "Asia/Kolkata";

  it("qualifies at exactly 80% (4/5) and rejects below 80% (7/9)", () => {
    // 2026-11-30 (Mon) week: 4/5 = 80% -> qualifies
    // 2026-12-07 (Mon) week (current): 4/5 = 80% -> qualifies
    const qualifyingStats = [
      stat("2026-11-30", 5, 4),
      stat("2026-12-07", 5, 4),
    ];
    expect(computeWeeklyStreaks(qualifyingStats, TZ, "2026-12-11")).toEqual({
      currentWeeklyStreak: 2,
      longestWeeklyStreak: 2,
    });

    // 2026-11-23 (Mon) week: 5/5 = 100% -> qualifies
    // 2026-11-30 (Mon) week: 7/9 = 77.8% (< 80%) -> broken
    // 2026-12-07 (Mon) week (current): 3/5 = 60% -> in progress (doesn't break)
    const belowThresholdStats = [
      stat("2026-11-23", 5, 5),
      stat("2026-11-30", 9, 7),
      stat("2026-12-07", 5, 3),
    ];
    expect(computeWeeklyStreaks(belowThresholdStats, TZ, "2026-12-11")).toEqual(
      {
        currentWeeklyStreak: 0,
        longestWeeklyStreak: 1,
      },
    );
  });

  it("treats weeks with 0 scheduled tasks as neutral and keeps current week in progress", () => {
    const stats = [
      stat("2026-11-23", 5, 5), // Week 1: 100%
      stat("2026-11-30", 0, 0), // Week 2: neutral
      stat("2026-12-07", 4, 2), // Current week: 50% in progress
    ];
    expect(computeWeeklyStreaks(stats, TZ, "2026-12-11")).toEqual({
      currentWeeklyStreak: 1,
      longestWeeklyStreak: 1,
    });
  });
});

describe("computeSeriesStreaks", () => {
  const TZ = "Asia/Kolkata";
  const series = [
    {
      id: "series-1",
      title_normalized: "morning workout",
      recurrence: "daily" as const,
    },
  ];

  function occ(
    id: string,
    localIso: string,
    status: SeriesTaskInput["status"],
    completed_on_time: boolean,
  ): SeriesTaskInput {
    const scheduled_at = DateTime.fromISO(localIso, { zone: TZ })
      .toUTC()
      .toISO()!;
    return {
      id,
      series_id: "series-1",
      title: "Morning Workout",
      scheduled_at,
      status,
      completed_on_time,
      created_at: scheduled_at,
    };
  }

  it("tracks consecutive on-time occurrences and resets on missed/late gap while ignoring upcoming", () => {
    const nowUtc = DateTime.fromISO("2026-12-11T12:00:00", { zone: TZ })
      .toUTC()
      .toISO()!;

    const tasks: SeriesTaskInput[] = [
      occ("1", "2026-12-06T08:00:00", "done", true),
      occ("2", "2026-12-07T08:00:00", "done", true),
      occ("3", "2026-12-08T08:00:00", "missed", false), // breaks streak (best = 2)
      occ("4", "2026-12-09T08:00:00", "done", true),
      occ("5", "2026-12-10T08:00:00", "done", true),
      occ("6", "2026-12-11T08:00:00", "done", true), // 3 in a row
      occ("7", "2026-12-12T08:00:00", "pending", false), // tomorrow upcoming: does NOT break
    ];

    const [summary] = computeSeriesStreaks(series, tasks, TZ, nowUtc);
    expect(summary).toBeDefined();
    expect(summary?.currentStreak).toBe(3);
    expect(summary?.bestStreak).toBe(3);
    expect(summary?.last10Occurrences.map((o) => o.status)).toEqual([
      "done",
      "done",
      "missed",
      "done",
      "done",
      "done",
      "upcoming",
    ]);
  });

  it("treats late completion on a recurring occurrence as breaking the series streak", () => {
    const nowUtc = DateTime.fromISO("2026-12-11T12:00:00", { zone: TZ })
      .toUTC()
      .toISO()!;

    const tasks: SeriesTaskInput[] = [
      occ("1", "2026-12-09T08:00:00", "done", true),
      occ("2", "2026-12-10T08:00:00", "done", false), // done late -> breaks
      occ("3", "2026-12-11T08:00:00", "pending", false), // today still in progress -> upcoming
    ];

    const [summary] = computeSeriesStreaks(series, tasks, TZ, nowUtc);
    expect(summary?.currentStreak).toBe(0);
    expect(summary?.bestStreak).toBe(1);
  });
});
