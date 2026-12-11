import { DateTime } from "luxon";
import { MIN_TASKS_FOR_STREAK } from "@/lib/constants";
import { getTodayLocalDate, normalizeTimezone } from "@/lib/timezone";
import type { DailyStat } from "@/types/database";

export type DailyStatEntry = Pick<
  DailyStat,
  "date" | "total_tasks" | "completed_tasks"
>;

export interface StreakSummary {
  currentStreak: number;
  longestStreak: number;
  qualifyingDays: number;
}

/**
 * Single source of truth for streak calculations.
 * Operates strictly on daily_stats keyed by local YYYY-MM-DD dates in the user's timezone.
 *
 * - A day qualifies when completed_tasks >= MIN_TASKS_FOR_STREAK.
 * - Current streak counts consecutive qualifying days ending today, OR ending yesterday
 *   if today has no qualifying completions yet (so streaks don't reset to 0 all morning).
 * - Longest streak is the longest run of consecutive qualifying calendar days ever.
 */
export function computeStreaks(
  dailyStats: DailyStatEntry[],
  timezone: string,
  todayOverrideLocalDate?: string,
): StreakSummary {
  const safeTz = normalizeTimezone(timezone);
  const todayLocalDate = todayOverrideLocalDate ?? getTodayLocalDate(safeTz);

  const qualifyingDates = new Set<string>();
  for (const row of dailyStats) {
    if (row.completed_tasks >= MIN_TASKS_FOR_STREAK && row.date) {
      qualifyingDates.add(row.date);
    }
  }

  if (qualifyingDates.size === 0) {
    return {
      currentStreak: 0,
      longestStreak: 0,
      qualifyingDays: 0,
    };
  }

  // Current streak: start from today if qualifying, else from yesterday
  const todayDt = DateTime.fromISO(todayLocalDate, { zone: safeTz }).startOf(
    "day",
  );
  const yesterdayLocalDate = todayDt.minus({ days: 1 }).toISODate() ?? "";

  let cursorDt: DateTime | null = null;
  if (qualifyingDates.has(todayLocalDate)) {
    cursorDt = todayDt;
  } else if (qualifyingDates.has(yesterdayLocalDate)) {
    cursorDt = todayDt.minus({ days: 1 });
  }

  let currentStreak = 0;
  while (cursorDt) {
    const isoDate = cursorDt.toISODate();
    if (!isoDate || !qualifyingDates.has(isoDate)) {
      break;
    }
    currentStreak += 1;
    cursorDt = cursorDt.minus({ days: 1 });
  }

  // Longest streak across all sorted qualifying dates using Luxon calendar steps
  const sortedDates = Array.from(qualifyingDates).sort((a, b) =>
    a.localeCompare(b),
  );

  let longestStreak = 0;
  let runningStreak = 0;
  let prevDate: string | null = null;

  for (const dateStr of sortedDates) {
    if (prevDate === null) {
      runningStreak = 1;
    } else {
      const expectedNext: string | null = DateTime.fromISO(prevDate, {
        zone: safeTz,
      })
        .startOf("day")
        .plus({ days: 1 })
        .toISODate();

      if (expectedNext === dateStr) {
        runningStreak += 1;
      } else {
        runningStreak = 1;
      }
    }

    if (runningStreak > longestStreak) {
      longestStreak = runningStreak;
    }
    prevDate = dateStr;
  }

  return {
    currentStreak,
    longestStreak,
    qualifyingDays: qualifyingDates.size,
  };
}
