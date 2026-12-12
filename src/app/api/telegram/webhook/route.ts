import { NextResponse } from "next/server";
import { getTelegramWebhookSecret } from "@/lib/telegram/config";
import {
  processTelegramUpdate,
  verifyTelegramWebhookSecret,
  type TelegramUpdate,
} from "@/lib/telegram/webhook";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let expectedSecret: string;
  try {
    expectedSecret = getTelegramWebhookSecret();
  } catch (err) {
    const message =
      err instanceof Error
        ? err.message
        : "TELEGRAM_WEBHOOK_SECRET is not configured.";
    console.error(`[telegram/webhook] Config error: ${message}`);
    return NextResponse.json({ error: message }, { status: 500 });
  }

  const providedSecret = request.headers.get(
    "x-telegram-bot-api-secret-token",
  );
  if (!verifyTelegramWebhookSecret(providedSecret, expectedSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let update: TelegramUpdate;
  try {
    update = (await request.json()) as TelegramUpdate;
  } catch {
    return NextResponse.json({ ok: true });
  }

  if (!update || typeof update !== "object") {
    return NextResponse.json({ ok: true });
  }

  try {
    await processTelegramUpdate(update);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Telegram update processing error";
    console.error(
      `[telegram/webhook] Failed update=${update.update_id ?? "unknown"}: ${message}`,
    );
  }

  return NextResponse.json({ ok: true });
}
