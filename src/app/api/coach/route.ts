import { NextResponse } from "next/server";
import { getOrGenerateCoachData } from "@/lib/coach/coach";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getUserTimezone } from "@/lib/tasks/queries";

export async function GET() {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const timezone = await getUserTimezone(supabase, user.id);
    const data = await getOrGenerateCoachData(supabase, user.id, timezone, {
      forceRefresh: false,
    });

    return NextResponse.json(data);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load AI Coach.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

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

    const timezone = await getUserTimezone(supabase, user.id);
    const data = await getOrGenerateCoachData(supabase, user.id, timezone, {
      forceRefresh: true,
    });

    if (data.refreshBlocked) {
      return NextResponse.json(
        {
          ...data,
          error: `Daily refresh limit reached (${data.refreshCap}/${data.refreshCap} today). Try again tomorrow.`,
        },
        { status: 429 },
      );
    }

    return NextResponse.json(data);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to refresh AI Coach.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
