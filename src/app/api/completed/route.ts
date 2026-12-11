import { NextResponse } from "next/server";
import { getCompletedTasksPage } from "@/lib/stats/completed";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getUserTimezone } from "@/lib/tasks/queries";

export async function GET(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const rawPage = Number(searchParams.get("page") ?? "1");
    const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;
    const fromDate = searchParams.get("from")?.trim() || undefined;
    const toDate = searchParams.get("to")?.trim() || undefined;
    const search = searchParams.get("q")?.trim() || undefined;

    const timezone = await getUserTimezone(supabase, user.id);
    const result = await getCompletedTasksPage(supabase, {
      userId: user.id,
      timezone,
      page,
      fromDate,
      toDate,
      search,
    });

    return NextResponse.json({ ...result, timezone });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load completed tasks.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
