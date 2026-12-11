import type { SupabaseClient } from "@supabase/supabase-js";
import { getLocalDayBoundsUtc } from "@/lib/timezone";
import type { TaskStatus } from "@/types/database";

interface TaskStatusRow {
  id: string;
  status: TaskStatus;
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
