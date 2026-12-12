import crypto from "node:crypto";
import { DateTime } from "luxon";
import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getTelegramBotUsername } from "@/lib/telegram/config";

export const runtime = "nodejs";

export async function POST() {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let botUsername: string;
    try {
      botUsername = getTelegramBotUsername();
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : "TELEGRAM_BOT_USERNAME is not configured.";
      return NextResponse.json({ error: message }, { status: 500 });
    }

    // 32 random bytes -> 43-char URL-safe base64url string (meets 32+ chars and Telegram 64-char start payload limit)
    const code = crypto.randomBytes(32).toString("base64url");
    const expiresAt = DateTime.utc().plus({ minutes: 15 }).toISO();

    const supabaseAdmin = createSupabaseAdminClient();
    const { error: insertError } = await supabaseAdmin
      .from("telegram_link_codes")
      .insert({
        code,
        user_id: user.id,
        expires_at: expiresAt,
        used: false,
      });

    if (insertError) {
      return NextResponse.json(
        { error: "Failed to create Telegram link code." },
        { status: 500 },
      );
    }

    const url = `https://t.me/${encodeURIComponent(botUsername)}?start=${encodeURIComponent(code)}`;

    return NextResponse.json({
      url,
      expiresAt,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected server error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
