import type { SupabaseClient } from "@supabase/supabase-js";
import {
  getLocalDateFromUtcIso,
  getLocalDayBoundsUtc,
  isCompletedOnTime,
} from "@/lib/timezone";
import type { DailyStat, TaskStatus } from "@/types/database";

interface TaskStatusRow {
  id: string;
  status: TaskStatus;
  completed_on_time: boolean;
}

interface TaskFullStatsRow {
  id: string;
  scheduled_at: string;
  status: TaskStatus;
  completed_at: string | null;
  completed_on_time: boolean;
}

export interface RecomputeStatsResult {
  datesEvaluated: number;
  rowsUpserted: number;
  changedRows: number;
}

/**
 * Single source of truth for updating daily_stats for a given user & local calendar date.
 * Tracks total_tasks, completed_tasks, and completed_on_time_count.
 */
export async function recalculateDailyStats(
  supabase: SupabaseClient,
  userId: string,
  localDate: string,
  timezone: string,
): Promise<void> {
  const { startUtcIso, endUtcIso } = getLocalDayBoundsUtc(localDate, timezone);

  const { data, error: fetchError } = await supabase
    .from("tasks")
    .select("id, status, completed_on_time")
    .eq("user_id", userId)
    .gte("scheduled_at", startUtcIso)
    .lt("scheduled_at", endUtcIso);

  if (fetchError) {
    throw new Error(`Failed to fetch tasks for daily_stats: ${fetchError.message}`);
  }

  const rows = (data ?? []) as TaskStatusRow[];
  const totalTasks = rows.length;
  const completedTasks = rows.filter((row) => row.status === "done").length;
  const completedOnTimeCount = rows.filter(
    (row) => row.status === "done" && row.completed_on_time,
  ).length;

  const { error: upsertError } = await supabase.from("daily_stats").upsert(
    {
      user_id: userId,
      date: localDate,
      total_tasks: totalTasks,
      completed_tasks: completedTasks,
      completed_on_time_count: completedOnTimeCount,
    },
    { onConflict: "user_id,date" },
  );

  if (upsertError) {
    throw new Error(`Failed to update daily_stats: ${upsertError.message}`);
  }
}

/**
 * Recomputes all daily_stats rows (including completed_on_time_count) for a user
 * directly from their tasks table in the user's profile timezone (runs under RLS).
 */
export async function recomputeAllDailyStatsForUser(
  supabase: SupabaseClient,
  userId: string,
  timezone: string,
): Promise<RecomputeStatsResult> {
  const [{ data: tasksData, error: tasksError }, { data: existingData, error: existingError }] =
    await Promise.all([
      supabase
        .from("tasks")
        .select("id, scheduled_at, status, completed_at, completed_on_time")
        .eq("user_id", userId),
      supabase
        .from("daily_stats")
        .select(
          "user_id, date, total_tasks, completed_tasks, completed_on_time_count",
        )
        .eq("user_id", userId),
    ]);

  if (tasksError) {
    throw new Error(`Failed to read tasks: ${tasksError.message}`);
  }
  if (existingError) {
    throw new Error(`Failed to read daily_stats: ${existingError.message}`);
  }

  const countsByDate = new Map<
    string,
    { total: number; completed: number; onTime: number }
  >();

  for (const task of (tasksData ?? []) as TaskFullStatsRow[]) {
    const localDate = getLocalDateFromUtcIso(task.scheduled_at, timezone);
    const current = countsByDate.get(localDate) ?? {
      total: 0,
      completed: 0,
      onTime: 0,
    };
    current.total += 1;
    if (task.status === "done") {
      current.completed += 1;
      const onTime = task.completed_at
        ? isCompletedOnTime(task.scheduled_at, task.completed_at, timezone)
        : task.completed_on_time;
      if (onTime) {
        current.onTime += 1;
      }
    }
    countsByDate.set(localDate, current);
  }

  const existingByDate = new Map(
    ((existingData ?? []) as DailyStat[]).map((row) => [row.date, row]),
  );

  const allDates = new Set<string>([
    ...countsByDate.keys(),
    ...existingByDate.keys(),
  ]);

  if (allDates.size === 0) {
    return { datesEvaluated: 0, rowsUpserted: 0, changedRows: 0 };
  }

  const upsertRows: DailyStat[] = [];
  let changedRows = 0;

  for (const date of allDates) {
    const computed = countsByDate.get(date) ?? {
      total: 0,
      completed: 0,
      onTime: 0,
    };
    const existing = existingByDate.get(date);

    if (
      !existing ||
      existing.total_tasks !== computed.total ||
      existing.completed_tasks !== computed.completed ||
      existing.completed_on_time_count !== computed.onTime
    ) {
      changedRows += 1;
    }

    upsertRows.push({
      user_id: userId,
      date,
      total_tasks: computed.total,
      completed_tasks: computed.completed,
      completed_on_time_count: computed.onTime,
    });
  }

  const { error: upsertError } = await supabase
    .from("daily_stats")
    .upsert(upsertRows, { onConflict: "user_id,date" });

  if (upsertError) {
    throw new Error(`Failed to upsert recomputed stats: ${upsertError.message}`);
  }

  return {
    datesEvaluated: allDates.size,
    rowsUpserted: upsertRows.length,
    changedRows,
  };
}
