import { TrackerClient } from "@/components/tracker/TrackerClient";
import { Alert } from "@/components/ui/Alert";
import { DEFAULT_TIMEZONE } from "@/lib/constants";
import { getAuthenticatedProfile } from "@/lib/profile";
import { getTrackerSummary, type TrackerSummary } from "@/lib/stats/tracker";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function TrackerPage() {
  const authResult = await getAuthenticatedProfile();
  if (!authResult) {
    return null;
  }

  const timezone = authResult.profile?.timezone ?? DEFAULT_TIMEZONE;
  let summary: TrackerSummary | null = null;
  let loadError: string | null = authResult.error;

  if (!loadError) {
    try {
      const supabase = await createSupabaseServerClient();
      summary = await getTrackerSummary(supabase, authResult.userId, timezone);
    } catch (err) {
      loadError =
        err instanceof Error ? err.message : "Could not load tracker metrics.";
    }
  }

  if (loadError || !summary) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Personal Tracker
        </h1>
        <Alert variant="error" title="Error loading tracker">
          {loadError ?? "Could not load tracker metrics."}
        </Alert>
      </div>
    );
  }

  return <TrackerClient summary={summary} />;
}
