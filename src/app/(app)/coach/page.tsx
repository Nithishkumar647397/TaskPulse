import { CoachClient } from "@/components/coach/CoachClient";
import { Alert } from "@/components/ui/Alert";
import { DEFAULT_TIMEZONE } from "@/lib/constants";
import { getOrGenerateCoachData, type CoachPageResult } from "@/lib/coach/coach";
import { getAuthenticatedProfile } from "@/lib/profile";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function CoachPage() {
  const authResult = await getAuthenticatedProfile();
  if (!authResult) {
    return null;
  }

  const timezone = authResult.profile?.timezone ?? DEFAULT_TIMEZONE;
  let initialData: CoachPageResult | null = null;
  let loadError: string | null = authResult.error;

  if (!loadError) {
    try {
      const supabase = await createSupabaseServerClient();
      initialData = await getOrGenerateCoachData(
        supabase,
        authResult.userId,
        timezone,
        { forceRefresh: false },
      );
    } catch (err) {
      loadError =
        err instanceof Error ? err.message : "Could not load AI Coach.";
    }
  }

  if (loadError || !initialData) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          AI Coach
        </h1>
        <Alert variant="error" title="AI Coach unavailable">
          {loadError ?? "Could not load AI Coach."}
        </Alert>
      </div>
    );
  }

  return <CoachClient initialData={initialData} />;
}
