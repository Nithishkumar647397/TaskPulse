"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Check, ExternalLink, MessageCircle, Unlink } from "lucide-react";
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
import type { Profile, ReminderChannel } from "@/types/database";

interface ProfileFormProps {
  initialProfile: Profile;
}

const CHANNEL_OPTIONS: Array<{
  value: ReminderChannel;
  label: string;
  description: string;
}> = [
  {
    value: "telegram",
    label: "Telegram",
    description: "Receive reminders in Telegram with a one-tap Done button.",
  },
  {
    value: "email",
    label: "Email",
    description: "Receive reminder emails with a one-click completion link.",
  },
  {
    value: "both",
    label: "Both",
    description: "Send reminders to both Telegram and your account email.",
  },
];

export function ProfileForm({ initialProfile }: ProfileFormProps) {
  const router = useRouter();
  const [name, setName] = useState(initialProfile.name);
  const [timezone, setTimezone] = useState(initialProfile.timezone);
  const [reminderChannel, setReminderChannel] = useState<ReminderChannel>(
    initialProfile.reminder_channel ?? "telegram",
  );
  const [disconnectedChatId, setDisconnectedChatId] = useState<number | null>(
    null,
  );
  const telegramChatId =
    initialProfile.telegram_chat_id !== null &&
    disconnectedChatId === initialProfile.telegram_chat_id
      ? null
      : (initialProfile.telegram_chat_id ?? null);
  const telegramEnabled = initialProfile.telegram_enabled ?? true;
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
  const [connectingTelegram, setConnectingTelegram] = useState(false);
  const [disconnectingTelegram, setDisconnectingTelegram] = useState(false);
  const [pendingConnectUrl, setPendingConnectUrl] = useState<string | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!pendingConnectUrl || telegramChatId !== null) {
      return;
    }

    function handleFocus() {
      router.refresh();
    }

    window.addEventListener("focus", handleFocus);
    return () => {
      window.removeEventListener("focus", handleFocus);
    };
  }, [pendingConnectUrl, telegramChatId, router]);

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

  async function handleConnectTelegram() {
    setError(null);
    setSuccess(null);
    setConnectingTelegram(true);

    try {
      const response = await fetch("/api/telegram/link", {
        method: "POST",
      });
      const payload = (await response.json()) as {
        url?: string;
        error?: string;
      };

      if (!response.ok || !payload.url) {
        setError(payload.error ?? "Could not start Telegram connection.");
        return;
      }

      setDisconnectedChatId(null);
      setPendingConnectUrl(payload.url);
      window.open(payload.url, "_blank", "noopener,noreferrer");
    } catch {
      setError("Network error while creating Telegram link. Please try again.");
    } finally {
      setConnectingTelegram(false);
    }
  }

  async function handleDisconnectTelegram() {
    setError(null);
    setSuccess(null);
    setDisconnectingTelegram(true);

    try {
      const response = await fetch("/api/telegram/disconnect", {
        method: "POST",
      });
      const payload = (await response.json()) as {
        profile?: Profile;
        error?: string;
      };

      if (!response.ok) {
        setError(payload.error ?? "Could not disconnect Telegram.");
        return;
      }

      setDisconnectedChatId(initialProfile.telegram_chat_id ?? null);
      setPendingConnectUrl(null);
      setSuccess("Telegram disconnected from your account.");
      router.refresh();
    } catch {
      setError("Network error while disconnecting Telegram. Please try again.");
    } finally {
      setDisconnectingTelegram(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccess(null);

    const parsed = profilePreferencesSchema.safeParse({
      name,
      timezone,
      reminder_email_enabled:
        reminderChannel === "email" || reminderChannel === "both",
      reminder_channel: reminderChannel,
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

  const telegramSelected =
    reminderChannel === "telegram" || reminderChannel === "both";
  const isTelegramConnected = telegramChatId !== null;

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
            Reminder Channel &amp; Telegram
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Choose where TaskPulse sends your reminders and connect your
            Telegram account.
          </p>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Channel selector */}
          <div className="space-y-2.5">
            <p className="text-sm font-medium text-slate-900">
              Reminder delivery channel
            </p>
            <div
              role="radiogroup"
              aria-label="Reminder delivery channel"
              className="grid gap-2.5 sm:grid-cols-3"
            >
              {CHANNEL_OPTIONS.map((option) => {
                const selected = reminderChannel === option.value;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={saving}
                    onClick={() => {
                      setReminderChannel(option.value);
                      setError(null);
                      setSuccess(null);
                    }}
                    className={`flex min-h-[44px] flex-col items-start rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 ${
                      selected
                        ? "border-indigo-600 bg-indigo-50/70 text-indigo-950"
                        : "border-slate-200 bg-white text-slate-700 hover:bg-slate-50"
                    } disabled:cursor-not-allowed disabled:opacity-60`}
                  >
                    <span className="flex w-full items-center justify-between text-sm font-semibold">
                      {option.label}
                      {selected && (
                        <Check
                          className="h-4 w-4 text-indigo-600"
                          aria-hidden="true"
                        />
                      )}
                    </span>
                    <span className="mt-1 text-xs text-slate-500">
                      {option.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Telegram connection status & actions */}
          <div className="rounded-lg border border-slate-200 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <MessageCircle
                  className="h-5 w-5 text-indigo-600 shrink-0"
                  aria-hidden="true"
                />
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-900">
                      Telegram Connection
                    </span>
                    {isTelegramConnected ? (
                      telegramEnabled ? (
                        <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                          Connected
                        </span>
                      ) : (
                        <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-800">
                          Paused
                        </span>
                      )
                    ) : (
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                        Not connected
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {isTelegramConnected
                      ? "Your Telegram chat is linked for reminders and /today updates."
                      : "Link your Telegram chat to receive instant task reminders."}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                {isTelegramConnected ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={disconnectingTelegram}
                    disabled={saving || connectingTelegram}
                    onClick={handleDisconnectTelegram}
                  >
                    <Unlink className="h-4 w-4" aria-hidden="true" />
                    Disconnect
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    loading={connectingTelegram}
                    disabled={saving || disconnectingTelegram}
                    onClick={handleConnectTelegram}
                  >
                    <MessageCircle className="h-4 w-4" aria-hidden="true" />
                    Connect Telegram
                  </Button>
                )}
              </div>
            </div>

            {pendingConnectUrl && !isTelegramConnected && (
              <div className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-700 flex flex-wrap items-center justify-between gap-2">
                <span>
                  Press <strong>Start</strong> in Telegram to complete linking
                  (code expires in 15 minutes).
                </span>
                <div className="flex items-center gap-3">
                  <a
                    href={pendingConnectUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-medium text-indigo-600 hover:text-indigo-700 underline"
                  >
                    Open Telegram
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  </a>
                  <button
                    type="button"
                    onClick={() => router.refresh()}
                    className="font-medium text-slate-700 hover:text-slate-900 underline"
                  >
                    Check status
                  </button>
                </div>
              </div>
            )}
          </div>

          {telegramSelected && !isTelegramConnected && (
            <Alert variant="warning" title="Telegram is not connected">
              You have selected Telegram as a reminder channel, but your account
              is not connected yet. Click <strong>Connect Telegram</strong>{" "}
              above to link your chat, or switch your channel to{" "}
              <strong>Email</strong>.
            </Alert>
          )}

          {telegramSelected && isTelegramConnected && !telegramEnabled && (
            <Alert variant="warning" title="Telegram reminders are paused">
              Telegram reminders were disabled for your chat (via{" "}
              <code>/stop</code> or because the bot was blocked). Send{" "}
              <code>/start</code> to the bot in Telegram to resume delivery.
            </Alert>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="text-base font-semibold text-slate-900">
            Reminder Timing Preferences
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            Choose when TaskPulse sends server-side reminders (up to 4 total
            per task).
          </p>
        </CardHeader>
        <CardContent className="space-y-5">
          {/* Lead-Time Multi-Select Presets */}
          <div className="space-y-2.5 rounded-lg border border-slate-200 p-4">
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
                  saving || (!selected && offsetsMinutes.length >= 3);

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

          <label className="flex min-h-[44px] items-start gap-3 rounded-lg border border-slate-200 p-4 cursor-pointer hover:bg-slate-50">
            <input
              type="checkbox"
              checked={remindAtStart}
              onChange={(e) => setRemindAtStart(e.target.checked)}
              disabled={saving}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <div>
              <span className="block text-sm font-medium text-slate-900">
                Also remind at start time
              </span>
              <span className="block text-xs text-slate-500 mt-0.5">
                Send an extra &ldquo;Starting now&rdquo; reminder right at the
                task&apos;s scheduled time.
              </span>
            </div>
          </label>

          <label className="flex min-h-[44px] items-start gap-3 rounded-lg border border-slate-200 p-4 cursor-pointer hover:bg-slate-50">
            <input
              type="checkbox"
              checked={followUpReminderEnabled}
              onChange={(e) => setFollowUpReminderEnabled(e.target.checked)}
              disabled={saving}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
            />
            <div>
              <span className="block text-sm font-medium text-slate-900">
                Follow-up if still pending after 2 hours
              </span>
              <span className="block text-xs text-slate-500 mt-0.5">
                If a task is still pending 2 hours after its scheduled time, send
                one &ldquo;Still pending&rdquo; nudge reminder.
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
