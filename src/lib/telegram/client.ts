import { getTelegramBotToken } from "@/lib/telegram/config";
import type { TelegramInlineKeyboardMarkup } from "@/lib/telegram/format";

export type TelegramApiResult<T = unknown> =
  | { ok: true; result: T }
  | {
      ok: false;
      status: number;
      description: string;
      retryAfterSeconds?: number;
    };

interface TelegramApiRawResponse<T> {
  ok?: boolean;
  result?: T;
  error_code?: number;
  description?: string;
  parameters?: {
    retry_after?: number;
  };
}

async function callTelegramApi<T>(
  method: string,
  payload: Record<string, unknown>,
): Promise<TelegramApiResult<T>> {
  const botToken = getTelegramBotToken();

  let response: Response;
  try {
    response = await fetch(
      `https://api.telegram.org/bot${botToken}/${method}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
        cache: "no-store",
      },
    );
  } catch {
    return {
      ok: false,
      status: 502,
      description: `Telegram API request failed for ${method}.`,
    };
  }

  let parsed: TelegramApiRawResponse<T> | null = null;
  try {
    parsed = (await response.json()) as TelegramApiRawResponse<T>;
  } catch {
    parsed = null;
  }

  if (response.ok && parsed?.ok) {
    return {
      ok: true,
      result: parsed.result as T,
    };
  }

  const status = parsed?.error_code ?? response.status ?? 500;
  const description =
    typeof parsed?.description === "string" && parsed.description.length > 0
      ? parsed.description
      : `Telegram API returned HTTP ${status}`;
  const retryAfterSeconds =
    typeof parsed?.parameters?.retry_after === "number" &&
    Number.isFinite(parsed.parameters.retry_after)
      ? Math.max(0, Math.ceil(parsed.parameters.retry_after))
      : undefined;

  return {
    ok: false,
    status,
    description,
    ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
  };
}

export async function sendTelegramMessage(params: {
  chatId: number;
  text: string;
  parseMode?: "HTML";
  replyMarkup?: TelegramInlineKeyboardMarkup;
}): Promise<TelegramApiResult> {
  return callTelegramApi("sendMessage", {
    chat_id: params.chatId,
    text: params.text,
    ...(params.parseMode ? { parse_mode: params.parseMode } : {}),
    ...(params.replyMarkup ? { reply_markup: params.replyMarkup } : {}),
  });
}

export async function answerCallbackQuery(
  callbackQueryId: string,
  text?: string,
): Promise<TelegramApiResult> {
  return callTelegramApi("answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    ...(text ? { text } : {}),
  });
}

export async function editTelegramMessageText(params: {
  chatId: number;
  messageId: number;
  text: string;
  parseMode?: "HTML";
}): Promise<TelegramApiResult> {
  return callTelegramApi("editMessageText", {
    chat_id: params.chatId,
    message_id: params.messageId,
    text: params.text,
    ...(params.parseMode ? { parse_mode: params.parseMode } : {}),
  });
}
