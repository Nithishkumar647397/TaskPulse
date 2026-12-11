import crypto from "node:crypto";
import { DateTime } from "luxon";
import {
  buildTaskRemindersPlan,
  type SentReminderSummary,
} from "@/lib/reminders/builder";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { TaskStatus } from "@/types/database";

export interface ReminderPreferences {
  offsetsMinutes: number[];
  remindAtStart: boolean;
  followUpEnabled: boolean;
}

export function generateReminderToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

export async function cancelUnsentReminders(taskId: string): Promise<void> {
  const supabaseAdmin = createSupabaseAdminClient();
  const { error } = await supabaseAdmin
    .from("reminders")
    .delete()
    .eq("task_id", taskId)
    .eq("sent", false);

  if (error) {
    throw new Error(`Failed to cancel unsent reminders: ${error.message}`);
  }
}

interface SyncTaskRemindersParams {
  taskId: string;
  userId: string;
  scheduledAtIso: string;
  status: TaskStatus;
  preferences: ReminderPreferences;
  skipAlreadySentSameTime?: boolean;
}

/**
 * Single server-side sync entrypoint used by manual creation, upload confirmation,
 * rescheduling, status toggles, and recurrence generation.
 * Uses buildTaskRemindersPlan() so reminder generation logic lives in one place.
 */
export async function syncTaskReminders({
  taskId,
  userId,
  scheduledAtIso,
  status,
  preferences,
  skipAlreadySentSameTime = false,
}: SyncTaskRemindersParams): Promise<void> {
  const supabaseAdmin = createSupabaseAdminClient();

  await cancelUnsentReminders(taskId);

  if (status !== "pending") {
    return;
  }

  const { data: sentRows, error: sentReadError } = await supabaseAdmin
    .from("reminders")
    .select("kind, offset_minutes, send_at")
    .eq("task_id", taskId)
    .eq("sent", true);

  if (sentReadError) {
    throw new Error(
      `Failed to read sent reminders: ${sentReadError.message}`,
    );
  }

  const allSentRows = (sentRows ?? []) as Array<
    SentReminderSummary & { send_at: string }
  >;

  const existingSentForPlan: SentReminderSummary[] = skipAlreadySentSameTime
    ? allSentRows.map((r) => ({
        kind: r.kind,
        offset_minutes: r.offset_minutes,
      }))
    : // When rescheduled, keep count of sent rows toward the max-4 cap without blocking new times
      allSentRows.map(() => ({
        kind: "lead" as const,
        offset_minutes: -1,
      }));

  const planned = buildTaskRemindersPlan({
    scheduledAtIso,
    offsetsMinutes: preferences.offsetsMinutes,
    remindAtStart: preferences.remindAtStart,
    followUpEnabled: preferences.followUpEnabled,
    status,
    existingSentReminders: existingSentForPlan,
  });

  if (planned.length === 0) {
    return;
  }

  const rowsToInsert = planned.map((item) => ({
    task_id: taskId,
    user_id: userId,
    kind: item.kind,
    offset_minutes: item.offsetMinutes,
    send_at: item.sendAtIso,
    sent: false,
    token: generateReminderToken(),
    token_expires_at: item.tokenExpiresAtIso,
  }));

  const { error: insertError } = await supabaseAdmin
    .from("reminders")
    .insert(rowsToInsert);

  if (insertError) {
    throw new Error(`Failed to schedule reminders: ${insertError.message}`);
  }
}

/**
 * Regenerates unsent reminders for all future pending tasks when a user updates
 * their reminder lead times, start-time toggle, or follow-up toggle in Profile.
 */
export async function syncUserPendingTaskReminders(
  userId: string,
  preferences: ReminderPreferences,
): Promise<void> {
  const supabaseAdmin = createSupabaseAdminClient();
  const nowIso = DateTime.utc().toISO() ?? new Date().toISOString();

  const { data: pendingTasks, error: tasksError } = await supabaseAdmin
    .from("tasks")
    .select("id, scheduled_at, status")
    .eq("user_id", userId)
    .eq("status", "pending")
    .gt("scheduled_at", nowIso);

  if (tasksError) {
    throw new Error(`Failed to read pending tasks: ${tasksError.message}`);
  }

  for (const task of (pendingTasks ?? []) as Array<{
    id: string;
    scheduled_at: string;
    status: TaskStatus;
  }>) {
    await syncTaskReminders({
      taskId: task.id,
      userId,
      scheduledAtIso: task.scheduled_at,
      status: task.status,
      preferences,
      skipAlreadySentSameTime: true,
    });
  }
}
