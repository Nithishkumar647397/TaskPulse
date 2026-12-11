import type { SupabaseClient } from "@supabase/supabase-js";
import { syncTaskReminders } from "@/lib/reminders/sync";
import { recalculateDailyStats } from "@/lib/tasks/daily-stats";
import {
  computeNextOccurrenceUtc,
  getLocalDateFromUtcIso,
} from "@/lib/timezone";
import type { Task } from "@/types/database";

/**
 * Generates the next pending occurrence for a daily/weekly task when marked done,
 * updates daily_stats, and schedules reminders for the new occurrence.
 * Guards against duplicates using parent_task_id check + unique DB index.
 */
export async function createNextRecurringTaskIfNeeded(
  supabase: SupabaseClient,
  completedTask: Task,
  timezone: string,
  followUpEnabled: boolean,
): Promise<Task | null> {
  if (completedTask.recurrence === "none") {
    return null;
  }

  const { data: existingChild, error: checkError } = await supabase
    .from("tasks")
    .select("id")
    .eq("parent_task_id", completedTask.id)
    .maybeSingle<{ id: string }>();

  if (checkError) {
    throw new Error(`Failed to check existing recurrence: ${checkError.message}`);
  }

  if (existingChild) {
    return null;
  }

  const nextScheduledAt = computeNextOccurrenceUtc(
    completedTask.scheduled_at,
    completedTask.recurrence,
    timezone,
  );

  const { data: inserted, error: insertError } = await supabase
    .from("tasks")
    .insert({
      user_id: completedTask.user_id,
      upload_id: completedTask.upload_id,
      parent_task_id: completedTask.id,
      title: completedTask.title,
      notes: completedTask.notes,
      scheduled_at: nextScheduledAt,
      recurrence: completedTask.recurrence,
      status: "pending",
      completed_at: null,
      source: completedTask.source,
    })
    .select("*")
    .single<Task>();

  if (insertError) {
    if (insertError.code === "23505") {
      return null;
    }
    throw new Error(
      `Failed to generate next recurring task: ${insertError.message}`,
    );
  }

  const nextLocalDate = getLocalDateFromUtcIso(inserted.scheduled_at, timezone);
  await recalculateDailyStats(
    supabase,
    completedTask.user_id,
    nextLocalDate,
    timezone,
  );

  await syncTaskReminders({
    taskId: inserted.id,
    userId: inserted.user_id,
    scheduledAtIso: inserted.scheduled_at,
    status: inserted.status,
    followUpEnabled,
  });

  return inserted;
}
