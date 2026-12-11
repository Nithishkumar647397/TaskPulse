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
