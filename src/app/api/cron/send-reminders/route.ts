import { DateTime } from "luxon";
import { NextResponse } from "next/server";
import { verifyCronRequest } from "@/lib/cron-auth";
import {
  REMINDER_CHANNEL_SENDERS,
  resolveChannelsToSend,
  TelegramRateLimiter,
  type ReminderSendPayload,
} from "@/lib/reminders/channels";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Reminder, ReminderChannel } from "@/types/database";

export const runtime = "nodejs";
export const maxDuration = 30;

const BATCH_LIMIT = 20;
const TIME_BUDGET_MS = 8000;

interface TaskSummaryRow {
  id: string;
  title: string;
  scheduled_at: string;
  status: string;
}

interface ProfileSummaryRow {
  id: string;
  email: string;
  timezone: string;
  reminder_email_enabled: boolean;
  telegram_chat_id: number | null;
  telegram_enabled: boolean;
  reminder_channel: ReminderChannel;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function revertReminderClaim(
  supabaseAdmin: ReturnType<typeof createSupabaseAdminClient>,
  reminderId: string,
  retryAfterSeconds?: number,
): Promise<void> {
  const updatePayload: {
    sent: boolean;
    sent_at: null;
    send_at?: string;
  } = {
    sent: false,
    sent_at: null,
  };

  if (retryAfterSeconds !== undefined && retryAfterSeconds > 0) {
    const retryAtIso = DateTime.utc()
      .plus({ seconds: retryAfterSeconds })
      .toISO();
    if (retryAtIso) {
      updatePayload.send_at = retryAtIso;
    }
  }

  await supabaseAdmin
    .from("reminders")
    .update(updatePayload)
    .eq("id", reminderId);
}

export async function GET(request: Request) {
  return POST(request);
}

export async function POST(request: Request) {
  const authError = verifyCronRequest(request);
  if (authError) {
    return authError;
  }

  const deadlineMs = Date.now() + TIME_BUDGET_MS;

  try {
    const supabaseAdmin = createSupabaseAdminClient();

    // Atomically claims up to BATCH_LIMIT due reminders (UPDATE ... SET sent = true ... RETURNING *)
    // via claim_due_reminders so overlapping cron runs cannot send duplicates.
    const { data: claimedData, error: claimError } = await supabaseAdmin.rpc(
      "claim_due_reminders",
      { batch_limit: BATCH_LIMIT },
    );

    if (claimError) {
      return NextResponse.json(
        { error: `Failed to claim reminders: ${claimError.message}` },
        { status: 500 },
      );
    }

    const claimed = (claimedData ?? []) as Reminder[];
    if (claimed.length === 0) {
      return NextResponse.json({
        claimed: 0,
        sent: 0,
        failed: 0,
      });
    }

    const taskIds = Array.from(new Set(claimed.map((r) => r.task_id)));
    const userIds = Array.from(new Set(claimed.map((r) => r.user_id)));

    const [{ data: tasksData }, { data: profilesData }] = await Promise.all([
      supabaseAdmin
        .from("tasks")
        .select("id, title, scheduled_at, status")
        .in("id", taskIds),
      supabaseAdmin
        .from("profiles")
        .select(
          "id, email, timezone, reminder_email_enabled, telegram_chat_id, telegram_enabled, reminder_channel",
        )
        .in("id", userIds),
    ]);

    const taskMap = new Map(
      ((tasksData ?? []) as TaskSummaryRow[]).map((t) => [t.id, t]),
    );
    const profileMap = new Map(
      ((profilesData ?? []) as ProfileSummaryRow[]).map((p) => [p.id, p]),
    );

    const telegramLimiter = new TelegramRateLimiter();
    let telegramBlockedUntilMs = 0;
    let sentCount = 0;
    let failedCount = 0;
    const errorSummaries: string[] = [];

    for (let index = 0; index < claimed.length; index += 1) {
      const reminder = claimed[index]!;
      const task = taskMap.get(reminder.task_id);
      const profile = profileMap.get(reminder.user_id);

      if (!task || !profile) {
        failedCount += 1;
        await revertReminderClaim(supabaseAdmin, reminder.id);
        errorSummaries.push(`Missing task/profile for reminder ${reminder.id}`);
        continue;
      }

      const channels = resolveChannelsToSend({
        reminderChannel: profile.reminder_channel ?? "telegram",
        telegramEnabled: Boolean(profile.telegram_enabled),
        telegramChatId: profile.telegram_chat_id ?? null,
        reminderEmailEnabled: Boolean(profile.reminder_email_enabled),
      });

      if (channels.length === 0) {
        failedCount += 1;
        await revertReminderClaim(supabaseAdmin, reminder.id);
        errorSummaries.push(
          `No enabled channel configured for reminder ${reminder.id}`,
        );
        continue;
      }

      const payload: ReminderSendPayload = {
        reminderId: reminder.id,
        taskId: reminder.task_id,
        userId: reminder.user_id,
        taskTitle: task.title,
        scheduledAtIso: task.scheduled_at,
        timezone: profile.timezone,
        token: reminder.token,
        kind: reminder.kind,
        offsetMinutes: reminder.offset_minutes ?? null,
        email: profile.email,
        telegramChatId: profile.telegram_chat_id ?? null,
      };

      let anyChannelSucceeded = false;
      let rateLimitRetryAfter: number | undefined;
      let deferredDueToTimeBudget = false;
      const channelErrors: string[] = [];

      for (const channel of channels) {
        if (channel === "telegram" && profile.telegram_chat_id !== null) {
          const nowMs = Date.now();
          if (telegramBlockedUntilMs > nowMs) {
            rateLimitRetryAfter = Math.max(
              1,
              Math.ceil((telegramBlockedUntilMs - nowMs) / 1000),
            );
            channelErrors.push("Telegram rate limit active");
            continue;
          }

          const waitMs = telegramLimiter.computeWaitMs(
            profile.telegram_chat_id,
            nowMs,
          );
          if (waitMs > 0) {
            if (nowMs + waitMs >= deadlineMs) {
              deferredDueToTimeBudget = true;
              break;
            }
            await sleep(waitMs);
          } else if (nowMs >= deadlineMs) {
            deferredDueToTimeBudget = true;
            break;
          }

          telegramLimiter.recordSend(profile.telegram_chat_id);
        }

        const result = await REMINDER_CHANNEL_SENDERS[channel](payload);

        if (result.ok) {
          anyChannelSucceeded = true;
          continue;
        }

        if (channel === "telegram" && result.reason === "blocked") {
          profile.telegram_enabled = false;
          await supabaseAdmin
            .from("profiles")
            .update({ telegram_enabled: false })
            .eq("id", profile.id);
          console.warn(
            `[cron/send-reminders] Telegram 403 blocked for reminder=${reminder.id} user=${profile.id}; disabled telegram_enabled.`,
          );
          channelErrors.push("Telegram blocked by user (403)");
          continue;
        }

        if (channel === "telegram" && result.reason === "rate_limited") {
          const retryAfter = result.retryAfterSeconds ?? 1;
          rateLimitRetryAfter = retryAfter;
          telegramBlockedUntilMs = Date.now() + retryAfter * 1000;
          console.warn(
            `[cron/send-reminders] Telegram 429 rate limited for reminder=${reminder.id}; retry_after=${retryAfter}s.`,
          );
          channelErrors.push(`Telegram rate limited (retry_after=${retryAfter}s)`);
          continue;
        }

        console.error(
          `[cron/send-reminders] Failed channel=${channel} reminder=${reminder.id} task=${reminder.task_id}: ${result.message}`,
        );
        channelErrors.push(`${channel}: ${result.message}`);
      }

      if (deferredDueToTimeBudget && !anyChannelSucceeded) {
        // Revert this and any remaining unattempted reminders so the next run picks them up cleanly.
        for (let j = index; j < claimed.length; j += 1) {
          await revertReminderClaim(supabaseAdmin, claimed[j]!.id);
        }
        break;
      }

      if (anyChannelSucceeded) {
        sentCount += 1;
      } else {
        failedCount += 1;
        await revertReminderClaim(
          supabaseAdmin,
          reminder.id,
          rateLimitRetryAfter,
        );
        errorSummaries.push(
          `Reminder ${reminder.id}: ${channelErrors.join("; ")}`,
        );
      }
    }

    return NextResponse.json({
      claimed: claimed.length,
      sent: sentCount,
      failed: failedCount,
      ...(errorSummaries.length > 0 ? { errors: errorSummaries } : {}),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected cron error.";
    console.error(`[cron/send-reminders] Unexpected failure: ${message}`);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
