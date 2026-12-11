import type { SupabaseClient } from "@supabase/supabase-js";
import { syncTaskReminders } from "@/lib/reminders/sync";
import { recalculateDailyStats } from "@/lib/tasks/daily-stats";
import {
  findOrCreateTaskSeries,
  normalizeSeriesTitle,
} from "@/lib/tasks/series";
import {
  getLocalDateFromUtcIso,
  localDateTimeToUtcIso,
} from "@/lib/timezone";
import type { ValidatedTaskInput } from "@/lib/validations/task";
import type { Task, TaskSource } from "@/types/database";

interface CreateTasksLifecycleOptions {
  supabase: SupabaseClient;
  userId: string;
  timezone: string;
  followUpEnabled: boolean;
  items: ValidatedTaskInput[];
  source: TaskSource;
  uploadId?: string | null;
}

/**
 * Single shared task creation path used by both manual creation (POST /api/tasks)
 * and upload confirmation (POST /api/uploads/confirm).
 * - Resolves/creates task_series for recurring tasks
 * - Inserts all tasks in one atomic DB statement (single transaction)
 * - Recalculates daily_stats for every affected local date
 * - Schedules initial + optional follow-up reminders
 */
export async function createTasksWithLifecycle({
  supabase,
  userId,
  timezone,
  followUpEnabled,
  items,
  source,
  uploadId = null,
}: CreateTasksLifecycleOptions): Promise<Task[]> {
  if (items.length === 0) {
    return [];
  }

  // Deduplicate series lookups for identical (titleNormalized, recurrence) within the batch
  const seriesCache = new Map<string, string | null>();
  const rowsToInsert: Array<{
    user_id: string;
    upload_id: string | null;
    series_id: string | null;
    title: string;
    notes: string | null;
    scheduled_at: string;
    recurrence: ValidatedTaskInput["recurrence"];
    status: "pending";
    completed_on_time: boolean;
    source: TaskSource;
  }> = [];

  for (const item of items) {
    const scheduledAtUtc = localDateTimeToUtcIso(
      item.date,
      item.time,
      timezone,
    );

    let seriesId: string | null = null;
    if (item.recurrence !== "none") {
      const cacheKey = `${item.recurrence}::${normalizeSeriesTitle(item.title)}`;
      if (seriesCache.has(cacheKey)) {
        seriesId = seriesCache.get(cacheKey) ?? null;
      } else {
        seriesId = await findOrCreateTaskSeries(
          supabase,
          userId,
          item.title,
          item.recurrence,
        );
        seriesCache.set(cacheKey, seriesId);
      }
    }

    rowsToInsert.push({
      user_id: userId,
      upload_id: uploadId,
      series_id: seriesId,
      title: item.title,
      notes: item.notes,
      scheduled_at: scheduledAtUtc,
      recurrence: item.recurrence,
      status: "pending",
      completed_on_time: false,
      source,
    });
  }

  const { data: createdRows, error: insertError } = await supabase
    .from("tasks")
    .insert(rowsToInsert)
    .select("*");

  if (insertError || !createdRows) {
    throw new Error(insertError?.message ?? "Failed to insert tasks.");
  }

  const createdTasks = createdRows as Task[];

  const affectedDates = new Set<string>();
  for (const task of createdTasks) {
    affectedDates.add(getLocalDateFromUtcIso(task.scheduled_at, timezone));
  }

  for (const localDate of affectedDates) {
    await recalculateDailyStats(supabase, userId, localDate, timezone);
  }

  for (const task of createdTasks) {
    await syncTaskReminders({
      taskId: task.id,
      userId,
      scheduledAtIso: task.scheduled_at,
      status: task.status,
      followUpEnabled,
    });
  }

  return createdTasks;
}
