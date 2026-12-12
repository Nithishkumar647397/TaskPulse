import { DateTime } from "luxon";
import { getAppUrl } from "@/lib/env";
import { formatTimeInTimezone, normalizeTimezone } from "@/lib/timezone";
import type { ReminderKind } from "@/types/database";

export interface TelegramInlineKeyboardButton {
  text: string;
  callback_data?: string;
  url?: string;
}

export interface TelegramInlineKeyboardMarkup {
  inline_keyboard: TelegramInlineKeyboardButton[][];
}

export interface BuildTelegramReminderMessageParams {
  taskTitle: string;
  scheduledAtIso: string;
  timezone: string;
  token: string;
  kind: ReminderKind;
  offsetMinutes: number | null;
  appUrl?: string;
}

export interface BuiltTelegramReminderMessage {
  text: string;
  parseMode: "HTML";
  replyMarkup: TelegramInlineKeyboardMarkup;
}

export function escapeTelegramHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function formatTelegramReminderKindLabel(
  kind: ReminderKind,
  offsetMinutes: number | null,
): string {
  if (kind === "followup") {
    return "Still pending";
  }
  if (kind === "start") {
    return "Starting now";
  }
  if (offsetMinutes === null || offsetMinutes <= 0) {
    return "Starts soon";
  }
  if (offsetMinutes === 1440) {
    return "Starts in 1 day";
  }
  return `Starts in ${offsetMinutes} min`;
}

export function buildTelegramReminderMessage({
  taskTitle,
  scheduledAtIso,
  timezone,
  token,
  kind,
  offsetMinutes,
  appUrl,
}: BuildTelegramReminderMessageParams): BuiltTelegramReminderMessage {
  const safeTz = normalizeTimezone(timezone);
  const formattedTime = DateTime.fromISO(scheduledAtIso, { zone: "utc" })
    .setZone(safeTz)
    .toFormat("ccc, LLL d 'at' h:mm a ZZZZ");

  const kindLabel = formatTelegramReminderKindLabel(kind, offsetMinutes);
  const safeTitle = escapeTelegramHtml(taskTitle);
  const safeKind = escapeTelegramHtml(kindLabel);
  const safeTime = escapeTelegramHtml(formattedTime);

  const text = [
    `<b>${safeTitle}</b>`,
    safeKind,
    `Scheduled for ${safeTime}`,
  ].join("\n");

  const callbackData = `done:${token}`;
  if (Buffer.byteLength(callbackData, "utf8") > 64) {
    throw new Error("Telegram callback_data exceeds 64-byte limit.");
  }

  const baseUrl = (appUrl ?? getAppUrl()).replace(/\/+$/, "");

  return {
    text,
    parseMode: "HTML",
    replyMarkup: {
      inline_keyboard: [
        [
          {
            text: "✅ Done",
            callback_data: callbackData,
          },
          {
            text: "Open dashboard",
            url: `${baseUrl}/dashboard`,
          },
        ],
      ],
    },
  };
}

export function formatTodayTasksMessage(
  tasks: Array<{ title: string; scheduled_at: string }>,
  timezone: string,
): { text: string; parseMode: "HTML" } {
  const safeTz = normalizeTimezone(timezone);
  if (tasks.length === 0) {
    return {
      text: "You have no pending tasks scheduled for today.",
      parseMode: "HTML",
    };
  }

  const lines = tasks.map((task) => {
    const timeLabel = formatTimeInTimezone(task.scheduled_at, safeTz);
    return `• ${escapeTelegramHtml(timeLabel)} — ${escapeTelegramHtml(task.title)}`;
  });

  return {
    text: `<b>Today's pending tasks</b>\n${lines.join("\n")}`,
    parseMode: "HTML",
  };
}
