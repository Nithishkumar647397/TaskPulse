import type { SupabaseClient } from "@supabase/supabase-js";
import { computeDailyStreaks, type DailyStatEntry } from "@/lib/stats/streaks";
import { getDashboardBoundsUtc, normalizeTimezone } from "@/lib/timezone";
import type { Task } from "@/types/database";

export interface UserTaskPreferences {
  timezone: string;
  followUpReminderEnabled: boolean;
}

export async function getUserTaskPreferences(
  supabase: SupabaseClient,
  userId: string,
): Promise<UserTaskPreferences> {
  const { data } = await supabase
    .from("profiles")
    .select("timezone, follow_up_reminder_enabled")
    .eq("id", userId)
    .maybeSingle<{ timezone: string; follow_up_reminder_enabled: boolean }>();

  return {
    timezone: normalizeTimezone(data?.timezone),
    followUpReminderEnabled: Boolean(data?.follow_up_reminder_enabled),
  };
}

export async function getUserTimezone(
  supabase: SupabaseClient,
  userId: string,
): Promise<string> {
  const prefs = await getUserTaskPreferences(supabase, userId);
  return prefs.timezone;
}

export async function getUserCurrentStreak(
  supabase: SupabaseClient,
  userId: string,
  timezone: string,
): Promise<number> {
  const { data, error } = await supabase
    .from("daily_stats")
    .select("date, total_tasks, completed_tasks, completed_on_time_count")
    .eq("user_id", userId);

  if (error) {
    throw new Error(`Failed to fetch streak stats: ${error.message}`);
  }

  return computeDailyStreaks(
    (data ?? []) as DailyStatEntry[],
    timezone,
  ).currentStreak;
}

export async function getDashboardTasks(
  supabase: SupabaseClient,
  userId: string,
  timezone: string,
): Promise<Task[]> {
  const { todayStartUtcIso, upcomingEndUtcIso } =
    getDashboardBoundsUtc(timezone);

  const { data, error } = await supabase
    .from("tasks")
    .select("*")
    .eq("user_id", userId)
    .or(
      `and(status.eq.pending,scheduled_at.lt.${upcomingEndUtcIso}),and(scheduled_at.gte.${todayStartUtcIso},scheduled_at.lt.${upcomingEndUtcIso})`,
    )
    .order("scheduled_at", { ascending: true });

  if (error) {
    throw new Error(`Failed to fetch tasks: ${error.message}`);
  }

  return (data ?? []) as Task[];
}
