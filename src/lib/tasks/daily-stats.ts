import type { SupabaseClient } from "@supabase/supabase-js";
import { getLocalDateFromUtcIso, getLocalDayBoundsUtc } from "@/lib/timezone";
import type { DailyStat, TaskStatus } from "@/types/database";

interface TaskStatusRow {
  id: string;
  status: TaskStatus;
}

interface TaskFullStatsRow {
  id: string;
  scheduled_at: string;
  status: TaskStatus;
}

export interface RecomputeStatsResult {
  datesEvaluated: number;
  rowsUpserted: number;
  changedRows: number;
}

/**
 * Single source of truth for updating daily_stats for a given user & local calendar date.
 * Queries tasks scheduled within [dayStart, dayEnd) in the user's timezone and upserts daily_stats.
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
    .select("id, status")
    .eq("user_id", userId)
    .gte("scheduled_at", startUtcIso)
    .lt("scheduled_at", endUtcIso);

  if (fetchError) {
    throw new Error(`Failed to fetch tasks for daily_stats: ${fetchError.message}`);
  }

  const rows = (data ?? []) as TaskStatusRow[];
  const totalTasks = rows.length;
  const completedTasks = rows.filter((row) => row.status === "done").length;

  const { error: upsertError } = await supabase.from("daily_stats").upsert(
    {
      user_id: userId,
      date: localDate,
      total_tasks: totalTasks,
      completed_tasks: completedTasks,
    },
    { onConflict: "user_id,date" },
  );

  if (upsertError) {
    throw new Error(`Failed to update daily_stats: ${upsertError.message}`);
  }
}

/**
 * Recomputes all daily_stats rows for a user directly from their tasks table
 * in the user's profile timezone (runs under the caller's Supabase client / RLS).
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
        .select("id, scheduled_at, status")
        .eq("user_id", userId),
      supabase
        .from("daily_stats")
        .select("user_id, date, total_tasks, completed_tasks")
        .eq("user_id", userId),
    ]);

  if (tasksError) {
    throw new Error(`Failed to read tasks: ${tasksError.message}`);
  }
  if (existingError) {
    throw new Error(`Failed to read daily_stats: ${existingError.message}`);
  }

  const countsByDate = new Map<string, { total: number; completed: number }>();
  for (const task of (tasksData ?? []) as TaskFullStatsRow[]) {
    const localDate = getLocalDateFromUtcIso(task.scheduled_at, timezone);
    const current = countsByDate.get(localDate) ?? { total: 0, completed: 0 };
    current.total += 1;
    if (task.status === "done") {
      current.completed += 1;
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
    const computed = countsByDate.get(date) ?? { total: 0, completed: 0 };
    const existing = existingByDate.get(date);

    if (
      !existing ||
      existing.total_tasks !== computed.total ||
      existing.completed_tasks !== computed.completed
    ) {
      changedRows += 1;
    }

    upsertRows.push({
      user_id: userId,
      date,
      total_tasks: computed.total,
      completed_tasks: computed.completed,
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
