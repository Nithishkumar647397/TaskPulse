import { NextResponse } from "next/server";
import {
  computeDailyStreaks,
  computeWeeklyStreaks,
  type DailyStatEntry,
} from "@/lib/stats/streaks";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { recomputeAllDailyStatsForUser } from "@/lib/tasks/daily-stats";
import { getUserTimezone } from "@/lib/tasks/queries";

export async function POST() {
  if (process.env.NODE_ENV !== "development") {
    return NextResponse.json(
      { error: "This endpoint is only available in development." },
      { status: 404 },
    );
  }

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
    const result = await recomputeAllDailyStatsForUser(
      supabase,
      user.id,
      timezone,
    );

    const { data: statsData } = await supabase
      .from("daily_stats")
      .select("date, total_tasks, completed_tasks, completed_on_time_count")
      .eq("user_id", user.id);

    const entries = (statsData ?? []) as DailyStatEntry[];
    const dailyStreaks = computeDailyStreaks(entries, timezone);
    const weeklyStreaks = computeWeeklyStreaks(entries, timezone);

    return NextResponse.json({
      ...result,
      currentStreak: dailyStreaks.currentStreak,
      longestStreak: dailyStreaks.longestStreak,
      currentWeeklyStreak: weeklyStreaks.currentWeeklyStreak,
      longestWeeklyStreak: weeklyStreaks.longestWeeklyStreak,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to recompute stats.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
