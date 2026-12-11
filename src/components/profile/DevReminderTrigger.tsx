"use client";

import { useState } from "react";
import { AlertCircle, Play, RefreshCw } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";

interface DevActionResult {
  title: string;
  variant: "success" | "warning" | "info";
  summary: string;
  details?: string[];
}

export function DevReminderTrigger() {
  const [busyAction, setBusyAction] = useState<
    "reminders" | "missed" | "recompute" | null
  >(null);
  const [result, setResult] = useState<DevActionResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function runReminders() {
    setBusyAction("reminders");
    setError(null);
    setResult(null);

    try {
      const response = await fetch("/api/dev/run-reminders", {
        method: "POST",
      });
      const payload = (await response.json()) as {
        claimed?: number;
        sent?: number;
        failed?: number;
        errors?: string[];
        error?: string;
      };

      if (!response.ok) {
        setError(payload.error ?? "Reminder check failed.");
        return;
      }

      setResult({
        title: "Reminder check complete",
        variant: (payload.failed ?? 0) > 0 ? "warning" : "success",
        summary: `Claimed: ${payload.claimed ?? 0} · Sent: ${payload.sent ?? 0} · Failed: ${payload.failed ?? 0}`,
        details: payload.errors,
      });
    } catch {
      setError("Network error while running reminder check.");
    } finally {
      setBusyAction(null);
    }
  }

  async function runMarkMissed() {
    setBusyAction("missed");
    setError(null);
    setResult(null);

    try {
      const response = await fetch("/api/dev/mark-missed", {
        method: "POST",
      });
      const payload = (await response.json()) as {
        markedMissed?: number;
        updatedStatDays?: number;
        error?: string;
      };

      if (!response.ok) {
        setError(payload.error ?? "Missed-task check failed.");
        return;
      }

      setResult({
        title: "Missed-task check complete",
        variant: "success",
        summary: `Marked missed: ${payload.markedMissed ?? 0} · Updated daily_stats days: ${payload.updatedStatDays ?? 0}`,
      });
    } catch {
      setError("Network error while running missed-task check.");
    } finally {
      setBusyAction(null);
    }
  }

  async function runRecomputeStats() {
    setBusyAction("recompute");
    setError(null);
    setResult(null);

    try {
      const response = await fetch("/api/dev/recompute-stats", {
        method: "POST",
      });
      const payload = (await response.json()) as {
        datesEvaluated?: number;
        rowsUpserted?: number;
        changedRows?: number;
        currentStreak?: number;
        longestStreak?: number;
        error?: string;
      };

      if (!response.ok) {
        setError(payload.error ?? "Stats recompute failed.");
        return;
      }

      setResult({
        title: "Stats recomputed from tasks",
        variant: (payload.changedRows ?? 0) > 0 ? "info" : "success",
        summary: `Dates evaluated: ${payload.datesEvaluated ?? 0} · Changed rows: ${payload.changedRows ?? 0} · Streak: ${payload.currentStreak ?? 0}d (best ${payload.longestStreak ?? 0}d)`,
      });
    } catch {
      setError("Network error while recomputing stats.");
    } finally {
      setBusyAction(null);
    }
  }

  return (
    <Card className="border-amber-200 bg-amber-50/30">
      <CardHeader className="border-amber-200/70">
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Developer Tools (Local Only)
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Trigger server-side jobs and verify daily_stats consistency
              locally.
            </p>
          </div>
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
            NODE_ENV=development
          </span>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-wrap gap-3">
          <Button
            type="button"
            variant="secondary"
            loading={busyAction === "reminders"}
            disabled={busyAction !== null && busyAction !== "reminders"}
            onClick={runReminders}
          >
            <Play className="h-4 w-4" aria-hidden="true" />
            Run reminder check now
          </Button>

          <Button
            type="button"
            variant="secondary"
            loading={busyAction === "missed"}
            disabled={busyAction !== null && busyAction !== "missed"}
            onClick={runMarkMissed}
          >
            <AlertCircle className="h-4 w-4" aria-hidden="true" />
            Run missed-task check now
          </Button>

          <Button
            type="button"
            variant="secondary"
            loading={busyAction === "recompute"}
            disabled={busyAction !== null && busyAction !== "recompute"}
            onClick={runRecomputeStats}
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Recompute my stats
          </Button>
        </div>

        {error && (
          <Alert variant="error" title="Developer action failed">
            {error}
          </Alert>
        )}

        {result && (
          <Alert variant={result.variant} title={result.title}>
            <p>{result.summary}</p>
            {result.details && result.details.length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-xs">
                {result.details.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            )}
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}
