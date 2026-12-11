import { DateTime } from "luxon";
import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { cancelUnsentReminders } from "@/lib/reminders/sync";
import { lookupCompletionToken } from "@/lib/reminders/token";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { recalculateDailyStats } from "@/lib/tasks/daily-stats";
import { createNextRecurringTaskIfNeeded } from "@/lib/tasks/recurrence";
import { getLocalDateFromUtcIso, isCompletedOnTime } from "@/lib/timezone";
import type { Task } from "@/types/database";

interface RouteContext {
  params: Promise<{ token: string }>;
}

const COMPLETE_RATE_LIMIT = 15;
const COMPLETE_WINDOW_MS = 60 * 1000;

export async function POST(request: Request, context: RouteContext) {
  const clientIp = getClientIp(request);
  const rateLimit = checkRateLimit(
    `complete-post:${clientIp}`,
    COMPLETE_RATE_LIMIT,
    COMPLETE_WINDOW_MS,
  );

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a moment and try again." },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
      },
    );
  }

  try {
    const { token } = await context.params;
    const lookup = await lookupCompletionToken(token);

    if (lookup.state === "invalid") {
      return NextResponse.json(
        { status: "invalid", error: "This completion link is invalid." },
        { status: 404 },
      );
    }

    if (lookup.state === "deleted") {
      return NextResponse.json(
        { status: "deleted", error: "This task no longer exists." },
        { status: 404 },
      );
    }

    if (lookup.state === "expired") {
      return NextResponse.json(
        {
          status: "expired",
          error: "This completion link has expired.",
          taskTitle: lookup.taskTitle,
          formattedTime: lookup.formattedTime,
        },
        { status: 410 },
      );
    }

    if (lookup.state === "already_completed") {
      return NextResponse.json({
        status: "already_completed",
        taskTitle: lookup.taskTitle,
        formattedTime: lookup.formattedTime,
      });
    }

    const supabaseAdmin = createSupabaseAdminClient();
    const completedAt = DateTime.utc().toISO();
    const completedOnTime = isCompletedOnTime(
      lookup.task.scheduled_at,
      completedAt,
      lookup.timezone,
    );

    const { data: updatedTask, error: updateError } = await supabaseAdmin
      .from("tasks")
      .update({
        status: "done",
        completed_at: completedAt,
        completed_on_time: completedOnTime,
      })
      .eq("id", lookup.task.id)
      .neq("status", "done")
      .select("*")
      .maybeSingle<Task>();

    if (updateError) {
      return NextResponse.json(
        { error: "Could not complete this task." },
        { status: 500 },
      );
    }

    if (!updatedTask) {
      return NextResponse.json({
        status: "already_completed",
        taskTitle: lookup.task.title,
        formattedTime: lookup.formattedTime,
      });
    }

    await cancelUnsentReminders(updatedTask.id);

    const localDate = getLocalDateFromUtcIso(
      updatedTask.scheduled_at,
      lookup.timezone,
    );
    await recalculateDailyStats(
      supabaseAdmin,
      updatedTask.user_id,
      localDate,
      lookup.timezone,
    );

    await createNextRecurringTaskIfNeeded(
      supabaseAdmin,
      updatedTask,
      lookup.timezone,
      lookup.reminderPreferences,
    );

    return NextResponse.json({
      status: "completed",
      taskTitle: updatedTask.title,
      formattedTime: lookup.formattedTime,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected server error.";
    console.error(`[api/complete] Error completing task: ${message}`);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
