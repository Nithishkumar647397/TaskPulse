import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createTasksWithLifecycle } from "@/lib/tasks/create";
import {
  getDashboardTasks,
  getUserCurrentStreak,
  getUserTaskPreferences,
  getUserTimezone,
} from "@/lib/tasks/queries";
import { createTaskSchema } from "@/lib/validations/task";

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

    const [created] = await createTasksWithLifecycle({
      supabase,
      userId: user.id,
      timezone,
      followUpEnabled: followUpReminderEnabled,
      items: [parsed.data],
      source: "manual",
    });

    const currentStreak = await getUserCurrentStreak(
      supabase,
      user.id,
      timezone,
    );

    return NextResponse.json({ task: created, currentStreak }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected server error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
