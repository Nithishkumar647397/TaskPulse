import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";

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

    const { data: updated, error: updateError } = await supabase
      .from("profiles")
      .update({
        telegram_chat_id: null,
        telegram_enabled: true,
      })
      .eq("id", user.id)
      .select("*")
      .single<Profile>();

    if (updateError || !updated) {
      return NextResponse.json(
        { error: "Failed to disconnect Telegram." },
        { status: 500 },
      );
    }

    return NextResponse.json({ profile: updated });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected server error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
