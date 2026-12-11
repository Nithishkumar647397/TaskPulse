"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Clock } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";

interface CompleteTaskClientProps {
  token: string;
  taskTitle: string;
  taskNotes: string | null;
  formattedTime: string;
}

export function CompleteTaskClient({
  token,
  taskTitle,
  taskNotes,
  formattedTime,
}: CompleteTaskClientProps) {
  const [submitting, setSubmitting] = useState(false);
  const [resultState, setResultState] = useState<
    "ready" | "completed" | "already_completed"
  >("ready");
  const [error, setError] = useState<string | null>(null);

  async function handleMarkComplete() {
    setSubmitting(true);
    setError(null);

    try {
      const response = await fetch(
        `/api/complete/${encodeURIComponent(token)}`,
        {
          method: "POST",
        },
      );

      const payload = (await response.json()) as {
        status?: "completed" | "already_completed" | "expired" | "invalid" | "deleted";
        error?: string;
      };

      if (!response.ok) {
        setError(payload.error ?? "Could not mark this task complete.");
        return;
      }

      if (payload.status === "already_completed") {
        setResultState("already_completed");
      } else {
        setResultState("completed");
      }
    } catch {
      setError("Network error while completing task. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (resultState === "completed" || resultState === "already_completed") {
    return (
      <div className="text-center space-y-4">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-600">
          <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">
          {resultState === "already_completed"
            ? "Already completed"
            : "Task marked complete!"}
        </h1>
        <p className="text-sm font-medium text-slate-800">{taskTitle}</p>
        <p className="text-xs text-slate-500">{formattedTime}</p>
        <p className="text-sm text-slate-600">
          {resultState === "already_completed"
            ? "This task was already marked done."
            : "Your daily stats have been updated."}
        </p>
        <div className="pt-2">
          <Link
            href="/dashboard"
            className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            Open TaskPulse
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="space-y-2 text-center">
        <span className="inline-block rounded-full bg-indigo-50 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-indigo-700">
          TaskPulse Reminder
        </span>
        <h1 className="text-xl font-bold text-slate-900">{taskTitle}</h1>
        {taskNotes && (
          <p className="text-sm text-slate-600 whitespace-pre-line">
            {taskNotes}
          </p>
        )}
        <p className="inline-flex items-center justify-center gap-1.5 text-sm text-slate-500">
          <Clock className="h-4 w-4" aria-hidden="true" />
          {formattedTime}
        </p>
      </div>

      {error && <Alert variant="error">{error}</Alert>}

      <Button
        type="button"
        size="lg"
        loading={submitting}
        onClick={handleMarkComplete}
        className="w-full"
      >
        Mark as complete
      </Button>
    </div>
  );
}
