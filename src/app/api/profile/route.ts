import { NextResponse } from "next/server";
import { DEFAULT_TIMEZONE } from "@/lib/constants";
import { syncUserFollowUpPreference } from "@/lib/reminders/sync";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isValidTimezone } from "@/lib/timezone";
import type { Profile } from "@/types/database";

interface UpdateProfileBody {
  name?: unknown;
  timezone?: unknown;
  reminder_email_enabled?: unknown;
  follow_up_reminder_enabled?: unknown;
}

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
      typeof user.user_metadata?.name === "string" ? user.user_metadata.name : "";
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

    let body: UpdateProfileBody;
    try {
      body = (await request.json()) as UpdateProfileBody;
    } catch {
      return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
    }

    if (typeof body.name !== "string" || body.name.trim().length === 0) {
      return NextResponse.json(
        { error: "Name is required." },
        { status: 400 },
      );
    }

    if (body.name.trim().length > 100) {
      return NextResponse.json(
        { error: "Name must be 100 characters or fewer." },
        { status: 400 },
      );
    }

    if (typeof body.timezone !== "string" || !isValidTimezone(body.timezone)) {
      return NextResponse.json(
        { error: "Please select a valid IANA timezone." },
        { status: 400 },
      );
    }

    if (
      typeof body.reminder_email_enabled !== "boolean" ||
      typeof body.follow_up_reminder_enabled !== "boolean"
    ) {
      return NextResponse.json(
        { error: "Reminder preference flags must be booleans." },
        { status: 400 },
      );
    }

    const { data: updated, error: updateError } = await supabase
      .from("profiles")
      .update({
        name: body.name.trim(),
        timezone: body.timezone,
        reminder_email_enabled: body.reminder_email_enabled,
        follow_up_reminder_enabled: body.follow_up_reminder_enabled,
      })
      .eq("id", user.id)
      .select("*")
      .single<Profile>();

    if (updateError) {
      return NextResponse.json(
        { error: "Failed to save profile preferences." },
        { status: 500 },
      );
    }

    await syncUserFollowUpPreference(
      user.id,
      updated.follow_up_reminder_enabled,
    );

    return NextResponse.json({ profile: updated });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected server error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
