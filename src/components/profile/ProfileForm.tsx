"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { TimezoneSelect } from "@/components/profile/TimezoneSelect";
import type { Profile } from "@/types/database";

interface ProfileFormProps {
  initialProfile: Profile;
}

export function ProfileForm({ initialProfile }: ProfileFormProps) {
  const router = useRouter();
  const [name, setName] = useState(initialProfile.name);
  const [timezone, setTimezone] = useState(initialProfile.timezone);
  const [reminderEmailEnabled, setReminderEmailEnabled] = useState(
    initialProfile.reminder_email_enabled,
  );
  const [followUpReminderEnabled, setFollowUpReminderEnabled] = useState(
    initialProfile.follow_up_reminder_enabled,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    if (!name.trim()) {
      setError("Please enter your name.");
      return;
    }

    setSaving(true);
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: name.trim(),
          timezone,
          reminder_email_enabled: reminderEmailEnabled,
          follow_up_reminder_enabled: followUpReminderEnabled,
        }),
      });

      const payload = (await response.json()) as {
        profile?: Profile;
        error?: string;
      };

      if (!response.ok) {
        setError(payload.error ?? "Failed to update profile.");
        return;
      }

      setSuccess("Profile preferences saved.");
      router.refresh();
    } catch {
      setError("Network error while saving your profile. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      {error && (
        <Alert variant="error" title="Could not save profile">
          {error}
        </Alert>
      )}
      {success && (
        <Alert variant="success" title="Saved">
          {success}
        </Alert>
      )}

      <Card>
        <CardHeader>
          <h2 className="text-base font-semibold text-slate-900">
            Account & Timezone
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            &ldquo;Today&rdquo;, reminder schedules, and daily streaks are calculated in
            your selected timezone.
          </p>
        </CardHeader>
        <CardContent className="space-y-5">
          <Input
            label="Full name"
            name="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Aarav Sharma"
            required
            disabled={saving}
          />

          <Input
            label="Email address"
            name="email"
            type="email"
            value={initialProfile.email}
            disabled
            hint="Email reminders are sent to your account email."
          />

          <TimezoneSelect
            value={timezone}
            onChange={setTimezone}
            disabled={saving}
            hint="Default is Asia/Kolkata. All timestamps are stored in UTC and converted to this timezone."
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="text-base font-semibold text-slate-900">
            Reminder Preferences
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Control when TaskPulse sends server-side email reminders.
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          <label className="flex items-start gap-3 rounded-lg border border-slate-200 p-4 cursor-pointer hover:bg-slate-50">
            <input
              type="checkbox"
              checked={reminderEmailEnabled}
              onChange={(e) => setReminderEmailEnabled(e.target.checked)}
              disabled={saving}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <div>
              <span className="block text-sm font-medium text-slate-900">
                Enable email reminders
              </span>
              <span className="block text-xs text-slate-500 mt-0.5">
                Receive an email at each task&apos;s scheduled time with a one-click
                secure completion link.
              </span>
            </div>
          </label>

          <label
            className={`flex items-start gap-3 rounded-lg border border-slate-200 p-4 ${
              reminderEmailEnabled
                ? "cursor-pointer hover:bg-slate-50"
                : "opacity-60 cursor-not-allowed bg-slate-50"
            }`}
          >
            <input
              type="checkbox"
              checked={followUpReminderEnabled}
              onChange={(e) => setFollowUpReminderEnabled(e.target.checked)}
              disabled={saving || !reminderEmailEnabled}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <div>
              <span className="block text-sm font-medium text-slate-900">
                Send 2-hour follow-up reminder
              </span>
              <span className="block text-xs text-slate-500 mt-0.5">
                If a task is still pending 2 hours after its scheduled time, send one
                follow-up nudge email.
              </span>
            </div>
          </label>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <Button type="submit" loading={saving}>
          Save preferences
        </Button>
      </div>
    </form>
  );
}
