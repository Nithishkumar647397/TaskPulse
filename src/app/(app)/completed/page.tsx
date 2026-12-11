import { CompletedClient } from "@/components/completed/CompletedClient";
import { Alert } from "@/components/ui/Alert";
import { DEFAULT_TIMEZONE } from "@/lib/constants";
import { getAuthenticatedProfile } from "@/lib/profile";
import {
  getCompletedTasksPage,
  type CompletedTasksPageResult,
} from "@/lib/stats/completed";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export default async function CompletedPage() {
  const authResult = await getAuthenticatedProfile();
  if (!authResult) {
    return null;
  }

  const timezone = authResult.profile?.timezone ?? DEFAULT_TIMEZONE;
  let initialData: CompletedTasksPageResult | null = null;
  let loadError: string | null = authResult.error;

  if (!loadError) {
    try {
      const supabase = await createSupabaseServerClient();
      initialData = await getCompletedTasksPage(supabase, {
        userId: authResult.userId,
        timezone,
        page: 1,
      });
    } catch (err) {
      loadError =
        err instanceof Error ? err.message : "Could not load completed tasks.";
    }
  }

  if (loadError || !initialData) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Completed Tasks
        </h1>
        <Alert variant="error" title="Error loading history">
          {loadError ?? "Could not load completed tasks."}
        </Alert>
      </div>
    );
  }

  return <CompletedClient initialData={initialData} timezone={timezone} />;
}
