import type { SupabaseClient } from "@supabase/supabase-js";
import { DateTime } from "luxon";
import { getLocalDayBoundsUtc, normalizeTimezone } from "@/lib/timezone";
import type { Task } from "@/types/database";

export const COMPLETED_PAGE_SIZE = 20;

export interface CompletedTasksQueryParams {
  userId: string;
  timezone: string;
  page?: number;
  fromDate?: string;
  toDate?: string;
  search?: string;
}

export interface CompletedTasksPageResult {
  tasks: Task[];
  totalCount: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

function isValidYyyyMmDd(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  return DateTime.fromISO(value, { zone: "utc" }).isValid;
}

function escapeIlikePattern(raw: string): string {
  return raw.replaceAll("\\", "\\\\").replaceAll("%", "\\%").replaceAll("_", "\\_");
}

export async function getCompletedTasksPage(
  supabase: SupabaseClient,
  params: CompletedTasksQueryParams,
): Promise<CompletedTasksPageResult> {
  const safeTz = normalizeTimezone(params.timezone);
  const page = Math.max(1, Math.floor(params.page ?? 1));
  const fromIdx = (page - 1) * COMPLETED_PAGE_SIZE;
  const toIdx = fromIdx + COMPLETED_PAGE_SIZE - 1;

  let query = supabase
    .from("tasks")
    .select("*", { count: "exact" })
    .eq("user_id", params.userId)
    .eq("status", "done");

  if (params.fromDate && isValidYyyyMmDd(params.fromDate)) {
    const { startUtcIso } = getLocalDayBoundsUtc(params.fromDate, safeTz);
    query = query.gte("completed_at", startUtcIso);
  }

  if (params.toDate && isValidYyyyMmDd(params.toDate)) {
    const { endUtcIso } = getLocalDayBoundsUtc(params.toDate, safeTz);
    query = query.lt("completed_at", endUtcIso);
  }

  const trimmedSearch = params.search?.trim() ?? "";
  if (trimmedSearch.length > 0) {
    query = query.ilike("title", `%${escapeIlikePattern(trimmedSearch)}%`);
  }

  const { data, count, error } = await query
    .order("completed_at", { ascending: false, nullsFirst: false })
    .order("scheduled_at", { ascending: false })
    .range(fromIdx, toIdx);

  if (error) {
    throw new Error(`Failed to fetch completed tasks: ${error.message}`);
  }

  const totalCount = count ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalCount / COMPLETED_PAGE_SIZE));

  return {
    tasks: (data ?? []) as Task[],
    totalCount,
    page,
    pageSize: COMPLETED_PAGE_SIZE,
    totalPages,
  };
}

export interface TimingDelta {
  label: string;
  tone: "early" | "ontime" | "late";
}

export function formatCompletionTiming(
  scheduledAtIso: string,
  completedAtIso: string | null,
): TimingDelta {
  if (!completedAtIso) {
    return { label: "Completed", tone: "ontime" };
  }

  const scheduled = DateTime.fromISO(scheduledAtIso, { zone: "utc" });
  const completed = DateTime.fromISO(completedAtIso, { zone: "utc" });

  if (!scheduled.isValid || !completed.isValid) {
    return { label: "Completed", tone: "ontime" };
  }

  const diffMinutes = Math.round(completed.diff(scheduled, "minutes").minutes);
  if (Math.abs(diffMinutes) <= 1) {
    return { label: "On time", tone: "ontime" };
  }

  const absMinutes = Math.abs(diffMinutes);
  const days = Math.floor(absMinutes / (24 * 60));
  const hours = Math.floor((absMinutes % (24 * 60)) / 60);
  const mins = absMinutes % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (mins > 0 && days === 0) parts.push(`${mins}m`);

  const durationText = parts.join(" ") || "1m";

  if (diffMinutes < 0) {
    return { label: `${durationText} early`, tone: "early" };
  }
  return { label: `${durationText} late`, tone: "late" };
}
