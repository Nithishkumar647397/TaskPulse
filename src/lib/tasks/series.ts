import type { SupabaseClient } from "@supabase/supabase-js";
import type { TaskRecurrence } from "@/types/database";

export function normalizeSeriesTitle(title: string): string {
  return title.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * Finds or creates a recurring task_series row for (user_id, title_normalized, recurrence).
 * Returns null for one-off ('none') tasks.
 */
export async function findOrCreateTaskSeries(
  supabase: SupabaseClient,
  userId: string,
  title: string,
  recurrence: TaskRecurrence,
): Promise<string | null> {
  if (recurrence === "none") {
    return null;
  }

  const titleNormalized = normalizeSeriesTitle(title);
  if (!titleNormalized) {
    return null;
  }

  const { data: existing, error: selectError } = await supabase
    .from("task_series")
    .select("id")
    .eq("user_id", userId)
    .eq("title_normalized", titleNormalized)
    .eq("recurrence", recurrence)
    .maybeSingle<{ id: string }>();

  if (selectError) {
    throw new Error(`Failed to look up task series: ${selectError.message}`);
  }

  if (existing) {
    return existing.id;
  }

  const { data: inserted, error: insertError } = await supabase
    .from("task_series")
    .insert({
      user_id: userId,
      title_normalized: titleNormalized,
      recurrence,
    })
    .select("id")
    .single<{ id: string }>();

  if (insertError) {
    if (insertError.code === "23505") {
      const { data: retried, error: retryError } = await supabase
        .from("task_series")
        .select("id")
        .eq("user_id", userId)
        .eq("title_normalized", titleNormalized)
        .eq("recurrence", recurrence)
        .single<{ id: string }>();

      if (retryError || !retried) {
        throw new Error(
          `Failed to resolve concurrent task series: ${retryError?.message ?? "unknown"}`,
        );
      }
      return retried.id;
    }

    throw new Error(`Failed to create task series: ${insertError.message}`);
  }

  return inserted.id;
}
