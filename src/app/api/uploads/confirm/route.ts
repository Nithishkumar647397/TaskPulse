import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createTasksWithLifecycle } from "@/lib/tasks/create";
import {
  getUserTaskPreferences,
  toReminderPreferences,
} from "@/lib/tasks/queries";
import { sweepExpiredTempFiles } from "@/lib/uploads/temp-file";
import { confirmUploadSchema } from "@/lib/validations/upload";
import type { UploadRecord } from "@/types/database";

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

    const parsed = confirmUploadSchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error:
            firstIssue?.message ??
            "Please fix invalid or incomplete rows before confirming.",
          issues: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    const { data: uploadRecord, error: fetchUploadError } = await supabase
      .from("uploads")
      .select("*")
      .eq("id", parsed.data.uploadId)
      .eq("user_id", user.id)
      .maybeSingle<UploadRecord>();

    if (fetchUploadError || !uploadRecord) {
      return NextResponse.json(
        { error: "Upload session not found." },
        { status: 404 },
      );
    }

    if (uploadRecord.status === "confirmed") {
      return NextResponse.json(
        { error: "This upload has already been confirmed." },
        { status: 409 },
      );
    }

    if (uploadRecord.status === "cancelled") {
      return NextResponse.json(
        { error: "This upload was cancelled. Please upload again." },
        { status: 409 },
      );
    }

    const prefs = await getUserTaskPreferences(supabase, user.id);

    const createdTasks = await createTasksWithLifecycle({
      supabase,
      userId: user.id,
      timezone: prefs.timezone,
      reminderPreferences: toReminderPreferences(prefs),
      items: parsed.data.tasks,
      source: "upload",
      uploadId: uploadRecord.id,
    });

    const { error: updateUploadError } = await supabase
      .from("uploads")
      .update({
        status: "confirmed",
        tasks_created: createdTasks.length,
      })
      .eq("id", uploadRecord.id)
      .eq("user_id", user.id);

    if (updateUploadError) {
      return NextResponse.json(
        { error: "Tasks were created, but failed to update upload status." },
        { status: 500 },
      );
    }

    await sweepExpiredTempFiles();

    return NextResponse.json(
      {
        createdCount: createdTasks.length,
        uploadId: uploadRecord.id,
      },
      { status: 201 },
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Could not save confirmed tasks.";
    console.error(`[api/uploads/confirm] Error: ${message}`);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
