import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json(
      { error: "This endpoint is only available in development." },
      { status: 404 },
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError || !user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const cronSecret = process.env.CRON_SECRET?.trim() ?? "";
  if (!cronSecret) {
    return NextResponse.json(
      {
        error:
          "CRON_SECRET is empty in .env.local. Add a secret string and restart the dev server.",
      },
      { status: 500 },
    );
  }

  const origin = new URL(request.url).origin;
  const response = await fetch(`${origin}/api/cron/send-reminders`, {
    method: "POST",
    headers: {
      "x-cron-secret": cronSecret,
    },
    cache: "no-store",
  });

  const payload = (await response.json()) as Record<string, unknown>;
  return NextResponse.json(payload, { status: response.status });
}
