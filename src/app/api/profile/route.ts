import { NextResponse } from "next/server";
import {
  DEFAULT_REMINDER_OFFSETS_MINUTES,
  DEFAULT_TIMEZONE,
} from "@/lib/constants";
import { syncUserPendingTaskReminders } from "@/lib/reminders/sync";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isValidTimezone } from "@/lib/timezone";
import { profilePreferencesSchema } from "@/lib/validations/profile";
import type { Profile } from "@/types/database";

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

    const { data: existing, error: fetchError } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle<Profile>();

    if (fetchError) {
      return NextResponse.json(
        { error: "Failed to load profile." },
        { status: 500 },
      );
    }

    if (existing) {
      return NextResponse.json({ profile: existing });
    }

    const fallbackName =
      typeof user.user_metadata?.name === "string"
        ? user.user_metadata.name
        : "";
    const fallbackTimezone =
      typeof user.user_metadata?.timezone === "string" &&
      isValidTimezone(user.user_metadata.timezone)
        ? user.user_metadata.timezone
        : DEFAULT_TIMEZONE;

    const { data: created, error: insertError } = await supabase
      .from("profiles")
      .insert({
        id: user.id,
        name: fallbackName,
        email: user.email ?? "",
        timezone: fallbackTimezone,
        reminder_offsets_minutes: [...DEFAULT_REMINDER_OFFSETS_MINUTES],
        remind_at_start: false,
      })
      .select("*")
      .single<Profile>();

    if (insertError) {
      return NextResponse.json(
        { error: "Failed to initialize profile." },
        { status: 500 },
      );
    }

    return NextResponse.json({ profile: created });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected server error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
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

    const parsed = profilePreferencesSchema.safeParse(rawBody);
    if (!parsed.success) {
      const firstIssue = parsed.error.issues[0];
      return NextResponse.json(
        {
          error: firstIssue?.message ?? "Invalid profile preferences.",
          issues: parsed.error.issues,
        },
        { status: 400 },
      );
    }

    const sortedOffsets = [...parsed.data.reminder_offsets_minutes].sort(
      (a, b) => b - a,
    );

    const { data: updated, error: updateError } = await supabase
      .from("profiles")
      .update({
        name: parsed.data.name,
        timezone: parsed.data.timezone,
        reminder_email_enabled: parsed.data.reminder_email_enabled,
        reminder_offsets_minutes: sortedOffsets,
        remind_at_start: parsed.data.remind_at_start,
        follow_up_reminder_enabled: parsed.data.follow_up_reminder_enabled,
        ...(parsed.data.reminder_channel !== undefined
          ? { reminder_channel: parsed.data.reminder_channel }
          : {}),
      })
      .eq("id", user.id)
      .select("*")
      .single<Profile>();

    if (updateError || !updated) {
      return NextResponse.json(
        { error: "Failed to save profile preferences." },
        { status: 500 },
      );
    }

    await syncUserPendingTaskReminders(user.id, {
      offsetsMinutes: updated.reminder_offsets_minutes,
      remindAtStart: updated.remind_at_start,
      followUpEnabled: updated.follow_up_reminder_enabled,
    });

    return NextResponse.json({ profile: updated });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected server error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
