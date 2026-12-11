import { DateTime } from "luxon";
import { Resend } from "resend";
import { getAppUrl } from "@/lib/env";
import { normalizeTimezone } from "@/lib/timezone";
import type { ReminderKind } from "@/types/database";

interface SendReminderEmailParams {
  to: string;
  taskTitle: string;
  scheduledAtIso: string;
  timezone: string;
  token: string;
  kind: ReminderKind;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function getResendConfig(): {
  apiKey: string;
  fromEmail: string;
  configured: boolean;
} {
  const apiKey = process.env.RESEND_API_KEY?.trim() ?? "";
  const fromEmail = process.env.RESEND_FROM_EMAIL?.trim() ?? "";
  return {
    apiKey,
    fromEmail,
    configured: apiKey.length > 0 && fromEmail.length > 0,
  };
}

export async function sendReminderEmail({
  to,
  taskTitle,
  scheduledAtIso,
  timezone,
  token,
  kind,
}: SendReminderEmailParams): Promise<void> {
  const { apiKey, fromEmail, configured } = getResendConfig();
  if (!configured) {
    throw new Error(
      "RESEND_API_KEY or RESEND_FROM_EMAIL is missing in environment.",
    );
  }

  const resend = new Resend(apiKey);
  const safeTz = normalizeTimezone(timezone);
  const localDt = DateTime.fromISO(scheduledAtIso, { zone: "utc" }).setZone(
    safeTz,
  );
  const formattedTime = localDt.toFormat("ccc, LLL d 'at' h:mm a ZZZZ");

  const completeUrl = `${getAppUrl()}/complete/${encodeURIComponent(token)}`;
  const isFollowUp = kind === "follow_up";

  const subject = isFollowUp
    ? `Still pending: ${taskTitle}`
    : `Reminder: ${taskTitle}`;

  const heading = isFollowUp ? "Still pending" : "Task reminder";
  const lead = isFollowUp
    ? "This task is still pending 2 hours after its scheduled time."
    : "Here is your scheduled TaskPulse reminder.";

  const safeTitle = escapeHtml(taskTitle);
  const safeTime = escapeHtml(formattedTime);
  const safeUrl = escapeHtml(completeUrl);

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
      <tr>
        <td style="padding:24px 28px;">
          <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${isFollowUp ? "#d97706" : "#4f46e5"};">
            ${heading}
          </p>
          <h1 style="margin:0 0 10px;font-size:20px;line-height:1.35;color:#0f172a;">
            ${safeTitle}
          </h1>
          <p style="margin:0 0 6px;font-size:14px;color:#475569;">
            Scheduled for <strong>${safeTime}</strong>
          </p>
          <p style="margin:0 0 24px;font-size:14px;color:#64748b;">
            ${lead}
          </p>
          <a href="${safeUrl}" style="display:inline-block;background-color:#4f46e5;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 22px;border-radius:8px;">
            Mark as complete
          </a>
        </td>
      </tr>
      <tr>
        <td style="padding:14px 28px;background-color:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">
          TaskPulse &middot; Clicking the link opens a confirmation page where you can mark this task done.
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    `${heading.toUpperCase()}: ${taskTitle}`,
    `Scheduled for: ${formattedTime}`,
    "",
    lead,
    "",
    `Mark as complete: ${completeUrl}`,
  ].join("\n");

  const { error } = await resend.emails.send({
    from: fromEmail,
    to,
    subject,
    html,
    text,
  });

  if (error) {
    throw new Error(error.message || "Resend failed to send email.");
  }
}
