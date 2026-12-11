import { DateTime } from "luxon";
import { DEFAULT_TIMEZONE } from "@/lib/constants";
import type { TaskRecurrence } from "@/types/database";

const FALLBACK_TIMEZONES = [
  "Asia/Kolkata",
  "UTC",
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Los_Angeles",
  "Europe/London",
  "Europe/Berlin",
  "Europe/Paris",
  "Asia/Dubai",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Australia/Sydney",
] as const;

export function getSupportedTimezones(): string[] {
  if (typeof Intl !== "undefined" && typeof Intl.supportedValuesOf === "function") {
    try {
      const zones = Intl.supportedValuesOf("timeZone");
      if (zones.length > 0) {
        return zones;
      }
    } catch {
      // Fallback below
    }
  }
  return [...FALLBACK_TIMEZONES];
}

export function isValidTimezone(tz: string): boolean {
  if (!tz) return false;
  return DateTime.now().setZone(tz).isValid;
}

export function normalizeTimezone(tz: string | null | undefined): string {
  if (tz && isValidTimezone(tz)) {
    return tz;
  }
  return DEFAULT_TIMEZONE;
}

export function getTodayLocalDate(timezone: string): string {
  const safeTz = normalizeTimezone(timezone);
  return DateTime.now().setZone(safeTz).toISODate() ?? "1970-01-01";
}

export function getLocalDateFromUtcIso(
  isoString: string,
  timezone: string,
): string {
  const safeTz = normalizeTimezone(timezone);
  return (
    DateTime.fromISO(isoString, { zone: "utc" }).setZone(safeTz).toISODate() ??
    "1970-01-01"
  );
}

export function getLocalTimeFromUtcIso(
  isoString: string,
  timezone: string,
): string {
  const safeTz = normalizeTimezone(timezone);
  return DateTime.fromISO(isoString, { zone: "utc" })
    .setZone(safeTz)
    .toFormat("HH:mm");
}

export function formatTimeInTimezone(
  isoString: string,
  timezone: string,
): string {
  const safeTz = normalizeTimezone(timezone);
  return DateTime.fromISO(isoString, { zone: "utc" })
    .setZone(safeTz)
    .toLocaleString(DateTime.TIME_SIMPLE);
}

export function formatDateLabelInTimezone(
  localDate: string,
  timezone: string,
): string {
  const safeTz = normalizeTimezone(timezone);
  const dt = DateTime.fromISO(localDate, { zone: safeTz });
  const today = DateTime.now().setZone(safeTz).startOf("day");
  const diffDays = Math.round(dt.startOf("day").diff(today, "days").days);

  if (diffDays === 0) return `Today · ${dt.toFormat("ccc, LLL d")}`;
  if (diffDays === 1) return `Tomorrow · ${dt.toFormat("ccc, LLL d")}`;
  return dt.toFormat("cccc, LLL d");
}

export function localDateTimeToUtcIso(
  dateStr: string,
  timeStr: string,
  timezone: string,
): string {
  const safeTz = normalizeTimezone(timezone);
  const dt = DateTime.fromISO(`${dateStr}T${timeStr}`, { zone: safeTz });
  if (!dt.isValid) {
    throw new Error("Invalid date or time for selected timezone.");
  }
  const iso = dt.toUTC().toISO();
  if (!iso) {
    throw new Error("Could not convert local date/time to UTC.");
  }
  return iso;
}

export function getLocalDayBoundsUtc(
  localDate: string,
  timezone: string,
): { startUtcIso: string; endUtcIso: string } {
  const safeTz = normalizeTimezone(timezone);
  const start = DateTime.fromISO(localDate, { zone: safeTz }).startOf("day");
  if (!start.isValid) {
    throw new Error("Invalid local date.");
  }
  const end = start.plus({ days: 1 });
  return {
    startUtcIso: start.toUTC().toISO() ?? "",
    endUtcIso: end.toUTC().toISO() ?? "",
  };
}

export function getDashboardBoundsUtc(timezone: string): {
  nowUtcIso: string;
  todayLocalDate: string;
  tomorrowLocalDate: string;
  upcomingEndLocalDate: string;
  todayStartUtcIso: string;
  upcomingEndUtcIso: string;
} {
  const safeTz = normalizeTimezone(timezone);
  const nowLocal = DateTime.now().setZone(safeTz);
  const todayStart = nowLocal.startOf("day");

  return {
    nowUtcIso: DateTime.utc().toISO() ?? "",
    todayLocalDate: todayStart.toISODate() ?? "1970-01-01",
    tomorrowLocalDate: todayStart.plus({ days: 1 }).toISODate() ?? "1970-01-02",
    upcomingEndLocalDate:
      todayStart.plus({ days: 7 }).toISODate() ?? "1970-01-08",
    todayStartUtcIso: todayStart.toUTC().toISO() ?? "",
    upcomingEndUtcIso: todayStart.plus({ days: 8 }).toUTC().toISO() ?? "",
  };
}

export function computeNextOccurrenceUtc(
  scheduledAtUtcIso: string,
  recurrence: Exclude<TaskRecurrence, "none">,
  timezone: string,
): string {
  const safeTz = normalizeTimezone(timezone);
  const localDt = DateTime.fromISO(scheduledAtUtcIso, { zone: "utc" }).setZone(
    safeTz,
  );
  const nextDt =
    recurrence === "daily"
      ? localDt.plus({ days: 1 })
      : localDt.plus({ weeks: 1 });
  const iso = nextDt.toUTC().toISO();
  if (!iso) {
    throw new Error("Could not calculate next recurring occurrence.");
  }
  return iso;
}

/**
 * Returns true if completed_at falls on or before the end of the task's scheduled
 * local calendar date (23:59:59.999) in the user's timezone.
 */
export function isCompletedOnTime(
  scheduledAtUtcIso: string,
  completedAtUtcIso: string | null,
  timezone: string,
): boolean {
  if (!completedAtUtcIso) return false;
  const safeTz = normalizeTimezone(timezone);
  const scheduledEndOfDay = DateTime.fromISO(scheduledAtUtcIso, {
    zone: "utc",
  })
    .setZone(safeTz)
    .endOf("day");
  const completedLocal = DateTime.fromISO(completedAtUtcIso, {
    zone: "utc",
  }).setZone(safeTz);

  if (!scheduledEndOfDay.isValid || !completedLocal.isValid) {
    return false;
  }

  return completedLocal <= scheduledEndOfDay;
}
