import { getResendConfig, sendReminderEmail } from "@/lib/email/resend";
import { sendTelegramMessage } from "@/lib/telegram/client";
import { getTelegramChannelConfig } from "@/lib/telegram/config";
import { buildTelegramReminderMessage } from "@/lib/telegram/format";
import type { ReminderChannel, ReminderKind } from "@/types/database";

export type DeliveryChannel = "telegram" | "email";

export interface ChannelResolutionInput {
  reminderChannel: ReminderChannel;
  telegramEnabled: boolean;
  telegramChatId: number | null;
  reminderEmailEnabled: boolean;
}

export function resolveChannelsToSend({
  reminderChannel,
  telegramEnabled,
  telegramChatId,
  reminderEmailEnabled,
}: ChannelResolutionInput): DeliveryChannel[] {
  const canSendTelegram = telegramEnabled && telegramChatId !== null;
  const canSendEmail = reminderEmailEnabled;

  if (reminderChannel === "telegram") {
    return canSendTelegram ? ["telegram"] : [];
  }

  if (reminderChannel === "email") {
    return canSendEmail ? ["email"] : [];
  }

  const channels: DeliveryChannel[] = [];
  if (canSendTelegram) {
    channels.push("telegram");
  }
  if (canSendEmail) {
    channels.push("email");
  }
  return channels;
}

export interface ReminderSendPayload {
  reminderId: string;
  taskId: string;
  userId: string;
  taskTitle: string;
  scheduledAtIso: string;
  timezone: string;
  token: string;
  kind: ReminderKind;
  offsetMinutes: number | null;
  email: string;
  telegramChatId: number | null;
}

export type ChannelSendResult =
  | { ok: true }
  | {
      ok: false;
      reason: "blocked" | "rate_limited" | "error";
      retryAfterSeconds?: number;
      message: string;
    };

export type ReminderChannelSender = (
  payload: ReminderSendPayload,
) => Promise<ChannelSendResult>;

export const sendEmailReminderChannel: ReminderChannelSender = async (
  payload,
) => {
  const resendConfig = getResendConfig();
  if (!resendConfig.configured) {
    return {
      ok: false,
      reason: "error",
      message:
        "RESEND_API_KEY or RESEND_FROM_EMAIL is not configured in environment.",
    };
  }

  if (!payload.email) {
    return {
      ok: false,
      reason: "error",
      message: "Missing recipient email address.",
    };
  }

  try {
    await sendReminderEmail({
      to: payload.email,
      taskTitle: payload.taskTitle,
      scheduledAtIso: payload.scheduledAtIso,
      timezone: payload.timezone,
      token: payload.token,
      kind: payload.kind,
      offsetMinutes: payload.offsetMinutes,
    });
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      reason: "error",
      message: err instanceof Error ? err.message : "Email send failed.",
    };
  }
};

export const sendTelegramReminderChannel: ReminderChannelSender = async (
  payload,
) => {
  const telegramConfig = getTelegramChannelConfig();
  if (!telegramConfig.configured) {
    return {
      ok: false,
      reason: "error",
      message: "TELEGRAM_BOT_TOKEN is not configured in environment.",
    };
  }

  if (payload.telegramChatId === null) {
    return {
      ok: false,
      reason: "error",
      message: "Missing Telegram chat_id for user.",
    };
  }

  const built = buildTelegramReminderMessage({
    taskTitle: payload.taskTitle,
    scheduledAtIso: payload.scheduledAtIso,
    timezone: payload.timezone,
    token: payload.token,
    kind: payload.kind,
    offsetMinutes: payload.offsetMinutes,
  });

  const response = await sendTelegramMessage({
    chatId: payload.telegramChatId,
    text: built.text,
    parseMode: built.parseMode,
    replyMarkup: built.replyMarkup,
  });

  if (response.ok) {
    return { ok: true };
  }

  if (response.status === 403) {
    return {
      ok: false,
      reason: "blocked",
      message: response.description,
    };
  }

  if (response.status === 429) {
    return {
      ok: false,
      reason: "rate_limited",
      retryAfterSeconds: response.retryAfterSeconds ?? 1,
      message: response.description,
    };
  }

  return {
    ok: false,
    reason: "error",
    message: response.description,
  };
};

export const REMINDER_CHANNEL_SENDERS: Record<
  DeliveryChannel,
  ReminderChannelSender
> = {
  telegram: sendTelegramReminderChannel,
  email: sendEmailReminderChannel,
};

/**
 * Enforces Telegram's delivery limits:
 * - At most 1 message per second per chat
 * - At most 20 messages per second overall
 */
export class TelegramRateLimiter {
  private readonly perChatIntervalMs = 1050;
  private readonly globalWindowMs = 1000;
  private readonly globalMaxPerWindow = 20;
  private readonly globalMinSpacingMs = 55;
  private readonly lastSentByChat = new Map<number, number>();
  private recentGlobalSends: number[] = [];

  computeWaitMs(chatId: number, nowMs: number = Date.now()): number {
    this.recentGlobalSends = this.recentGlobalSends.filter(
      (ts) => ts > nowMs - this.globalWindowMs,
    );

    const lastChatSend = this.lastSentByChat.get(chatId);
    const chatWaitMs =
      lastChatSend !== undefined
        ? Math.max(0, lastChatSend + this.perChatIntervalMs - nowMs)
        : 0;

    let globalWaitMs = 0;
    if (this.recentGlobalSends.length >= this.globalMaxPerWindow) {
      const oldestInWindow = this.recentGlobalSends[0]!;
      globalWaitMs = Math.max(
        globalWaitMs,
        oldestInWindow + this.globalWindowMs + 10 - nowMs,
      );
    }

    const lastGlobalSend =
      this.recentGlobalSends[this.recentGlobalSends.length - 1];
    if (lastGlobalSend !== undefined) {
      globalWaitMs = Math.max(
        globalWaitMs,
        lastGlobalSend + this.globalMinSpacingMs - nowMs,
      );
    }

    return Math.max(chatWaitMs, globalWaitMs);
  }

  recordSend(chatId: number, nowMs: number = Date.now()): void {
    this.lastSentByChat.set(chatId, nowMs);
    this.recentGlobalSends.push(nowMs);
    this.recentGlobalSends = this.recentGlobalSends.filter(
      (ts) => ts > nowMs - this.globalWindowMs,
    );
  }
}
