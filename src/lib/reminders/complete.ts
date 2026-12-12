import { DateTime } from "luxon";
import { cancelUnsentReminders } from "@/lib/reminders/sync";
import {
  lookupCompletionToken,
  type TokenLookupResult,
} from "@/lib/reminders/token";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { recalculateDailyStats } from "@/lib/tasks/daily-stats";
import { createNextRecurringTaskIfNeeded } from "@/lib/tasks/recurrence";
import { getLocalDateFromUtcIso, isCompletedOnTime } from "@/lib/timezone";
import type { Task } from "@/types/database";

export type CompleteByTokenResult =
  | { status: "invalid" }
  | { status: "deleted" }
  | { status: "wrong_chat" }
  | { status: "expired"; taskTitle: string; formattedTime: string }
  | { status: "already_completed"; taskTitle: string; formattedTime: string }
  | { status: "completed"; taskTitle: string; formattedTime: string };

export interface CompleteTokenDeps {
  lookupToken: (rawToken: string) => Promise<TokenLookupResult>;
  markTaskDone: (
    lookup: Extract<TokenLookupResult, { state: "ready" }>,
  ) => Promise<CompleteByTokenResult>;
}

async function defaultMarkTaskDone(
  lookup: Extract<TokenLookupResult, { state: "ready" }>,
): Promise<CompleteByTokenResult> {
  const supabaseAdmin = createSupabaseAdminClient();
  const completedAt = DateTime.utc().toISO();
  const completedOnTime = isCompletedOnTime(
    lookup.task.scheduled_at,
    completedAt,
    lookup.timezone,
  );

  const { data: updatedTask, error: updateError } = await supabaseAdmin
    .from("tasks")
    .update({
      status: "done",
      completed_at: completedAt,
      completed_on_time: completedOnTime,
    })
    .eq("id", lookup.task.id)
    .neq("status", "done")
    .select("*")
    .maybeSingle<Task>();

  if (updateError) {
    throw new Error("Could not complete this task.");
  }

  if (!updatedTask) {
    return {
      status: "already_completed",
      taskTitle: lookup.task.title,
      formattedTime: lookup.formattedTime,
    };
  }

  await cancelUnsentReminders(updatedTask.id);

  const localDate = getLocalDateFromUtcIso(
    updatedTask.scheduled_at,
    lookup.timezone,
  );
  await recalculateDailyStats(
    supabaseAdmin,
    updatedTask.user_id,
    localDate,
    lookup.timezone,
  );

  await createNextRecurringTaskIfNeeded(
    supabaseAdmin,
    updatedTask,
    lookup.timezone,
    lookup.reminderPreferences,
  );

  return {
    status: "completed",
    taskTitle: updatedTask.title,
    formattedTime: lookup.formattedTime,
  };
}

/**
 * Shared completion function used by both the public /complete/[token] web route
 * and the Telegram inline "Done" callback handler.
 */
export async function completeTaskByToken(
  token: string,
  options?: { requiredTelegramChatId?: number },
  deps: CompleteTokenDeps = {
    lookupToken: lookupCompletionToken,
    markTaskDone: defaultMarkTaskDone,
  },
): Promise<CompleteByTokenResult> {
  const lookup = await deps.lookupToken(token);

  if (lookup.state === "invalid") {
    return { status: "invalid" };
  }

  if (lookup.state === "deleted") {
    return { status: "deleted" };
  }

  if (options?.requiredTelegramChatId !== undefined) {
    if (
      lookup.ownerTelegramChatId === null ||
      Number(options.requiredTelegramChatId) !==
        Number(lookup.ownerTelegramChatId)
    ) {
      return { status: "wrong_chat" };
    }
  }

  if (lookup.state === "expired") {
    return {
      status: "expired",
      taskTitle: lookup.taskTitle,
      formattedTime: lookup.formattedTime,
    };
  }

  if (lookup.state === "already_completed") {
    return {
      status: "already_completed",
      taskTitle: lookup.taskTitle,
      formattedTime: lookup.formattedTime,
    };
  }

  return deps.markTaskDone(lookup);
}
