import type { SupabaseClient } from "@supabase/supabase-js";
import { DateTime } from "luxon";
import {
  classifyDayStatus,
  computeDailyStreaks,
  computeSeriesStreaks,
  computeWeeklyStreaks,
  type DailyStatEntry,
  type DayStreakStatus,
  type SeriesStreakSummary,
  type SeriesTaskInput,
} from "@/lib/stats/streaks";
import { normalizeTimezone } from "@/lib/timezone";
import type { TaskSeries } from "@/types/database";

export type HeatmapLevel = "none" | "low" | "medium" | "high";

export interface HeatmapDay {
  date: string;
  label: string;
  completedOnTime: number;
  total: number;
  level: HeatmapLevel;
  isFuture: boolean;
}

export interface WeeklyBarPoint {
  weekStart: string;
  label: string;
  completedOnTime: number;
  total: number;
  percentage: number;
}

export interface SevenDayItem {
  date: string;
  dayShort: string;
  dayNum: string;
  completedOnTime: number;
  total: number;
  status: DayStreakStatus;
  isToday: boolean;
}

export interface TrackerSummary {
  timezone: string;
  hasAnyData: boolean;
  currentDailyStreak: number;
  longestDailyStreak: number;
  currentWeeklyStreak: number;
  longestWeeklyStreak: number;
  last7Days: SevenDayItem[];
  taskStreaks: SeriesStreakSummary[];
  heatmapWeeks: HeatmapDay[][];
  weeklyBars: WeeklyBarPoint[];
}

function safeRate(completed: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((completed / total) * 100);
}

function getHeatmapLevel(completedOnTime: number): HeatmapLevel {
  if (completedOnTime <= 0) return "none";
  if (completedOnTime === 1) return "low";
  if (completedOnTime <= 3) return "medium";
  return "high";
}

export async function getTrackerSummary(
  supabase: SupabaseClient,
  userId: string,
  timezone: string,
): Promise<TrackerSummary> {
  const safeTz = normalizeTimezone(timezone);

  const [
    { data: statsData, error: statsError },
    { data: seriesData, error: seriesError },
    { data: seriesTasksData, error: seriesTasksError },
  ] = await Promise.all([
    supabase
      .from("daily_stats")
      .select("date, total_tasks, completed_tasks, completed_on_time_count")
      .eq("user_id", userId)
      .order("date", { ascending: true }),
    supabase
      .from("task_series")
      .select("id, title_normalized, recurrence")
      .eq("user_id", userId),
    supabase
      .from("tasks")
      .select(
        "id, series_id, title, scheduled_at, status, completed_on_time, created_at",
      )
      .eq("user_id", userId)
      .not("series_id", "is", null)
      .order("scheduled_at", { ascending: true }),
  ]);

  if (statsError) {
    throw new Error(`Failed to load daily_stats: ${statsError.message}`);
  }
  if (seriesError) {
    throw new Error(`Failed to load task_series: ${seriesError.message}`);
  }
  if (seriesTasksError) {
    throw new Error(
      `Failed to load recurring tasks: ${seriesTasksError.message}`,
    );
  }

  const rows = (statsData ?? []) as DailyStatEntry[];
  const byDate = new Map<string, DailyStatEntry>();
  let hasAnyData = false;

  for (const row of rows) {
    byDate.set(row.date, row);
    if (
      row.total_tasks > 0 ||
      row.completed_tasks > 0 ||
      row.completed_on_time_count > 0
    ) {
      hasAnyData = true;
    }
  }

  const nowLocal = DateTime.now().setZone(safeTz);
  const todayDt = nowLocal.startOf("day");
  const todayIso = todayDt.toISODate() ?? "1970-01-01";
  const thisWeekStart = todayDt.startOf("week");

  const dailyStreaks = computeDailyStreaks(rows, safeTz, todayIso);
  const weeklyStreaks = computeWeeklyStreaks(rows, safeTz, todayIso);
  const taskStreaks = computeSeriesStreaks(
    (seriesData ?? []) as Array<
      Pick<TaskSeries, "id" | "title_normalized" | "recurrence">
    >,
    (seriesTasksData ?? []) as SeriesTaskInput[],
    safeTz,
  );

  // Last 7 days strip (oldest -> today)
  const last7Days: SevenDayItem[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const dt = todayDt.minus({ days: offset });
    const iso = dt.toISODate() ?? "";
    const entry = byDate.get(iso);
    const completedOnTime = entry?.completed_on_time_count ?? 0;
    const total = entry?.total_tasks ?? 0;

    last7Days.push({
      date: iso,
      dayShort: dt.toFormat("ccc"),
      dayNum: dt.toFormat("d"),
      completedOnTime,
      total,
      status: classifyDayStatus(entry, iso, todayIso),
      isToday: iso === todayIso,
    });
  }

  // 12-week heatmap (12 columns, Mon..Sun rows)
  const heatmapStartWeek = thisWeekStart.minus({ weeks: 11 });
  const heatmapWeeks: HeatmapDay[][] = [];

  for (let w = 0; w < 12; w += 1) {
    const weekStart = heatmapStartWeek.plus({ weeks: w });
    const weekDays: HeatmapDay[] = [];
    for (let d = 0; d < 7; d += 1) {
      const dayDt = weekStart.plus({ days: d });
      const iso = dayDt.toISODate() ?? "";
      const isFuture = iso > todayIso;
      const entry = byDate.get(iso);
      const completedOnTime = entry?.completed_on_time_count ?? 0;
      const total = entry?.total_tasks ?? 0;

      weekDays.push({
        date: iso,
        label: dayDt.toFormat("ccc, LLL d, yyyy"),
        completedOnTime,
        total,
        level: isFuture ? "none" : getHeatmapLevel(completedOnTime),
        isFuture,
      });
    }
    heatmapWeeks.push(weekDays);
  }

  // Weekly completion % bar chart (last 8 weeks, oldest -> current week)
  const firstChartWeek = thisWeekStart.minus({ weeks: 7 });
  const weeklyBars: WeeklyBarPoint[] = [];

  for (let w = 0; w < 8; w += 1) {
    const wStart = firstChartWeek.plus({ weeks: w });
    const wEnd = wStart.plus({ days: 7 });
    const wStartIso = wStart.toISODate() ?? "";
    const wEndIso = wEnd.toISODate() ?? "";

    let completedOnTime = 0;
    let total = 0;
    for (const row of rows) {
      if (row.date >= wStartIso && row.date < wEndIso) {
        completedOnTime += row.completed_on_time_count;
        total += row.total_tasks;
      }
    }

    weeklyBars.push({
      weekStart: wStartIso,
      label: wStart.toFormat("MMM d"),
      completedOnTime,
      total,
      percentage: safeRate(completedOnTime, total),
    });
  }

  return {
    timezone: safeTz,
    hasAnyData,
    currentDailyStreak: dailyStreaks.currentStreak,
    longestDailyStreak: dailyStreaks.longestStreak,
    currentWeeklyStreak: weeklyStreaks.currentWeeklyStreak,
    longestWeeklyStreak: weeklyStreaks.longestWeeklyStreak,
    last7Days,
    taskStreaks,
    heatmapWeeks,
    weeklyBars,
  };
}
