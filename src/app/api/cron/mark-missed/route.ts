import { DateTime } from "luxon";
import { NextResponse } from "next/server";
import { verifyCronRequest } from "@/lib/cron-auth";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { recalculateDailyStats } from "@/lib/tasks/daily-stats";
import { getLocalDateFromUtcIso, normalizeTimezone } from "@/lib/timezone";

interface MissedTaskRow {
  id: string;
  user_id: string;
  scheduled_at: string;
}

interface ProfileTzRow {
  id: string;
  timezone: string;
}

export async function GET(request: Request) {
  return POST(request);
}

/**
 * Idempotent cron endpoint: marks pending tasks older than 24h past scheduled_at as 'missed',
 * cancels any unsent reminders for them, and updates daily_stats for affected local dates.
 */
export async function POST(request: Request) {
  const authError = verifyCronRequest(request);
  if (authError) {
    return authError;
  }

  try {
    const supabaseAdmin = createSupabaseAdminClient();
    const cutoffUtcIso = DateTime.utc().minus({ hours: 24 }).toISO() ?? "";

    const { data: updatedRows, error: updateError } = await supabaseAdmin
      .from("tasks")
      .update({
        status: "missed",
        completed_on_time: false,
        completed_at: null,
      })
      .eq("status", "pending")
      .lt("scheduled_at", cutoffUtcIso)
      .select("id, user_id, scheduled_at");

    if (updateError) {
      return NextResponse.json(
        { error: `Failed to mark missed tasks: ${updateError.message}` },
        { status: 500 },
      );
    }

    const missedTasks = (updatedRows ?? []) as MissedTaskRow[];
    if (missedTasks.length === 0) {
      return NextResponse.json({
        markedMissed: 0,
        updatedStatDays: 0,
      });
    }

    // Cancel unsent reminders for newly missed tasks
    const missedIds = missedTasks.map((t) => t.id);
    await supabaseAdmin
      .from("reminders")
      .delete()
      .in("task_id", missedIds)
      .eq("sent", false);

    // Resolve each user's timezone to recompute daily_stats for affected local dates
    const userIds = Array.from(new Set(missedTasks.map((t) => t.user_id)));
    const { data: profilesData } = await supabaseAdmin
      .from("profiles")
      .select("id, timezone")
      .in("id", userIds);

    const tzMap = new Map(
      ((profilesData ?? []) as ProfileTzRow[]).map((p) => [
        p.id,
        normalizeTimezone(p.timezone),
      ]),
    );

    const affectedKeys = new Map<
      string,
      { userId: string; localDate: string; timezone: string }
    >();

    for (const task of missedTasks) {
      const timezone = normalizeTimezone(tzMap.get(task.user_id));
      const localDate = getLocalDateFromUtcIso(task.scheduled_at, timezone);
      const key = `${task.user_id}::${localDate}`;
      if (!affectedKeys.has(key)) {
        affectedKeys.set(key, {
          userId: task.user_id,
          localDate,
          timezone,
        });
      }
    }

    for (const item of affectedKeys.values()) {
      await recalculateDailyStats(
        supabaseAdmin,
        item.userId,
        item.localDate,
        item.timezone,
      );
    }

    return NextResponse.json({
      markedMissed: missedTasks.length,
      updatedStatDays: affectedKeys.size,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected missed-task cron error.";
    console.error(`[cron/mark-missed] Error: ${message}`);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
