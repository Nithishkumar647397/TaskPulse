"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { DateTime } from "luxon";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  CalendarRange,
  Check,
  Clock,
  Flame,
  Plus,
  RefreshCw,
  Sparkles,
  Upload,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { ToastContainer, type ToastItem } from "@/components/ui/Toast";
import type { CoachPageResult, CoachPendingTaskItem } from "@/lib/coach/coach";

interface CoachClientProps {
  initialData: CoachPageResult;
}

export function CoachClient({ initialData }: CoachClientProps) {
  const [data, setData] = useState<CoachPageResult>(initialData);
  const [refreshing, setRefreshing] = useState(false);
  const [completedIds, setCompletedIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [pendingTaskIds, setPendingTaskIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastCounterRef = useRef(0);

  function pushToast(variant: ToastItem["variant"], message: string) {
    toastCounterRef.current += 1;
    const id = `coach-toast-${toastCounterRef.current}`;
    setToasts((prev) => [...prev, { id, variant, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }

  function dismissToast(id: string) {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }

  async function handleRefresh() {
    setRefreshing(true);
    setRefreshError(null);
    try {
      const response = await fetch("/api/coach", { method: "POST" });
      const payload = (await response.json()) as CoachPageResult & {
        error?: string;
      };

      if (response.status === 429) {
        setRefreshError(
          payload.error ?? "Daily refresh limit reached (5/5 today).",
        );
        if (payload.insight) {
          setData(payload);
        }
        return;
      }

      if (!response.ok) {
        setRefreshError(payload.error ?? "Could not refresh AI Coach.");
        return;
      }

      setData(payload);
      pushToast(
        "info",
        payload.fromCache
          ? "Using cached coach message (stats unchanged within 3h window)."
          : "Coach note refreshed.",
      );
    } catch {
      setRefreshError("Network error while refreshing AI Coach.");
    } finally {
      setRefreshing(false);
    }
  }

  async function handleToggleFocusTask(task: CoachPendingTaskItem) {
    const wasDone = completedIds.has(task.id);
    const nextStatus = wasDone ? "pending" : "done";

    setCompletedIds((prev) => {
      const next = new Set(prev);
      if (wasDone) next.delete(task.id);
      else next.add(task.id);
      return next;
    });

    setPendingTaskIds((prev) => {
      const next = new Set(prev);
      next.add(task.id);
      return next;
    });

    try {
      const response = await fetch(
        `/api/tasks/${encodeURIComponent(task.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        },
      );

      const payload = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(payload.error ?? "Failed to update task.");
      }

      pushToast(
        "success",
        nextStatus === "done"
          ? `Completed "${task.title}"`
          : `Reopened "${task.title}"`,
      );

      const coachRes = await fetch("/api/coach");
      if (coachRes.ok) {
        const coachPayload = (await coachRes.json()) as CoachPageResult;
        setData(coachPayload);
        setCompletedIds((prev) => {
          const next = new Set(prev);
          next.delete(task.id);
          return next;
        });
      }
    } catch (err) {
      setCompletedIds((prev) => {
        const next = new Set(prev);
        if (wasDone) next.add(task.id);
        else next.delete(task.id);
        return next;
      });
      pushToast(
        "error",
        err instanceof Error ? err.message : "Could not update task.",
      );
    } finally {
      setPendingTaskIds((prev) => {
        const next = new Set(prev);
        next.delete(task.id);
        return next;
      });
    }
  }

  if (!data.hasData) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            AI Coach
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Honest, actionable guidance based on your streaks and today&apos;s
            schedule.
          </p>
        </div>

        <Card>
          <CardContent className="flex flex-col items-center py-12 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
              <Bot className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-slate-900">
              Your coach is ready when you are
            </h2>
            <p className="mt-2 max-w-md text-sm text-slate-600">
              Add your first tasks or upload a schedule to start building streak
              data. Once you have tasks on the board, your coach will tell you
              what to tackle next.
            </p>
            <div className="mt-6 flex flex-col gap-3 sm:flex-row">
              <Link
                href="/dashboard"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-medium text-white shadow-xs hover:bg-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Add tasks manually
              </Link>
              <Link
                href="/upload"
                className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg border border-slate-300 bg-white px-5 py-2.5 text-sm font-medium text-slate-700 shadow-xs hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
              >
                <Upload className="h-4 w-4" aria-hidden="true" />
                Upload a schedule
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { stats, insight } = data;
  const focusTasks: CoachPendingTaskItem[] = (() => {
    if (!insight || insight.todays_focus.length === 0) {
      return stats.top3PendingToday;
    }
    const matched: CoachPendingTaskItem[] = [];
    const usedIds = new Set<string>();
    for (const title of insight.todays_focus) {
      const found = stats.pendingTodayAll.find(
        (t) => t.title === title && !usedIds.has(t.id),
      );
      if (found) {
        usedIds.add(found.id);
        matched.push(found);
      }
    }
    return matched.length > 0 ? matched : stats.top3PendingToday;
  })();

  const generatedLabel = data.generatedAt
    ? DateTime.fromISO(data.generatedAt, { zone: "utc" })
        .setZone(stats.timezone)
        .toFormat("h:mm a")
    : null;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            AI Coach
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Direct feedback for {stats.todayLocalDate} ({stats.timezone}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/tracker"
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
          >
            <Flame className="h-4 w-4 text-amber-600" aria-hidden="true" />
            Tracker
          </Link>

          <Button
            type="button"
            variant="secondary"
            loading={refreshing}
            disabled={refreshing || data.refreshesRemainingToday <= 0}
            onClick={handleRefresh}
            className="min-h-[44px]"
          >
            <RefreshCw className="h-4 w-4" aria-hidden="true" />
            Refresh ({data.refreshesRemainingToday}/{data.refreshCap})
          </Button>
        </div>
      </div>

      {stats.isStreakAtRisk && (
        <Alert variant="warning" title="Streak at risk tonight">
          It&apos;s evening ({stats.localTimeLabel}) and you still have{" "}
          <strong>{stats.todayPending}</strong>{" "}
          {stats.todayPending === 1 ? "task" : "tasks"} left today. Finish all
          scheduled tasks before midnight to protect your daily streak.
        </Alert>
      )}

      {refreshError && (
        <Alert variant="warning" title="Refresh limit">
          {refreshError}
        </Alert>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Flame className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                Daily Streak
              </p>
              <p className="text-lg font-bold text-slate-900">
                {stats.currentDailyStreak}d{" "}
                <span className="text-xs font-normal text-slate-500">
                  (best {stats.longestDailyStreak}d)
                </span>
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <CalendarRange className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">
                Weekly Streak
              </p>
              <p className="text-lg font-bold text-slate-900">
                {stats.currentWeeklyStreak}w{" "}
                <span className="text-xs font-normal text-slate-500">
                  (best {stats.longestWeeklyStreak}w)
                </span>
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center gap-3 p-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500">Today</p>
              <p className="text-lg font-bold text-slate-900">
                {stats.todayCompleted} / {stats.todayScheduled}{" "}
                <span className="text-xs font-normal text-slate-500">done</span>
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {insight && (
        <Card className="border-indigo-200 bg-white">
          <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-600 text-white">
                <Bot className="h-5 w-5" aria-hidden="true" />
              </div>
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {insight.headline}
                </h2>
                <p className="text-xs text-slate-500">
                  {insight.source === "ai"
                    ? "Gemini Coach"
                    : "Rule-based summary (no AI)"}
                  {generatedLabel ? ` · Updated ${generatedLabel}` : ""}
                  {data.fromCache ? " · Cached" : ""}
                </p>
              </div>
            </div>

            <span
              className={`inline-flex w-fit rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                insight.source === "ai"
                  ? "bg-indigo-50 text-indigo-700"
                  : "bg-slate-100 text-slate-700"
              }`}
            >
              {insight.source === "ai" ? "AI Coaching" : "Rule-based Fallback"}
            </span>
          </CardHeader>

          <CardContent className="space-y-4">
            {insight.source === "fallback" && insight.fallbackReason && (
              <p className="text-xs text-slate-500">{insight.fallbackReason}</p>
            )}

            <p className="text-sm leading-relaxed text-slate-800 sm:text-base">
              {insight.message}
            </p>

            <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-indigo-700">
                Next concrete step
              </p>
              <p className="mt-1 text-sm font-medium text-slate-900">
                {insight.one_suggestion}
              </p>
            </div>

            {stats.missedLast7DaysTitles.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-4">
                <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-amber-800">
                  <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                  Missed in the last 7 days
                </div>
                <ul className="mt-2 flex flex-wrap gap-2">
                  {stats.missedLast7DaysTitles.slice(0, 6).map((title, idx) => (
                    <li
                      key={`${title}-${idx}`}
                      className="rounded-md border border-amber-200 bg-white px-2.5 py-1 text-xs text-slate-700"
                    >
                      {title}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Today&apos;s Focus
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Top pending tasks scheduled for today. Check one off right here.
            </p>
          </div>
          <Link
            href="/dashboard"
            className="inline-flex min-h-[44px] items-center gap-1 rounded-lg px-2 text-sm font-medium text-indigo-600 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
          >
            All tasks
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </CardHeader>

        <CardContent>
          {focusTasks.length === 0 ? (
            <div className="py-6 text-center text-sm text-slate-600">
              No pending tasks left today.{" "}
              <Link
                href="/dashboard"
                className="font-medium text-indigo-600 hover:underline"
              >
                Plan tomorrow on Dashboard
              </Link>
              .
            </div>
          ) : (
            <div className="space-y-2.5">
              {focusTasks.map((task) => {
                const isDone = completedIds.has(task.id);
                const busy = pendingTaskIds.has(task.id);

                return (
                  <div
                    key={task.id}
                    className={`flex items-center gap-3 rounded-xl border p-3 transition-colors ${
                      isDone
                        ? "border-emerald-200 bg-emerald-50/40"
                        : "border-slate-200 bg-white"
                    }`}
                  >
                    <button
                      type="button"
                      role="checkbox"
                      aria-checked={isDone}
                      aria-label={
                        isDone
                          ? `Mark "${task.title}" as pending`
                          : `Mark "${task.title}" as complete`
                      }
                      disabled={busy}
                      onClick={() => handleToggleFocusTask(task)}
                      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
                    >
                      <span
                        className={`flex h-5 w-5 items-center justify-center rounded-md border transition-colors ${
                          isDone
                            ? "border-emerald-600 bg-emerald-600 text-white"
                            : "border-slate-300 bg-white"
                        }`}
                      >
                        {isDone && (
                          <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                        )}
                      </span>
                    </button>

                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-sm font-medium ${
                          isDone
                            ? "text-slate-400 line-through"
                            : "text-slate-900"
                        }`}
                      >
                        {task.title}
                      </p>
                      <p className="mt-0.5 inline-flex items-center gap-1 text-xs text-slate-500">
                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                        {task.timeLabel}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
