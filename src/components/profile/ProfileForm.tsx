"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Check } from "lucide-react";
import { TimezoneSelect } from "@/components/profile/TimezoneSelect";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import {
  DEFAULT_REMINDER_OFFSETS_MINUTES,
  REMINDER_OFFSET_PRESETS,
} from "@/lib/constants";
import { profilePreferencesSchema } from "@/lib/validations/profile";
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
  const [offsetsMinutes, setOffsetsMinutes] = useState<number[]>(() =>
    Array.isArray(initialProfile.reminder_offsets_minutes)
      ? initialProfile.reminder_offsets_minutes
      : [...DEFAULT_REMINDER_OFFSETS_MINUTES],
  );
  const [remindAtStart, setRemindAtStart] = useState(
    Boolean(initialProfile.remind_at_start),
  );
  const [followUpReminderEnabled, setFollowUpReminderEnabled] = useState(
    initialProfile.follow_up_reminder_enabled,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  function toggleOffset(minutes: number) {
    setError(null);
    setSuccess(null);

    setOffsetsMinutes((prev) => {
      if (prev.includes(minutes)) {
        return prev.filter((item) => item !== minutes);
      }
      if (prev.length >= 3) {
        setError("You can select at most 3 lead-time reminders.");
        return prev;
      }
      return [...prev, minutes].sort((a, b) => b - a);
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    const parsed = profilePreferencesSchema.safeParse({
      name,
      timezone,
      reminder_email_enabled: reminderEmailEnabled,
      reminder_offsets_minutes: offsetsMinutes,
      remind_at_start: remindAtStart,
      follow_up_reminder_enabled: followUpReminderEnabled,
    });

    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ?? "Please check your profile inputs.",
      );
      return;
    }

    setSaving(true);
    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });

      const payload = (await response.json()) as {
        profile?: Profile;
        error?: string;
      };

      if (!response.ok) {
        setError(payload.error ?? "Failed to update profile.");
        return;
      }

      setSuccess("Profile preferences saved and upcoming reminders updated.");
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
            Account &amp; Timezone
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            &ldquo;Today&rdquo;, reminder schedules, and daily streaks are
            calculated in your selected timezone.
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
            Choose when TaskPulse sends server-side email reminders (up to 4
            emails total per task).
          </p>
        </CardHeader>
        <CardContent className="space-y-5">
          <label className="flex min-h-[44px] items-start gap-3 rounded-lg border border-slate-200 p-4 cursor-pointer hover:bg-slate-50">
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
                Receive reminder emails with a secure one-click completion link.
              </span>
            </div>
          </label>

          {/* Lead-Time Multi-Select Presets */}
          <div
            className={`space-y-2.5 rounded-lg border border-slate-200 p-4 ${
              !reminderEmailEnabled ? "opacity-60 bg-slate-50" : ""
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-sm font-medium text-slate-900">
                  Lead-time reminders (before task start)
                </p>
                <p className="text-xs text-slate-500">
                  Select up to 3 lead times. Default: 30 min and 10 min before.
                </p>
              </div>
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                {offsetsMinutes.length}/3 selected
              </span>
            </div>

            <div
              role="group"
              aria-label="Lead-time reminder presets"
              className="grid grid-cols-2 gap-2 pt-1 sm:grid-cols-3"
            >
              {REMINDER_OFFSET_PRESETS.map((preset) => {
                const selected = offsetsMinutes.includes(preset.minutes);
                const disabled =
                  saving ||
                  !reminderEmailEnabled ||
                  (!selected && offsetsMinutes.length >= 3);

                return (
                  <button
                    key={preset.minutes}
                    type="button"
                    aria-pressed={selected}
                    disabled={disabled}
                    onClick={() => toggleOffset(preset.minutes)}
                    className={`flex min-h-[44px] items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 ${
                      selected
                        ? "border-indigo-600 bg-indigo-50 text-indigo-800"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    } disabled:cursor-not-allowed disabled:opacity-50`}
                  >
                    <span>{preset.label}</span>
                    {selected && (
                      <Check
                        className="h-3.5 w-3.5 shrink-0 text-indigo-600"
                        aria-hidden="true"
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <label
            className={`flex min-h-[44px] items-start gap-3 rounded-lg border border-slate-200 p-4 ${
              reminderEmailEnabled
                ? "cursor-pointer hover:bg-slate-50"
                : "opacity-60 cursor-not-allowed bg-slate-50"
            }`}
          >
            <input
              type="checkbox"
              checked={remindAtStart}
              onChange={(e) => setRemindAtStart(e.target.checked)}
              disabled={saving || !reminderEmailEnabled}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <div>
              <span className="block text-sm font-medium text-slate-900">
                Also remind at start time
              </span>
              <span className="block text-xs text-slate-500 mt-0.5">
                Send an extra &ldquo;Starting now&rdquo; email right at the
                task&apos;s scheduled time.
              </span>
            </div>
          </label>

          <label
            className={`flex min-h-[44px] items-start gap-3 rounded-lg border border-slate-200 p-4 ${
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
                Follow-up if still pending after 2 hours
              </span>
              <span className="block text-xs text-slate-500 mt-0.5">
                If a task is still pending 2 hours after its scheduled time, send
                one &ldquo;Still pending&rdquo; nudge email.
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
