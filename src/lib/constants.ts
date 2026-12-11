/** Required on-time completion ratio for a local day to qualify toward daily streak */
export const DAILY_COMPLETION_THRESHOLD = 1.0;

/** Required on-time completion ratio for a Mon-Sun week to qualify toward weekly streak */
export const WEEKLY_COMPLETION_THRESHOLD = 0.8;

/** Default IANA timezone for new profiles */
export const DEFAULT_TIMEZONE = "Asia/Kolkata";

/** Maximum upload size in bytes (10 MB) */
export const MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024;

/** Follow-up reminder delay in hours */
export const FOLLOW_UP_REMINDER_DELAY_HOURS = 2;

/** Default reminder lead times (minutes before scheduled_at) */
export const DEFAULT_REMINDER_OFFSETS_MINUTES = [30, 10] as const;

/** Allowed reminder lead-time presets shown on Profile */
export const REMINDER_OFFSET_PRESETS = [
  { minutes: 5, label: "5 min before" },
  { minutes: 10, label: "10 min before" },
  { minutes: 15, label: "15 min before" },
  { minutes: 30, label: "30 min before" },
  { minutes: 60, label: "60 min before" },
  { minutes: 1440, label: "1 day before" },
] as const;

/** Maximum reminders allowed per task in total */
export const MAX_REMINDERS_PER_TASK = 4;

/** Routes that require an authenticated user session */
export const PROTECTED_ROUTES = [
  "/dashboard",
  "/upload",
  "/completed",
  "/tracker",
  "/coach",
  "/profile",
] as const;

/** Auth routes where already-signed-in users are redirected into the app */
export const AUTH_ROUTES = ["/login", "/signup"] as const;
