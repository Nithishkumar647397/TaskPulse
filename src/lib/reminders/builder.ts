import { DateTime } from "luxon";
import {
  FOLLOW_UP_REMINDER_DELAY_HOURS,
  MAX_REMINDERS_PER_TASK,
} from "@/lib/constants";
import type { ReminderKind, TaskStatus } from "@/types/database";

export const TOKEN_EXPIRY_AFTER_SCHEDULE_HOURS = 48;
export const IMMEDIATE_FALLBACK_MIN_REMAINING_MINUTES = 2;

export interface SentReminderSummary {
  kind: ReminderKind;
  offset_minutes: number | null;
}

export interface BuildTaskRemindersInput {
  scheduledAtIso: string;
  nowIso?: string;
  offsetsMinutes: number[];
  remindAtStart: boolean;
  followUpEnabled: boolean;
  status: TaskStatus;
  existingSentReminders?: SentReminderSummary[];
}

export interface PlannedReminder {
  kind: ReminderKind;
  offsetMinutes: number | null;
  sendAtIso: string;
  tokenExpiresAtIso: string;
}

/**
 * Pure reminder planner (single source of truth for reminder timing).
 * - Creates lead reminders at scheduled_at minus each offset (skipping past send_at)
 * - If no lead reminder can still be sent and task is > 2 min in the future, creates 1 immediate reminder
 * - Never generates reminders for tasks whose scheduled_at is in the past
 * - Token expires 48 hours after scheduled_at
 * - Caps total reminders (sent + planned) at MAX_REMINDERS_PER_TASK (4)
 */
export function buildTaskRemindersPlan({
  scheduledAtIso,
  nowIso,
  offsetsMinutes,
  remindAtStart,
  followUpEnabled,
  status,
  existingSentReminders = [],
}: BuildTaskRemindersInput): PlannedReminder[] {
  if (status !== "pending") {
    return [];
  }

  const scheduledDt = DateTime.fromISO(scheduledAtIso, { zone: "utc" });
  const nowDt = nowIso
    ? DateTime.fromISO(nowIso, { zone: "utc" })
    : DateTime.utc();

  if (!scheduledDt.isValid || !nowDt.isValid || scheduledDt <= nowDt) {
    return [];
  }

  const tokenExpiresAtIso =
    scheduledDt
      .plus({ hours: TOKEN_EXPIRY_AFTER_SCHEDULE_HOURS })
      .toISO() ?? scheduledAtIso;

  const remainingBudget = Math.max(
    0,
    MAX_REMINDERS_PER_TASK - existingSentReminders.length,
  );
  if (remainingBudget === 0) {
    return [];
  }

  const normalizedOffsets = Array.from(
    new Set(
      offsetsMinutes.filter(
        (m) => Number.isInteger(m) && m >= 1 && m <= 1440,
      ),
    ),
  )
    .sort((a, b) => b - a)
    .slice(0, 3);

  const hasSentLead = existingSentReminders.some((r) => r.kind === "lead");
  const hasSentLeadOffset = (offset: number) =>
    existingSentReminders.some(
      (r) => r.kind === "lead" && r.offset_minutes === offset,
    );
  const hasSentStart = existingSentReminders.some((r) => r.kind === "start");
  const hasSentFollowUp = existingSentReminders.some(
    (r) => r.kind === "followup",
  );

  const planned: PlannedReminder[] = [];
  let usableLeadCount = 0;

  for (const offset of normalizedOffsets) {
    const sendAtDt = scheduledDt.minus({ minutes: offset });
    if (sendAtDt > nowDt) {
      usableLeadCount += 1;
      if (!hasSentLeadOffset(offset)) {
        planned.push({
          kind: "lead",
          offsetMinutes: offset,
          sendAtIso: sendAtDt.toISO() ?? scheduledAtIso,
          tokenExpiresAtIso,
        });
      }
    }
  }

  // Immediate fallback when no configured lead reminder can still be sent,
  // provided the task is still more than 2 minutes in the future.
  const minFallbackCutoff = nowDt.plus({
    minutes: IMMEDIATE_FALLBACK_MIN_REMAINING_MINUTES,
  });
  if (
    usableLeadCount === 0 &&
    normalizedOffsets.length > 0 &&
    scheduledDt > minFallbackCutoff &&
    !hasSentLead
  ) {
    const minutesUntilStart = Math.max(
      1,
      Math.floor(scheduledDt.diff(nowDt, "minutes").minutes),
    );
    planned.push({
      kind: "lead",
      offsetMinutes: minutesUntilStart,
      sendAtIso: nowDt.toISO() ?? scheduledAtIso,
      tokenExpiresAtIso,
    });
  }

  if (remindAtStart && scheduledDt > nowDt && !hasSentStart) {
    planned.push({
      kind: "start",
      offsetMinutes: 0,
      sendAtIso: scheduledDt.toISO() ?? scheduledAtIso,
      tokenExpiresAtIso,
    });
  }

  if (followUpEnabled && !hasSentFollowUp) {
    const followUpDt = scheduledDt.plus({
      hours: FOLLOW_UP_REMINDER_DELAY_HOURS,
    });
    if (followUpDt > nowDt) {
      planned.push({
        kind: "followup",
        offsetMinutes: null,
        sendAtIso: followUpDt.toISO() ?? scheduledAtIso,
        tokenExpiresAtIso,
      });
    }
  }

  return planned.slice(0, remainingBudget);
}
