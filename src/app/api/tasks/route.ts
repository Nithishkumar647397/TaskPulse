import { NextResponse } from "next/server";
import { syncTaskReminders } from "@/lib/reminders/sync";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { recalculateDailyStats } from "@/lib/tasks/daily-stats";
import {
  getDashboardTasks,
  getUserTaskPreferences,
  getUserTimezone,
} from "@/lib/tasks/queries";
import {
  getLocalDateFromUtcIso,
  localDateTimeToUtcIso,
} from "@/lib/timezone";
import { createTaskSchema } from "@/lib/validations/task";
import type { Task } from "@/types/database";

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
    const tasks = await getDashboardTasks(supabase, user.id, timezone);

    return NextResponse.json({ tasks, timezone });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to load tasks.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const parsed = createTaskSchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message ?? "Invalid task data.",
          issues: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    const { timezone, followUpReminderEnabled } = await getUserTaskPreferences(
      supabase,
      user.id,
    );
    const scheduledAtUtc = localDateTimeToUtcIso(
      parsed.data.date,
      parsed.data.time,
      timezone,
    );

    const { data: created, error: insertError } = await supabase
      .from("tasks")
      .insert({
        user_id: user.id,
        title: parsed.data.title,
        notes: parsed.data.notes,
        scheduled_at: scheduledAtUtc,
        recurrence: parsed.data.recurrence,
        status: "pending",
        source: "manual",
      })
      .select("*")
      .single<Task>();

    if (insertError || !created) {
      return NextResponse.json(
        { error: insertError?.message ?? "Failed to create task." },
        { status: 500 },
      );
    }

    const localDate = getLocalDateFromUtcIso(created.scheduled_at, timezone);
    await recalculateDailyStats(supabase, user.id, localDate, timezone);

    await syncTaskReminders({
      taskId: created.id,
      userId: user.id,
      scheduledAtIso: created.scheduled_at,
      status: created.status,
      followUpEnabled: followUpReminderEnabled,
    });

    return NextResponse.json({ task: created }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected server error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
