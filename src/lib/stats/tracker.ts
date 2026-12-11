import type { SupabaseClient } from "@supabase/supabase-js";
import { DateTime } from "luxon";
import { MIN_TASKS_FOR_STREAK } from "@/lib/constants";
import { computeStreaks, type DailyStatEntry } from "@/lib/stats/streaks";
import { normalizeTimezone } from "@/lib/timezone";

export type HeatmapLevel = "none" | "low" | "medium" | "high";

export interface HeatmapDay {
  date: string;
  label: string;
  completed: number;
  total: number;
  level: HeatmapLevel;
  isFuture: boolean;
}

export interface WeeklyBarPoint {
  weekStart: string;
  label: string;
  completed: number;
  total: number;
  percentage: number;
}

export interface SevenDayItem {
  date: string;
  dayShort: string;
  dayNum: string;
  completed: number;
  total: number;
  qualified: boolean;
  isToday: boolean;
}

export interface TrackerSummary {
  timezone: string;
  hasAnyData: boolean;
  currentStreak: number;
  longestStreak: number;
  thisWeekCompleted: number;
  thisWeekTotal: number;
  thisWeekRate: number;
  thisMonthCompleted: number;
  thisMonthTotal: number;
  thisMonthRate: number;
  last7Days: SevenDayItem[];
  heatmapWeeks: HeatmapDay[][];
  weeklyBars: WeeklyBarPoint[];
}

function safeRate(completed: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((completed / total) * 100);
}

function getHeatmapLevel(completed: number): HeatmapLevel {
  if (completed <= 0) return "none";
  if (completed === 1) return "low";
  if (completed <= 3) return "medium";
  return "high";
}

export async function getTrackerSummary(
  supabase: SupabaseClient,
  userId: string,
  timezone: string,
): Promise<TrackerSummary> {
  const safeTz = normalizeTimezone(timezone);

  const { data, error } = await supabase
    .from("daily_stats")
    .select("date, total_tasks, completed_tasks")
    .eq("user_id", userId)
    .order("date", { ascending: true });

  if (error) {
    throw new Error(`Failed to load daily_stats: ${error.message}`);
  }

  const rows = (data ?? []) as DailyStatEntry[];
  const byDate = new Map<string, DailyStatEntry>();
  for (const row of rows) {
    byDate.set(row.date, row);
  }

  const nowLocal = DateTime.now().setZone(safeTz);
  const todayDt = nowLocal.startOf("day");
  const todayIso = todayDt.toISODate() ?? "1970-01-01";

  const streaks = computeStreaks(rows, safeTz, todayIso);

  // This week (Monday..Sunday in user's timezone via Luxon ISO week)
  const thisWeekStart = todayDt.startOf("week");
  const thisWeekEnd = thisWeekStart.plus({ days: 7 });
  const thisWeekStartIso = thisWeekStart.toISODate() ?? "";
  const thisWeekEndIso = thisWeekEnd.toISODate() ?? "";

  // This month in user's timezone
  const thisMonthStartIso = todayDt.startOf("month").toISODate() ?? "";
  const nextMonthStartIso =
    todayDt.startOf("month").plus({ months: 1 }).toISODate() ?? "";

  let thisWeekCompleted = 0;
  let thisWeekTotal = 0;
  let thisMonthCompleted = 0;
  let thisMonthTotal = 0;
  let hasAnyData = false;

  for (const row of rows) {
    if (row.total_tasks > 0 || row.completed_tasks > 0) {
      hasAnyData = true;
    }
    if (row.date >= thisWeekStartIso && row.date < thisWeekEndIso) {
      thisWeekCompleted += row.completed_tasks;
      thisWeekTotal += row.total_tasks;
    }
    if (row.date >= thisMonthStartIso && row.date < nextMonthStartIso) {
      thisMonthCompleted += row.completed_tasks;
      thisMonthTotal += row.total_tasks;
    }
  }

  // Last 7 days strip (oldest -> today)
  const last7Days: SevenDayItem[] = [];
  for (let offset = 6; offset >= 0; offset -= 1) {
    const dt = todayDt.minus({ days: offset });
    const iso = dt.toISODate() ?? "";
    const entry = byDate.get(iso);
    const completed = entry?.completed_tasks ?? 0;
    const total = entry?.total_tasks ?? 0;
    last7Days.push({
      date: iso,
      dayShort: dt.toFormat("ccc"),
      dayNum: dt.toFormat("d"),
      completed,
      total,
      qualified: completed >= MIN_TASKS_FOR_STREAK,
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
      const completed = entry?.completed_tasks ?? 0;
      const total = entry?.total_tasks ?? 0;

      weekDays.push({
        date: iso,
        label: dayDt.toFormat("ccc, LLL d, yyyy"),
        completed,
        total,
        level: isFuture ? "none" : getHeatmapLevel(completed),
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

    let completed = 0;
    let total = 0;
    for (const row of rows) {
      if (row.date >= wStartIso && row.date < wEndIso) {
        completed += row.completed_tasks;
        total += row.total_tasks;
      }
    }

    weeklyBars.push({
      weekStart: wStartIso,
      label: wStart.toFormat("MMM d"),
      completed,
      total,
      percentage: safeRate(completed, total),
    });
  }

  return {
    timezone: safeTz,
    hasAnyData,
    currentStreak: streaks.currentStreak,
    longestStreak: streaks.longestStreak,
    thisWeekCompleted,
    thisWeekTotal,
    thisWeekRate: safeRate(thisWeekCompleted, thisWeekTotal),
    thisMonthCompleted,
    thisMonthTotal,
    thisMonthRate: safeRate(thisMonthCompleted, thisMonthTotal),
    last7Days,
    heatmapWeeks,
    weeklyBars,
  };
}
