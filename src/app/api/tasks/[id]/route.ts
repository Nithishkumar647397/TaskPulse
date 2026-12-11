import { DateTime } from "luxon";
import { NextResponse } from "next/server";
import {
  cancelUnsentReminders,
  syncTaskReminders,
} from "@/lib/reminders/sync";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { recalculateDailyStats } from "@/lib/tasks/daily-stats";
import {
  getUserCurrentStreak,
  getUserTaskPreferences,
  getUserTimezone,
  toReminderPreferences,
} from "@/lib/tasks/queries";
import { createNextRecurringTaskIfNeeded } from "@/lib/tasks/recurrence";
import { findOrCreateTaskSeries } from "@/lib/tasks/series";
import {
  getLocalDateFromUtcIso,
  isCompletedOnTime,
  localDateTimeToUtcIso,
} from "@/lib/timezone";
import {
  toggleTaskStatusSchema,
  updateTaskFieldsSchema,
} from "@/lib/validations/task";
import type { Task } from "@/types/database";

interface RouteContext {
  params: Promise<{ id: string }>;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function PATCH(request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    if (!UUID_REGEX.test(id)) {
      return NextResponse.json({ error: "Invalid task ID." }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: existing, error: fetchError } = await supabase
      .from("tasks")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle<Task>();

    if (fetchError) {
      return NextResponse.json(
        { error: "Failed to load task." },
        { status: 500 },
      );
    }

    if (!existing) {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    const prefs = await getUserTaskPreferences(supabase, user.id);
    const { timezone } = prefs;
    const reminderPreferences = toReminderPreferences(prefs);

    // Branch 1: Checkbox status toggle (done <-> pending)
    const isTogglePayload =
      typeof rawBody === "object" &&
      rawBody !== null &&
      "status" in rawBody &&
      Object.keys(rawBody).length === 1;

    if (isTogglePayload) {
      const parsedToggle = toggleTaskStatusSchema.safeParse(rawBody);
      if (!parsedToggle.success) {
        return NextResponse.json(
          { error: "Invalid status value." },
          { status: 400 },
        );
      }

      const nextStatus = parsedToggle.data.status;
      const completedAt =
        nextStatus === "done" ? DateTime.utc().toISO() : null;
      const completedOnTime =
        nextStatus === "done"
          ? isCompletedOnTime(existing.scheduled_at, completedAt, timezone)
          : false;

      const { data: updated, error: updateError } = await supabase
        .from("tasks")
        .update({
          status: nextStatus,
          completed_at: completedAt,
          completed_on_time: completedOnTime,
        })
        .eq("id", id)
        .eq("user_id", user.id)
        .select("*")
        .single<Task>();

      if (updateError || !updated) {
        return NextResponse.json(
          { error: updateError?.message ?? "Failed to update task status." },
          { status: 500 },
        );
      }

      const localDate = getLocalDateFromUtcIso(updated.scheduled_at, timezone);
      await recalculateDailyStats(supabase, user.id, localDate, timezone);

      if (nextStatus === "done") {
        await cancelUnsentReminders(updated.id);
      } else {
        await syncTaskReminders({
          taskId: updated.id,
          userId: user.id,
          scheduledAtIso: updated.scheduled_at,
          status: updated.status,
          preferences: reminderPreferences,
          skipAlreadySentSameTime: true,
        });
      }

      let nextTask: Task | null = null;
      if (nextStatus === "done" && existing.status !== "done") {
        nextTask = await createNextRecurringTaskIfNeeded(
          supabase,
          updated,
          timezone,
          reminderPreferences,
        );
      }

      const currentStreak = await getUserCurrentStreak(
        supabase,
        user.id,
        timezone,
      );

      return NextResponse.json({ task: updated, nextTask, currentStreak });
    }

    // Branch 2: Edit task fields
    const parsedEdit = updateTaskFieldsSchema.safeParse(rawBody);
    if (!parsedEdit.success) {
      const firstIssue = parsedEdit.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message ?? "Invalid task update payload.",
          issues: parsedEdit.error.issues,
        },
        { status: 400 },
      );
    }

    const newScheduledAt = localDateTimeToUtcIso(
      parsedEdit.data.date,
      parsedEdit.data.time,
      timezone,
    );

    const nextSeriesId = await findOrCreateTaskSeries(
      supabase,
      user.id,
      parsedEdit.data.title,
      parsedEdit.data.recurrence,
    );

    const nextCompletedOnTime =
      existing.status === "done"
        ? isCompletedOnTime(newScheduledAt, existing.completed_at, timezone)
        : false;

    const { data: updated, error: updateError } = await supabase
      .from("tasks")
      .update({
        title: parsedEdit.data.title,
        notes: parsedEdit.data.notes,
        scheduled_at: newScheduledAt,
        recurrence: parsedEdit.data.recurrence,
        series_id: nextSeriesId,
        completed_on_time: nextCompletedOnTime,
      })
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single<Task>();

    if (updateError || !updated) {
      return NextResponse.json(
        { error: updateError?.message ?? "Failed to save task changes." },
        { status: 500 },
      );
    }

    const oldLocalDate = getLocalDateFromUtcIso(
      existing.scheduled_at,
      timezone,
    );
    const newLocalDate = getLocalDateFromUtcIso(updated.scheduled_at, timezone);

    await recalculateDailyStats(supabase, user.id, newLocalDate, timezone);
    if (oldLocalDate !== newLocalDate) {
      await recalculateDailyStats(supabase, user.id, oldLocalDate, timezone);
    }

    const scheduledTimeChanged = existing.scheduled_at !== updated.scheduled_at;
    if (scheduledTimeChanged || updated.status !== "pending") {
      await syncTaskReminders({
        taskId: updated.id,
        userId: user.id,
        scheduledAtIso: updated.scheduled_at,
        status: updated.status,
        preferences: reminderPreferences,
        skipAlreadySentSameTime: !scheduledTimeChanged,
      });
    }

    const currentStreak = await getUserCurrentStreak(
      supabase,
      user.id,
      timezone,
    );

    return NextResponse.json({ task: updated, nextTask: null, currentStreak });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected server error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function DELETE(_request: Request, context: RouteContext) {
  try {
    const { id } = await context.params;
    if (!UUID_REGEX.test(id)) {
      return NextResponse.json({ error: "Invalid task ID." }, { status: 400 });
    }

    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { data: existing, error: fetchError } = await supabase
      .from("tasks")
      .select("id, scheduled_at")
      .eq("id", id)
      .eq("user_id", user.id)
      .maybeSingle<{ id: string; scheduled_at: string }>();

    if (fetchError) {
      return NextResponse.json(
        { error: "Failed to load task." },
        { status: 500 },
      );
    }

    if (!existing) {
      return NextResponse.json({ error: "Task not found." }, { status: 404 });
    }

    const timezone = await getUserTimezone(supabase, user.id);

    await cancelUnsentReminders(id);

    const { error: deleteError } = await supabase
      .from("tasks")
      .delete()
      .eq("id", id)
      .eq("user_id", user.id);

    if (deleteError) {
      return NextResponse.json(
        { error: deleteError.message },
        { status: 500 },
      );
    }

    const localDate = getLocalDateFromUtcIso(
      existing.scheduled_at,
      timezone,
    );
    await recalculateDailyStats(supabase, user.id, localDate, timezone);
    const currentStreak = await getUserCurrentStreak(
      supabase,
      user.id,
      timezone,
    );

    return NextResponse.json({ deleted: true, id, currentStreak });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected server error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
