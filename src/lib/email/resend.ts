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
  offsetMinutes: number | null;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function formatLeadShort(offsetMinutes: number | null): string {
  if (offsetMinutes === null || offsetMinutes <= 0) return "soon";
  if (offsetMinutes === 1440) return "1 day";
  return `${offsetMinutes} min`;
}

function formatLeadLong(offsetMinutes: number | null): string {
  if (offsetMinutes === null || offsetMinutes <= 0) return "starting soon";
  if (offsetMinutes === 1440) return "1 day";
  return `${offsetMinutes} ${offsetMinutes === 1 ? "minute" : "minutes"}`;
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
  offsetMinutes,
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

  let subject: string;
  let badgeText: string;
  let badgeColor: string;
  let countdownText: string;

  if (kind === "followup") {
    subject = `Still pending: ${taskTitle}`;
    badgeText = "Still pending";
    badgeColor = "#d97706";
    countdownText = "Scheduled 2 hours ago — still pending.";
  } else if (kind === "start") {
    subject = `Starting now: ${taskTitle}`;
    badgeText = "Starting now";
    badgeColor = "#4f46e5";
    countdownText = "This task is starting now.";
  } else {
    const shortLead = formatLeadShort(offsetMinutes);
    const longLead = formatLeadLong(offsetMinutes);
    subject = `Starts in ${shortLead}: ${taskTitle}`;
    badgeText = `Starts in ${shortLead}`;
    badgeColor = "#4f46e5";
    countdownText = `Starts in ${longLead}.`;
  }

  const safeTitle = escapeHtml(taskTitle);
  const safeTime = escapeHtml(formattedTime);
  const safeCountdown = escapeHtml(countdownText);
  const safeUrl = escapeHtml(completeUrl);

  const html = `<!doctype html>
<html lang="en">
  <body style="margin:0;padding:24px;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#0f172a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
      <tr>
        <td style="padding:24px 28px;">
          <p style="margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:0.06em;text-transform:uppercase;color:${badgeColor};">
            ${escapeHtml(badgeText)}
          </p>
          <h1 style="margin:0 0 10px;font-size:20px;line-height:1.35;color:#0f172a;">
            ${safeTitle}
          </h1>
          <p style="margin:0 0 6px;font-size:14px;color:#475569;">
            Scheduled for <strong>${safeTime}</strong>
          </p>
          <p style="margin:0 0 24px;font-size:14px;color:#64748b;">
            ${safeCountdown}
          </p>
          <a href="${safeUrl}" style="display:inline-block;background-color:#4f46e5;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:12px 22px;border-radius:8px;">
            Mark as complete
          </a>
        </td>
      </tr>
      <tr>
        <td style="padding:14px 28px;background-color:#f8fafc;border-top:1px solid #e2e8f0;font-size:12px;color:#64748b;">
          TaskPulse &middot; Opening the link shows a confirmation page; click the button there to mark the task complete.
        </td>
      </tr>
    </table>
  </body>
</html>`;

  const text = [
    `${badgeText.toUpperCase()}: ${taskTitle}`,
    `Scheduled for: ${formattedTime}`,
    countdownText,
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
