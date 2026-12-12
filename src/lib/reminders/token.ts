import { DateTime } from "luxon";
import {
  DEFAULT_REMINDER_OFFSETS_MINUTES,
  DEFAULT_TIMEZONE,
} from "@/lib/constants";
import type { ReminderPreferences } from "@/lib/reminders/sync";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { normalizeTimezone } from "@/lib/timezone";
import type { Task } from "@/types/database";

const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

export type TokenLookupResult =
  | { state: "invalid" }
  | { state: "deleted" }
  | {
      state: "expired";
      taskTitle: string;
      formattedTime: string;
      ownerTelegramChatId: number | null;
    }
  | {
      state: "already_completed";
      taskTitle: string;
      formattedTime: string;
      ownerTelegramChatId: number | null;
    }
  | {
      state: "ready";
      reminderId: string;
      task: Task;
      timezone: string;
      ownerTelegramChatId: number | null;
      reminderPreferences: ReminderPreferences;
      formattedTime: string;
    };

interface ReminderLookupRow {
  id: string;
  task_id: string;
  user_id: string;
  token_expires_at: string;
}

interface ProfileTimezoneRow {
  timezone: string;
  reminder_offsets_minutes: number[] | null;
  remind_at_start: boolean | null;
  follow_up_reminder_enabled: boolean;
  telegram_chat_id: number | null;
}

export function isValidTokenFormat(token: string): boolean {
  return TOKEN_PATTERN.test(token);
}

/**
 * Read-only server-side token validation using the service role key.
 * Never mutates task or reminder state.
 */
export async function lookupCompletionToken(
  rawToken: string,
): Promise<TokenLookupResult> {
  const token = rawToken.trim();
  if (!isValidTokenFormat(token)) {
    return { state: "invalid" };
  }

  const supabaseAdmin = createSupabaseAdminClient();

  const { data: reminder, error: reminderError } = await supabaseAdmin
    .from("reminders")
    .select("id, task_id, user_id, token_expires_at")
    .eq("token", token)
    .maybeSingle<ReminderLookupRow>();

  if (reminderError) {
    throw new Error(`Token lookup failed: ${reminderError.message}`);
  }

  if (!reminder) {
    return { state: "invalid" };
  }

  const { data: task, error: taskError } = await supabaseAdmin
    .from("tasks")
    .select("*")
    .eq("id", reminder.task_id)
    .maybeSingle<Task>();

  if (taskError) {
    throw new Error(`Task lookup failed: ${taskError.message}`);
  }

  if (!task) {
    return { state: "deleted" };
  }

  const { data: profile } = await supabaseAdmin
    .from("profiles")
    .select(
      "timezone, reminder_offsets_minutes, remind_at_start, follow_up_reminder_enabled, telegram_chat_id",
    )
    .eq("id", reminder.user_id)
    .maybeSingle<ProfileTimezoneRow>();

  const ownerTelegramChatId = profile?.telegram_chat_id ?? null;
  const timezone = normalizeTimezone(profile?.timezone ?? DEFAULT_TIMEZONE);
  const formattedTime = DateTime.fromISO(task.scheduled_at, { zone: "utc" })
    .setZone(timezone)
    .toFormat("ccc, LLL d, yyyy 'at' h:mm a ZZZZ");

  if (task.status === "done") {
    return {
      state: "already_completed",
      taskTitle: task.title,
      formattedTime,
      ownerTelegramChatId,
    };
  }

  const expiresAt = DateTime.fromISO(reminder.token_expires_at, {
    zone: "utc",
  });
  if (!expiresAt.isValid || expiresAt <= DateTime.utc()) {
    return {
      state: "expired",
      taskTitle: task.title,
      formattedTime,
      ownerTelegramChatId,
    };
  }

  return {
    state: "ready",
    reminderId: reminder.id,
    task,
    timezone,
    ownerTelegramChatId,
    reminderPreferences: {
      offsetsMinutes: Array.isArray(profile?.reminder_offsets_minutes)
        ? profile.reminder_offsets_minutes
        : [...DEFAULT_REMINDER_OFFSETS_MINUTES],
      remindAtStart: Boolean(profile?.remind_at_start),
      followUpEnabled: Boolean(profile?.follow_up_reminder_enabled),
    },
    formattedTime,
  };
}
