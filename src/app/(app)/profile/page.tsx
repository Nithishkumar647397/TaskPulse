import { DevReminderTrigger } from "@/components/profile/DevReminderTrigger";
import { ProfileForm } from "@/components/profile/ProfileForm";
import { Alert } from "@/components/ui/Alert";
import { getAuthenticatedProfile } from "@/lib/profile";

export default async function ProfilePage() {
  const authResult = await getAuthenticatedProfile();

  if (!authResult) {
    return null;
  }

  const isDevelopment = process.env.NODE_ENV === "development";

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Profile &amp; Preferences
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Manage your display name, timezone, and reminder delivery channels.
        </p>
      </div>

      {authResult.error || !authResult.profile ? (
        <Alert variant="error" title="Profile unavailable">
          {authResult.error ??
            "Could not load profile. Ensure the SQL migration in supabase/migrations/0001_initial_schema.sql has been applied."}
        </Alert>
      ) : (
        <>
          <ProfileForm initialProfile={authResult.profile} />
          {isDevelopment && <DevReminderTrigger />}
        </>
      )}
    </div>
  );
}
