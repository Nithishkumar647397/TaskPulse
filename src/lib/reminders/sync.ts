import crypto from "node:crypto";
import { DateTime } from "luxon";
import { FOLLOW_UP_REMINDER_DELAY_HOURS } from "@/lib/constants";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { ReminderKind, TaskStatus } from "@/types/database";

const TOKEN_EXPIRY_HOURS = 48;

export function generateReminderToken(): string {
  return crypto.randomBytes(32).toString("base64url");
}

function computeTokenExpiryIso(sendAtIso: string): string {
  const dt = DateTime.fromISO(sendAtIso, { zone: "utc" });
  return dt.plus({ hours: TOKEN_EXPIRY_HOURS }).toISO() ?? sendAtIso;
}

function computeFollowUpSendAtIso(scheduledAtIso: string): string {
  const dt = DateTime.fromISO(scheduledAtIso, { zone: "utc" });
  return (
    dt.plus({ hours: FOLLOW_UP_REMINDER_DELAY_HOURS }).toISO() ??
    scheduledAtIso
  );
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
  followUpEnabled: boolean;
  skipAlreadySentSameTime?: boolean;
}

/**
 * Syncs unsent reminder rows for a task using the server-only admin client.
 * - Pending tasks get an initial reminder at scheduled_at (+48h token expiry),
 *   plus a follow-up reminder at +2h if enabled in the user's profile.
 * - Non-pending tasks (done/missed) have all unsent reminders deleted.
 */
export async function syncTaskReminders({
  taskId,
  userId,
  scheduledAtIso,
  status,
  followUpEnabled,
  skipAlreadySentSameTime = false,
}: SyncTaskRemindersParams): Promise<void> {
  const supabaseAdmin = createSupabaseAdminClient();

  await cancelUnsentReminders(taskId);

  if (status !== "pending") {
    return;
  }

  let alreadySentKinds = new Set<ReminderKind>();
  if (skipAlreadySentSameTime) {
    const { data: sentRows } = await supabaseAdmin
      .from("reminders")
      .select("kind, send_at")
      .eq("task_id", taskId)
      .eq("sent", true);

    const rows = (sentRows ?? []) as Array<{
      kind: ReminderKind;
      send_at: string;
    }>;
    const scheduledMs = DateTime.fromISO(scheduledAtIso, {
      zone: "utc",
    }).toMillis();
    const followUpMs = DateTime.fromISO(
      computeFollowUpSendAtIso(scheduledAtIso),
      { zone: "utc" },
    ).toMillis();

    alreadySentKinds = new Set(
      rows
        .filter((row) => {
          const rowMs = DateTime.fromISO(row.send_at, {
            zone: "utc",
          }).toMillis();
          return (
            (row.kind === "initial" && Math.abs(rowMs - scheduledMs) < 1000) ||
            (row.kind === "follow_up" && Math.abs(rowMs - followUpMs) < 1000)
          );
        })
        .map((row) => row.kind),
    );
  }

  const rowsToInsert: Array<{
    task_id: string;
    user_id: string;
    kind: ReminderKind;
    send_at: string;
    sent: boolean;
    token: string;
    token_expires_at: string;
  }> = [];

  if (!alreadySentKinds.has("initial")) {
    rowsToInsert.push({
      task_id: taskId,
      user_id: userId,
      kind: "initial",
      send_at: scheduledAtIso,
      sent: false,
      token: generateReminderToken(),
      token_expires_at: computeTokenExpiryIso(scheduledAtIso),
    });
  }

  if (followUpEnabled && !alreadySentKinds.has("follow_up")) {
    const followUpSendAt = computeFollowUpSendAtIso(scheduledAtIso);
    rowsToInsert.push({
      task_id: taskId,
      user_id: userId,
      kind: "follow_up",
      send_at: followUpSendAt,
      sent: false,
      token: generateReminderToken(),
      token_expires_at: computeTokenExpiryIso(followUpSendAt),
    });
  }

  if (rowsToInsert.length === 0) {
    return;
  }

  const { error: insertError } = await supabaseAdmin
    .from("reminders")
    .insert(rowsToInsert);

  if (insertError) {
    throw new Error(`Failed to schedule reminders: ${insertError.message}`);
  }
}

/**
 * Updates unsent follow-up reminders for a user's pending tasks when they toggle
 * follow_up_reminder_enabled in Profile.
 */
export async function syncUserFollowUpPreference(
  userId: string,
  followUpEnabled: boolean,
): Promise<void> {
  const supabaseAdmin = createSupabaseAdminClient();

  if (!followUpEnabled) {
    const { error } = await supabaseAdmin
      .from("reminders")
      .delete()
      .eq("user_id", userId)
      .eq("kind", "follow_up")
      .eq("sent", false);

    if (error) {
      throw new Error(
        `Failed to remove unsent follow-up reminders: ${error.message}`,
      );
    }
    return;
  }

  const { data: pendingTasks, error: tasksError } = await supabaseAdmin
    .from("tasks")
    .select("id, scheduled_at")
    .eq("user_id", userId)
    .eq("status", "pending");

  if (tasksError) {
    throw new Error(`Failed to read pending tasks: ${tasksError.message}`);
  }

  const tasks = (pendingTasks ?? []) as Array<{
    id: string;
    scheduled_at: string;
  }>;
  if (tasks.length === 0) return;

  const taskIds = tasks.map((t) => t.id);
  const { data: existingFollowUps, error: existingError } = await supabaseAdmin
    .from("reminders")
    .select("task_id")
    .in("task_id", taskIds)
    .eq("kind", "follow_up");

  if (existingError) {
    throw new Error(
      `Failed to read existing follow-ups: ${existingError.message}`,
    );
  }

  const hasFollowUp = new Set(
    ((existingFollowUps ?? []) as Array<{ task_id: string }>).map(
      (r) => r.task_id,
    ),
  );

  const missingFollowUps = tasks
    .filter((t) => !hasFollowUp.has(t.id))
    .map((t) => {
      const sendAt = computeFollowUpSendAtIso(t.scheduled_at);
      return {
        task_id: t.id,
        user_id: userId,
        kind: "follow_up" as const,
        send_at: sendAt,
        sent: false,
        token: generateReminderToken(),
        token_expires_at: computeTokenExpiryIso(sendAt),
      };
    });

  if (missingFollowUps.length > 0) {
    const { error: insertError } = await supabaseAdmin
      .from("reminders")
      .insert(missingFollowUps);

    if (insertError) {
      throw new Error(
        `Failed to add follow-up reminders: ${insertError.message}`,
      );
    }
  }
}
