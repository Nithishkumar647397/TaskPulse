import { Alert } from "@/components/ui/Alert";
import { UploadClient } from "@/components/upload/UploadClient";
import { DEFAULT_TIMEZONE } from "@/lib/constants";
import { getAuthenticatedProfile } from "@/lib/profile";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { UploadRecord } from "@/types/database";

export default async function UploadPage() {
  const authResult = await getAuthenticatedProfile();
  if (!authResult) {
    return null;
  }

  const timezone = authResult.profile?.timezone ?? DEFAULT_TIMEZONE;
  let initialUploads: UploadRecord[] = [];
  let loadError: string | null = authResult.error;

  if (!loadError) {
    try {
      const supabase = await createSupabaseServerClient();
      const { data, error } = await supabase
        .from("uploads")
        .select("*")
        .eq("user_id", authResult.userId)
        .order("created_at", { ascending: false })
        .limit(10);

      if (error) {
        loadError = error.message;
      } else {
        initialUploads = (data ?? []) as UploadRecord[];
      }
    } catch (err) {
      loadError =
        err instanceof Error ? err.message : "Failed to load upload history.";
    }
  }

  if (loadError) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Upload Schedule
        </h1>
        <Alert variant="error" title="Could not load upload page">
          {loadError}
        </Alert>
      </div>
    );
  }

  return <UploadClient initialUploads={initialUploads} timezone={timezone} />;
}
