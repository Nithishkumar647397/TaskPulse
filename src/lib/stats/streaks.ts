import { DateTime } from "luxon";
import {
  DAILY_COMPLETION_THRESHOLD,
  WEEKLY_COMPLETION_THRESHOLD,
} from "@/lib/constants";
import {
  getLocalDateFromUtcIso,
  getTodayLocalDate,
  normalizeTimezone,
} from "@/lib/timezone";
import type { DailyStat, Task, TaskSeries } from "@/types/database";

export type DailyStatEntry = Pick<
  DailyStat,
  "date" | "total_tasks" | "completed_tasks" | "completed_on_time_count"
>;

export type DayStreakStatus =
  | "qualifying"
  | "broken"
  | "neutral"
  | "in_progress";

export interface DailyStreakSummary {
  currentStreak: number;
  longestStreak: number;
}

export interface WeeklyStreakSummary {
  currentWeeklyStreak: number;
  longestWeeklyStreak: number;
}

export type SeriesOccurrenceStatus = "done" | "missed" | "upcoming";

export interface SeriesOccurrencePoint {
  id: string;
  scheduledAt: string;
  localDate: string;
  status: SeriesOccurrenceStatus;
}

export interface SeriesStreakSummary {
  seriesId: string;
  title: string;
  recurrence: "daily" | "weekly";
  currentStreak: number;
  bestStreak: number;
  last10Occurrences: SeriesOccurrencePoint[];
}

export type SeriesTaskInput = Pick<
  Task,
  | "id"
  | "series_id"
  | "title"
  | "scheduled_at"
  | "status"
  | "completed_on_time"
  | "created_at"
>;

export function classifyDayStatus(
  row: DailyStatEntry | undefined,
  dateIso: string,
  todayLocalDate: string,
): DayStreakStatus {
  if (!row || row.total_tasks <= 0) {
    return "neutral";
  }

  const ratio = row.completed_on_time_count / row.total_tasks;
  if (ratio >= DAILY_COMPLETION_THRESHOLD) {
    return "qualifying";
  }

  if (dateIso >= todayLocalDate) {
    return "in_progress";
  }

  return "broken";
}

function classifyWeekStatus(
  scheduled: number,
  onTime: number,
  weekStartIso: string,
  currentWeekStartIso: string,
): DayStreakStatus {
  if (scheduled <= 0) {
    return "neutral";
  }

  const ratio = onTime / scheduled;
  if (ratio >= WEEKLY_COMPLETION_THRESHOLD) {
    return "qualifying";
  }

  if (weekStartIso >= currentWeekStartIso) {
    return "in_progress";
  }

  return "broken";
}

/**
 * Daily streak based strictly on daily_stats local dates.
 * - Qualifying day: total_tasks > 0 and completed_on_time_count / total_tasks >= DAILY_COMPLETION_THRESHOLD
 * - Neutral day: total_tasks = 0 (neither adds nor breaks)
 * - In-progress today: below threshold today does not break the streak
 * - Broken day: past day with total_tasks > 0 below threshold
 */
export function computeDailyStreaks(
  dailyStats: DailyStatEntry[],
  timezone: string,
  todayOverrideLocalDate?: string,
): DailyStreakSummary {
  const safeTz = normalizeTimezone(timezone);
  const todayLocalDate = todayOverrideLocalDate ?? getTodayLocalDate(safeTz);

  if (dailyStats.length === 0) {
    return { currentStreak: 0, longestStreak: 0 };
  }

  const byDate = new Map<string, DailyStatEntry>();
  let earliestDate = "";
  for (const row of dailyStats) {
    if (!row.date) continue;
    byDate.set(row.date, row);
    if (!earliestDate || row.date < earliestDate) {
      earliestDate = row.date;
    }
  }

  if (!earliestDate) {
    return { currentStreak: 0, longestStreak: 0 };
  }

  const todayDt = DateTime.fromISO(todayLocalDate, { zone: safeTz }).startOf(
    "day",
  );
  const earliestDt = DateTime.fromISO(earliestDate, { zone: safeTz }).startOf(
    "day",
  );

  if (!todayDt.isValid || !earliestDt.isValid || earliestDt > todayDt) {
    return { currentStreak: 0, longestStreak: 0 };
  }

  // Current streak: start from today if qualifying, else from yesterday
  const todayStatus = classifyDayStatus(
    byDate.get(todayLocalDate),
    todayLocalDate,
    todayLocalDate,
  );
  let cursorDt =
    todayStatus === "qualifying" ? todayDt : todayDt.minus({ days: 1 });
  let currentStreak = 0;

  while (cursorDt >= earliestDt) {
    const iso = cursorDt.toISODate() ?? "";
    const status = classifyDayStatus(byDate.get(iso), iso, todayLocalDate);

    if (status === "qualifying") {
      currentStreak += 1;
    } else if (status === "broken") {
      break;
    }
    cursorDt = cursorDt.minus({ days: 1 });
  }

  // Longest streak across all history up to today
  let longestStreak = 0;
  let runningStreak = 0;
  let scanDt = earliestDt;

  while (scanDt <= todayDt) {
    const iso = scanDt.toISODate() ?? "";
    const status = classifyDayStatus(byDate.get(iso), iso, todayLocalDate);

    if (status === "qualifying") {
      runningStreak += 1;
      if (runningStreak > longestStreak) {
        longestStreak = runningStreak;
      }
    } else if (status === "broken") {
      runningStreak = 0;
    }
    scanDt = scanDt.plus({ days: 1 });
  }

  return { currentStreak, longestStreak };
}

/**
 * Weekly streak based on Monday 00:00 -> Sunday 23:59 local weeks from daily_stats.
 * - Qualifying week: scheduled > 0 and onTime / scheduled >= WEEKLY_COMPLETION_THRESHOLD (0.8)
 * - Neutral week: scheduled = 0
 * - Current week in progress does not break the streak
 */
export function computeWeeklyStreaks(
  dailyStats: DailyStatEntry[],
  timezone: string,
  todayOverrideLocalDate?: string,
): WeeklyStreakSummary {
  const safeTz = normalizeTimezone(timezone);
  const todayLocalDate = todayOverrideLocalDate ?? getTodayLocalDate(safeTz);

  if (dailyStats.length === 0) {
    return { currentWeeklyStreak: 0, longestWeeklyStreak: 0 };
  }

  const totalsByWeek = new Map<
    string,
    { scheduled: number; onTime: number }
  >();
  let earliestWeekStart = "";

  for (const row of dailyStats) {
    if (!row.date) continue;
    const dt = DateTime.fromISO(row.date, { zone: safeTz });
    if (!dt.isValid) continue;
    const weekStartIso = dt.startOf("week").toISODate() ?? "";
    if (!weekStartIso) continue;

    const current = totalsByWeek.get(weekStartIso) ?? {
      scheduled: 0,
      onTime: 0,
    };
    current.scheduled += row.total_tasks;
    current.onTime += row.completed_on_time_count;
    totalsByWeek.set(weekStartIso, current);

    if (!earliestWeekStart || weekStartIso < earliestWeekStart) {
      earliestWeekStart = weekStartIso;
    }
  }

  if (!earliestWeekStart) {
    return { currentWeeklyStreak: 0, longestWeeklyStreak: 0 };
  }

  const todayDt = DateTime.fromISO(todayLocalDate, { zone: safeTz }).startOf(
    "day",
  );
  const currentWeekDt = todayDt.startOf("week");
  const currentWeekStartIso = currentWeekDt.toISODate() ?? "";
  const earliestWeekDt = DateTime.fromISO(earliestWeekStart, {
    zone: safeTz,
  }).startOf("day");

  if (!earliestWeekDt.isValid || earliestWeekDt > currentWeekDt) {
    return { currentWeeklyStreak: 0, longestWeeklyStreak: 0 };
  }

  const currentWeekTotals = totalsByWeek.get(currentWeekStartIso);
  const currentWeekStatus = classifyWeekStatus(
    currentWeekTotals?.scheduled ?? 0,
    currentWeekTotals?.onTime ?? 0,
    currentWeekStartIso,
    currentWeekStartIso,
  );

  let cursorWeekDt =
    currentWeekStatus === "qualifying"
      ? currentWeekDt
      : currentWeekDt.minus({ weeks: 1 });
  let currentWeeklyStreak = 0;

  while (cursorWeekDt >= earliestWeekDt) {
    const iso = cursorWeekDt.toISODate() ?? "";
    const totals = totalsByWeek.get(iso);
    const status = classifyWeekStatus(
      totals?.scheduled ?? 0,
      totals?.onTime ?? 0,
      iso,
      currentWeekStartIso,
    );

    if (status === "qualifying") {
      currentWeeklyStreak += 1;
    } else if (status === "broken") {
      break;
    }
    cursorWeekDt = cursorWeekDt.minus({ weeks: 1 });
  }

  let longestWeeklyStreak = 0;
  let running = 0;
  let scanWeekDt = earliestWeekDt;

  while (scanWeekDt <= currentWeekDt) {
    const iso = scanWeekDt.toISODate() ?? "";
    const totals = totalsByWeek.get(iso);
    const status = classifyWeekStatus(
      totals?.scheduled ?? 0,
      totals?.onTime ?? 0,
      iso,
      currentWeekStartIso,
    );

    if (status === "qualifying") {
      running += 1;
      if (running > longestWeeklyStreak) {
        longestWeeklyStreak = running;
      }
    } else if (status === "broken") {
      running = 0;
    }
    scanWeekDt = scanWeekDt.plus({ weeks: 1 });
  }

  return { currentWeeklyStreak, longestWeeklyStreak };
}

/**
 * Per-task recurring series streaks.
 * - Ordered by scheduled_at ascending.
 * - Completed on time => 'done' (+1)
 * - Pending whose scheduled local day hasn't ended yet => 'upcoming' (does not break)
 * - Missed, late completion, or past-due uncompleted => 'missed' (breaks)
 */
export function computeSeriesStreaks(
  seriesList: Array<Pick<TaskSeries, "id" | "title_normalized" | "recurrence">>,
  tasks: SeriesTaskInput[],
  timezone: string,
  nowUtcOverrideIso?: string,
): SeriesStreakSummary[] {
  const safeTz = normalizeTimezone(timezone);
  const nowLocal = nowUtcOverrideIso
    ? DateTime.fromISO(nowUtcOverrideIso, { zone: "utc" }).setZone(safeTz)
    : DateTime.now().setZone(safeTz);

  const tasksBySeries = new Map<string, SeriesTaskInput[]>();
  for (const task of tasks) {
    if (!task.series_id) continue;
    const list = tasksBySeries.get(task.series_id) ?? [];
    list.push(task);
    tasksBySeries.set(task.series_id, list);
  }

  const summaries: SeriesStreakSummary[] = [];

  for (const series of seriesList) {
    const occurrences = [...(tasksBySeries.get(series.id) ?? [])].sort(
      (a, b) => {
        const cmp = a.scheduled_at.localeCompare(b.scheduled_at);
        return cmp !== 0 ? cmp : a.created_at.localeCompare(b.created_at);
      },
    );

    const classified: SeriesOccurrencePoint[] = occurrences.map((occ) => {
      const scheduledEndOfDay = DateTime.fromISO(occ.scheduled_at, {
        zone: "utc",
      })
        .setZone(safeTz)
        .endOf("day");
      const localDate = getLocalDateFromUtcIso(occ.scheduled_at, safeTz);

      let occStatus: SeriesOccurrenceStatus;
      if (occ.status === "done" && occ.completed_on_time) {
        occStatus = "done";
      } else if (occ.status === "pending" && nowLocal <= scheduledEndOfDay) {
        occStatus = "upcoming";
      } else {
        occStatus = "missed";
      }

      return {
        id: occ.id,
        scheduledAt: occ.scheduled_at,
        localDate,
        status: occStatus,
      };
    });

    let bestStreak = 0;
    let running = 0;
    for (const point of classified) {
      if (point.status === "done") {
        running += 1;
        if (running > bestStreak) {
          bestStreak = running;
        }
      } else if (point.status === "missed") {
        running = 0;
      }
    }

    let currentStreak = 0;
    for (let i = classified.length - 1; i >= 0; i -= 1) {
      const point = classified[i];
      if (!point) continue;
      if (point.status === "upcoming") {
        continue;
      }
      if (point.status === "done") {
        currentStreak += 1;
      } else {
        break;
      }
    }

    const latestTitle =
      occurrences[occurrences.length - 1]?.title ?? series.title_normalized;

    summaries.push({
      seriesId: series.id,
      title: latestTitle,
      recurrence: series.recurrence,
      currentStreak,
      bestStreak,
      last10Occurrences: classified.slice(-10),
    });
  }

  return summaries.sort(
    (a, b) =>
      b.currentStreak - a.currentStreak ||
      b.bestStreak - a.bestStreak ||
      a.title.localeCompare(b.title),
  );
}
