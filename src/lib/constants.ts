/** Minimum completed tasks in a user's timezone day to count toward streak */
export const MIN_TASKS_FOR_STREAK = 1;

/** Alias kept for clarity across modules */
export const STREAK_MIN_COMPLETED_TASKS = MIN_TASKS_FOR_STREAK;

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
