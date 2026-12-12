import crypto from "node:crypto";
import { DateTime } from "luxon";
import {
  completeTaskByToken,
  type CompleteByTokenResult,
} from "@/lib/reminders/complete";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  answerCallbackQuery,
  editTelegramMessageText,
  sendTelegramMessage,
} from "@/lib/telegram/client";
import { formatTodayTasksMessage } from "@/lib/telegram/format";
import {
  getLocalDayBoundsUtc,
  getTodayLocalDate,
  normalizeTimezone,
} from "@/lib/timezone";

export interface TelegramChat {
  id: number;
  type?: string;
}

export interface TelegramMessage {
  message_id: number;
  chat: TelegramChat;
  text?: string;
}

export interface TelegramCallbackQuery {
  id: string;
  data?: string;
  message?: {
    message_id: number;
    chat: TelegramChat;
  };
}

export interface TelegramUpdate {
  update_id?: number;
  message?: TelegramMessage;
  callback_query?: TelegramCallbackQuery;
}

interface LinkCodeRow {
  code: string;
  user_id: string;
  expires_at: string;
  used: boolean;
}

interface LinkedProfileRow {
  id: string;
  timezone: string;
  telegram_enabled: boolean;
}

interface TodayTaskRow {
  title: string;
  scheduled_at: string;
}

const LINK_CODE_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

export function verifyTelegramWebhookSecret(
  providedSecret: string | null | undefined,
  expectedSecret: string,
): boolean {
  const provided = providedSecret?.trim() ?? "";
  const expected = expectedSecret.trim();

  if (!provided || !expected) {
    return false;
  }

  const hashA = crypto.createHash("sha256").update(provided, "utf8").digest();
  const hashB = crypto.createHash("sha256").update(expected, "utf8").digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

export function parseTelegramCommand(
  text: string,
): { command: string; arg: string } | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith("/")) {
    return null;
  }

  const parts = trimmed.split(/\s+/);
  const rawCommand = parts[0] ?? "";
  const command = rawCommand.split("@")[0]?.toLowerCase() ?? "";
  if (!command) {
    return null;
  }

  const arg = parts[1]?.trim() ?? "";
  return { command, arg };
}

export interface CallbackHandlerDeps {
  completeByToken: (
    token: string,
    options?: { requiredTelegramChatId?: number },
  ) => Promise<CompleteByTokenResult>;
  answerCallbackQuery: (
    callbackQueryId: string,
    text?: string,
  ) => Promise<unknown>;
  editMessageText: (params: {
    chatId: number;
    messageId: number;
    text: string;
  }) => Promise<unknown>;
}

const defaultCallbackDeps: CallbackHandlerDeps = {
  completeByToken: (token, options) => completeTaskByToken(token, options),
  answerCallbackQuery: (id, text) => answerCallbackQuery(id, text),
  editMessageText: (params) => editTelegramMessageText(params),
};

export type CallbackHandleOutcome =
  | {
      handled: false;
      reason: "unsupported_callback" | "missing_chat" | "wrong_chat" | "invalid" | "deleted";
    }
  | {
      handled: true;
      status: "completed" | "already_completed" | "expired";
    };

export async function handleTelegramCallbackQuery(
  callbackQuery: TelegramCallbackQuery,
  deps: CallbackHandlerDeps = defaultCallbackDeps,
): Promise<CallbackHandleOutcome> {
  const data = callbackQuery.data?.trim() ?? "";
  if (!data.startsWith("done:")) {
    return { handled: false, reason: "unsupported_callback" };
  }

  const chatId = callbackQuery.message?.chat?.id;
  if (typeof chatId !== "number" || !Number.isFinite(chatId)) {
    return { handled: false, reason: "missing_chat" };
  }

  const token = data.slice("done:".length).trim();
  const result = await deps.completeByToken(token, {
    requiredTelegramChatId: chatId,
  });

  if (
    result.status === "wrong_chat" ||
    result.status === "invalid" ||
    result.status === "deleted"
  ) {
    return { handled: false, reason: result.status };
  }

  if (result.status === "expired") {
    await deps.answerCallbackQuery(
      callbackQuery.id,
      "This reminder has expired.",
    );
    return { handled: true, status: "expired" };
  }

  const messageId = callbackQuery.message?.message_id;

  if (result.status === "already_completed") {
    await deps.answerCallbackQuery(callbackQuery.id, "Already completed.");
    if (typeof messageId === "number") {
      await deps.editMessageText({
        chatId,
        messageId,
        text: "✅ Completed",
      });
    }
    return { handled: true, status: "already_completed" };
  }

  await deps.answerCallbackQuery(callbackQuery.id, "✅ Completed");
  if (typeof messageId === "number") {
    await deps.editMessageText({
      chatId,
      messageId,
      text: "✅ Completed",
    });
  }

  return { handled: true, status: "completed" };
}

async function handleStartCommand(chatId: number, code: string): Promise<void> {
  const supabaseAdmin = createSupabaseAdminClient();

  if (!code) {
    const { data: linked } = await supabaseAdmin
      .from("profiles")
      .select("id, telegram_enabled")
      .eq("telegram_chat_id", chatId)
      .maybeSingle<{ id: string; telegram_enabled: boolean }>();

    if (linked) {
      if (!linked.telegram_enabled) {
        await supabaseAdmin
          .from("profiles")
          .update({ telegram_enabled: true })
          .eq("id", linked.id);
      }
      await sendTelegramMessage({
        chatId,
        text: "You're connected. You'll get reminders here. Use /today to see today's tasks or /help for commands.",
      });
      return;
    }

    await sendTelegramMessage({
      chatId,
      text: 'Welcome to TaskPulse! Open your Profile page and click "Connect Telegram" to link your account.',
    });
    return;
  }

  if (!LINK_CODE_PATTERN.test(code)) {
    await sendTelegramMessage({
      chatId,
      text: 'That link code is invalid or has expired. Please click "Connect Telegram" on your Profile page to generate a new link.',
    });
    return;
  }

  const { data: linkCode, error: codeError } = await supabaseAdmin
    .from("telegram_link_codes")
    .select("code, user_id, expires_at, used")
    .eq("code", code)
    .maybeSingle<LinkCodeRow>();

  if (codeError) {
    throw new Error(`Failed to verify link code: ${codeError.message}`);
  }

  const expiresAt = linkCode
    ? DateTime.fromISO(linkCode.expires_at, { zone: "utc" })
    : null;
  if (
    !linkCode ||
    linkCode.used ||
    !expiresAt ||
    !expiresAt.isValid ||
    expiresAt <= DateTime.utc()
  ) {
    await sendTelegramMessage({
      chatId,
      text: 'That link code is invalid or has expired. Please click "Connect Telegram" on your Profile page to generate a new link.',
    });
    return;
  }

  const { data: existingOwner, error: ownerCheckError } = await supabaseAdmin
    .from("profiles")
    .select("id")
    .eq("telegram_chat_id", chatId)
    .maybeSingle<{ id: string }>();

  if (ownerCheckError) {
    throw new Error(`Failed to check existing chat link: ${ownerCheckError.message}`);
  }

  if (existingOwner && existingOwner.id !== linkCode.user_id) {
    await sendTelegramMessage({
      chatId,
      text: "This Telegram chat is already linked to another TaskPulse account. Disconnect it from that account first before linking here.",
    });
    return;
  }

  const nowIso = DateTime.utc().toISO() ?? new Date().toISOString();
  const { data: claimedCode, error: claimError } = await supabaseAdmin
    .from("telegram_link_codes")
    .update({ used: true })
    .eq("code", code)
    .eq("used", false)
    .gt("expires_at", nowIso)
    .select("user_id")
    .maybeSingle<{ user_id: string }>();

  if (claimError) {
    throw new Error(`Failed to consume link code: ${claimError.message}`);
  }

  if (!claimedCode) {
    await sendTelegramMessage({
      chatId,
      text: 'That link code is invalid or has expired. Please click "Connect Telegram" on your Profile page to generate a new link.',
    });
    return;
  }

  const { error: updateProfileError } = await supabaseAdmin
    .from("profiles")
    .update({
      telegram_chat_id: chatId,
      telegram_enabled: true,
    })
    .eq("id", claimedCode.user_id);

  if (updateProfileError) {
    if (updateProfileError.code === "23505") {
      await sendTelegramMessage({
        chatId,
        text: "This Telegram chat is already linked to another TaskPulse account. Disconnect it from that account first before linking here.",
      });
      return;
    }
    throw new Error(
      `Failed to link Telegram chat to profile: ${updateProfileError.message}`,
    );
  }

  await sendTelegramMessage({
    chatId,
    text: "Connected. You'll get reminders here.",
  });
}

async function handleStopCommand(chatId: number): Promise<void> {
  const supabaseAdmin = createSupabaseAdminClient();
  const { data: profile, error: fetchError } = await supabaseAdmin
    .from("profiles")
    .select("id")
    .eq("telegram_chat_id", chatId)
    .maybeSingle<{ id: string }>();

  if (fetchError) {
    throw new Error(`Failed to find linked profile: ${fetchError.message}`);
  }

  if (!profile) {
    await sendTelegramMessage({
      chatId,
      text: "This chat is not linked to a TaskPulse account.",
    });
    return;
  }

  const { error: updateError } = await supabaseAdmin
    .from("profiles")
    .update({ telegram_enabled: false })
    .eq("id", profile.id);

  if (updateError) {
    throw new Error(`Failed to disable Telegram reminders: ${updateError.message}`);
  }

  await sendTelegramMessage({
    chatId,
    text: "Telegram reminders disabled for this chat. Send /start or re-enable them in your TaskPulse Profile anytime.",
  });
}

async function handleHelpCommand(chatId: number): Promise<void> {
  await sendTelegramMessage({
    chatId,
    text: [
      "TaskPulse commands:",
      "/today — List today's pending tasks",
      "/stop — Disable Telegram reminders for this chat",
      "/help — List available commands",
    ].join("\n"),
  });
}

async function handleTodayCommand(chatId: number): Promise<void> {
  const supabaseAdmin = createSupabaseAdminClient();
  const { data: profile, error: profileError } = await supabaseAdmin
    .from("profiles")
    .select("id, timezone, telegram_enabled")
    .eq("telegram_chat_id", chatId)
    .maybeSingle<LinkedProfileRow>();

  if (profileError) {
    throw new Error(`Failed to load linked profile: ${profileError.message}`);
  }

  if (!profile) {
    await sendTelegramMessage({
      chatId,
      text: 'This chat is not linked to a TaskPulse account. Connect it from your TaskPulse Profile page.',
    });
    return;
  }

  const timezone = normalizeTimezone(profile.timezone);
  const todayLocalDate = getTodayLocalDate(timezone);
  const { startUtcIso, endUtcIso } = getLocalDayBoundsUtc(
    todayLocalDate,
    timezone,
  );

  const { data: tasksData, error: tasksError } = await supabaseAdmin
    .from("tasks")
    .select("title, scheduled_at")
    .eq("user_id", profile.id)
    .eq("status", "pending")
    .gte("scheduled_at", startUtcIso)
    .lt("scheduled_at", endUtcIso)
    .order("scheduled_at", { ascending: true });

  if (tasksError) {
    throw new Error(`Failed to fetch today's tasks: ${tasksError.message}`);
  }

  const formatted = formatTodayTasksMessage(
    (tasksData ?? []) as TodayTaskRow[],
    timezone,
  );

  await sendTelegramMessage({
    chatId,
    text: formatted.text,
    parseMode: formatted.parseMode,
  });
}

export async function handleTelegramMessage(
  message: TelegramMessage,
): Promise<void> {
  const chatId = message.chat?.id;
  const text = message.text;

  if (typeof chatId !== "number" || !Number.isFinite(chatId) || !text) {
    return;
  }

  const parsed = parseTelegramCommand(text);
  if (!parsed) {
    return;
  }

  switch (parsed.command) {
    case "/start":
      await handleStartCommand(chatId, parsed.arg);
      break;
    case "/stop":
      await handleStopCommand(chatId);
      break;
    case "/help":
      await handleHelpCommand(chatId);
      break;
    case "/today":
      await handleTodayCommand(chatId);
      break;
    default:
      break;
  }
}

export async function processTelegramUpdate(
  update: TelegramUpdate,
): Promise<void> {
  if (update.callback_query) {
    await handleTelegramCallbackQuery(update.callback_query);
    return;
  }

  if (update.message) {
    await handleTelegramMessage(update.message);
  }
}
