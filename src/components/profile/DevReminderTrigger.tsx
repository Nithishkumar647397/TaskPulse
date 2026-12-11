"use client";

import { useState } from "react";
import { Play } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";

interface CronResult {
  claimed?: number;
  sent?: number;
  failed?: number;
  errors?: string[];
  error?: string;
}

export function DevReminderTrigger() {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<CronResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleRunNow() {
    setRunning(true);
    setError(null);
    setResult(null);

    try {
      const response = await fetch("/api/dev/run-reminders", {
        method: "POST",
      });
      const payload = (await response.json()) as CronResult;

      if (!response.ok) {
        setError(payload.error ?? "Reminder check failed.");
        return;
      }

      setResult(payload);
    } catch {
      setError("Network error while running reminder check.");
    } finally {
      setRunning(false);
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
              Trigger the server-side reminder check immediately without waiting
              for a cron scheduler.
            </p>
          </div>
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
            NODE_ENV=development
          </span>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        <Button
          type="button"
          variant="secondary"
          loading={running}
          onClick={handleRunNow}
        >
          <Play className="h-4 w-4" aria-hidden="true" />
          Run reminder check now
        </Button>

        {error && (
          <Alert variant="error" title="Reminder check failed">
            {error}
          </Alert>
        )}

        {result && (
          <Alert
            variant={(result.failed ?? 0) > 0 ? "warning" : "success"}
            title="Reminder check complete"
          >
            <p>
              Claimed: <strong>{result.claimed ?? 0}</strong> &middot; Sent:{" "}
              <strong>{result.sent ?? 0}</strong> &middot; Failed:{" "}
              <strong>{result.failed ?? 0}</strong>
            </p>
            {result.errors && result.errors.length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-xs">
                {result.errors.map((err, index) => (
                  <li key={index}>{err}</li>
                ))}
              </ul>
            )}
          </Alert>
        )}
      </CardContent>
    </Card>
  );
}
