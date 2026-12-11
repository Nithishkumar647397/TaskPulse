import { DashboardClient } from "@/components/dashboard/DashboardClient";
import { Alert } from "@/components/ui/Alert";
import { DEFAULT_TIMEZONE } from "@/lib/constants";
import { getAuthenticatedProfile } from "@/lib/profile";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getDashboardTasks, getUserCurrentStreak } from "@/lib/tasks/queries";
import type { Task } from "@/types/database";

export default async function DashboardPage() {
  const authResult = await getAuthenticatedProfile();
  if (!authResult) {
    return null;
  }

  const timezone = authResult.profile?.timezone ?? DEFAULT_TIMEZONE;
  const userName = authResult.profile?.name ?? "";

  let initialTasks: Task[] = [];
  let initialCurrentStreak = 0;
  let loadError: string | null = authResult.error;

  if (!loadError) {
    try {
      const supabase = await createSupabaseServerClient();
      const [tasks, currentStreak] = await Promise.all([
        getDashboardTasks(supabase, authResult.userId, timezone),
        getUserCurrentStreak(supabase, authResult.userId, timezone),
      ]);
      initialTasks = tasks;
      initialCurrentStreak = currentStreak;
    } catch (err) {
      loadError =
        err instanceof Error ? err.message : "Failed to load your tasks.";
    }
  }

  if (loadError) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Dashboard
        </h1>
        <Alert variant="error" title="Unable to load dashboard">
          {loadError}
        </Alert>
      </div>
    );
  }

  return (
    <DashboardClient
      initialTasks={initialTasks}
      initialCurrentStreak={initialCurrentStreak}
      timezone={timezone}
      userName={userName}
    />
  );
}
