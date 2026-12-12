export function getTelegramBotToken(): string {
  const token = process.env.TELEGRAM_BOT_TOKEN?.trim() ?? "";
  if (!token) {
    throw new Error(
      "TELEGRAM_BOT_TOKEN is not configured in environment.",
    );
  }
  return token;
}

export function getTelegramBotUsername(): string {
  const username =
    process.env.TELEGRAM_BOT_USERNAME?.trim().replace(/^@+/, "") ?? "";
  if (!username) {
    throw new Error(
      "TELEGRAM_BOT_USERNAME is not configured in environment.",
    );
  }
  return username;
}

export function getTelegramWebhookSecret(): string {
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET?.trim() ?? "";
  if (!secret) {
    throw new Error(
      "TELEGRAM_WEBHOOK_SECRET is not configured in environment.",
    );
  }
  return secret;
}

export function getTelegramChannelConfig(): {
  botToken: string;
  configured: boolean;
} {
  const botToken = process.env.TELEGRAM_BOT_TOKEN?.trim() ?? "";
  return {
    botToken,
    configured: botToken.length > 0,
  };
}
