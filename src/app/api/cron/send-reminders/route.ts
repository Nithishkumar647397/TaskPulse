import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getResendConfig, sendReminderEmail } from "@/lib/email/resend";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import type { Reminder } from "@/types/database";

const BATCH_LIMIT = 50;

function extractProvidedSecret(request: Request): string {
  const headerSecret = request.headers.get("x-cron-secret")?.trim();
  if (headerSecret) return headerSecret;

  const authHeader = request.headers.get("authorization")?.trim() ?? "";
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    return authHeader.slice(7).trim();
  }

  return "";
}

function constantTimeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
}

interface TaskSummaryRow {
  id: string;
  title: string;
  scheduled_at: string;
  status: string;
}

interface ProfileSummaryRow {
  id: string;
  email: string;
  timezone: string;
  reminder_email_enabled: boolean;
}

export async function GET(request: Request) {
  return POST(request);
}

export async function POST(request: Request) {
  const expectedSecret = process.env.CRON_SECRET?.trim() ?? "";
  if (!expectedSecret) {
    return NextResponse.json(
      { error: "CRON_SECRET is not configured on the server." },
      { status: 500 },
    );
  }

  const providedSecret = extractProvidedSecret(request);
  if (!providedSecret || !constantTimeEquals(providedSecret, expectedSecret)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const resendConfig = getResendConfig();
  if (!resendConfig.configured) {
    return NextResponse.json(
      {
        error:
          "RESEND_API_KEY or RESEND_FROM_EMAIL is not configured in .env.local.",
      },
      { status: 500 },
    );
  }

  try {
    const supabaseAdmin = createSupabaseAdminClient();

    // Atomically claims up to 50 due reminders (UPDATE ... SET sent = true ... RETURNING *)
    // via claim_due_reminders so overlapping cron runs cannot send duplicates.
    const { data: claimedData, error: claimError } = await supabaseAdmin.rpc(
      "claim_due_reminders",
      { batch_limit: BATCH_LIMIT },
    );

    if (claimError) {
      return NextResponse.json(
        { error: `Failed to claim reminders: ${claimError.message}` },
        { status: 500 },
      );
    }

    const claimed = (claimedData ?? []) as Reminder[];
    if (claimed.length === 0) {
      return NextResponse.json({
        claimed: 0,
        sent: 0,
        failed: 0,
      });
    }

    const taskIds = Array.from(new Set(claimed.map((r) => r.task_id)));
    const userIds = Array.from(new Set(claimed.map((r) => r.user_id)));

    const [{ data: tasksData }, { data: profilesData }] = await Promise.all([
      supabaseAdmin
        .from("tasks")
        .select("id, title, scheduled_at, status")
        .in("id", taskIds),
      supabaseAdmin
        .from("profiles")
        .select("id, email, timezone, reminder_email_enabled")
        .in("id", userIds),
    ]);

    const taskMap = new Map(
      ((tasksData ?? []) as TaskSummaryRow[]).map((t) => [t.id, t]),
    );
    const profileMap = new Map(
      ((profilesData ?? []) as ProfileSummaryRow[]).map((p) => [p.id, p]),
    );

    let sentCount = 0;
    let failedCount = 0;
    const errorSummaries: string[] = [];

    for (const reminder of claimed) {
      const task = taskMap.get(reminder.task_id);
      const profile = profileMap.get(reminder.user_id);

      if (!task || !profile || !profile.email) {
        failedCount += 1;
        await supabaseAdmin
          .from("reminders")
          .update({ sent: false, sent_at: null })
          .eq("id", reminder.id);
        errorSummaries.push(`Missing task/profile for reminder ${reminder.id}`);
        continue;
      }

      try {
        await sendReminderEmail({
          to: profile.email,
          taskTitle: task.title,
          scheduledAtIso: task.scheduled_at,
          timezone: profile.timezone,
          token: reminder.token,
          kind: reminder.kind,
        });
        sentCount += 1;
      } catch (err) {
        failedCount += 1;
        const message =
          err instanceof Error ? err.message : "Email send failed";
        console.error(
          `[cron/send-reminders] Failed reminder=${reminder.id} task=${reminder.task_id}: ${message}`,
        );
        errorSummaries.push(`Reminder ${reminder.id}: ${message}`);

        await supabaseAdmin
          .from("reminders")
          .update({ sent: false, sent_at: null })
          .eq("id", reminder.id);
      }
    }

    return NextResponse.json({
      claimed: claimed.length,
      sent: sentCount,
      failed: failedCount,
      ...(errorSummaries.length > 0 ? { errors: errorSummaries } : {}),
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected cron error.";
    console.error(`[cron/send-reminders] Unexpected failure: ${message}`);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
