"use client";

import { useMemo, useState } from "react";
import { DateTime } from "luxon";
import {
  AlertCircle,
  CalendarDays,
  CheckCircle2,
  Flame,
  Plus,
  Sparkles,
} from "lucide-react";
import { DeleteConfirmModal } from "@/components/dashboard/DeleteConfirmModal";
import { TaskFormModal } from "@/components/dashboard/TaskFormModal";
import { TaskRow } from "@/components/dashboard/TaskRow";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import { ToastContainer, type ToastItem } from "@/components/ui/Toast";
import {
  formatDateLabelInTimezone,
  getLocalDateFromUtcIso,
  getTodayLocalDate,
  normalizeTimezone,
} from "@/lib/timezone";
import type { Task } from "@/types/database";

interface DashboardClientProps {
  initialTasks: Task[];
  initialCurrentStreak: number;
  timezone: string;
  userName: string;
}

export function DashboardClient({
  initialTasks,
  initialCurrentStreak,
  timezone,
  userName,
}: DashboardClientProps) {
  const safeTimezone = normalizeTimezone(timezone);
  const [tasks, setTasks] = useState<Task[]>(initialTasks);
  const [currentStreak, setCurrentStreak] =
    useState<number>(initialCurrentStreak);
  const [recentlyToggledOverdueIds, setRecentlyToggledOverdueIds] = useState<
    Set<string>
  >(() => new Set());
  const [modalState, setModalState] = useState<
    { mode: "create" } | { mode: "edit"; task: Task } | null
  >(null);
  const [deleteTarget, setDeleteTarget] = useState<Task | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  function pushToast(variant: ToastItem["variant"], message: string) {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    setToasts((prev) => [...prev, { id, variant, message }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 4500);
  }

  function dismissToast(id: string) {
    setToasts((prev) => prev.filter((item) => item.id !== id));
  }

  const todayLocalDate = getTodayLocalDate(safeTimezone);
  const nowLocal = DateTime.now().setZone(safeTimezone);
  const tomorrowLocalDate =
    nowLocal.startOf("day").plus({ days: 1 }).toISODate() ?? "";
  const upcomingEndLocalDate =
    nowLocal.startOf("day").plus({ days: 7 }).toISODate() ?? "";

  const { overdueTasks, todayTasks, upcomingGroups, todayTotal, todayDone } =
    useMemo(() => {
      const nowUtc = DateTime.utc();
      const sorted = [...tasks].sort((a, b) =>
        a.scheduled_at.localeCompare(b.scheduled_at),
      );

      const overdue: Task[] = [];
      const today: Task[] = [];
      const upcomingMap = new Map<string, Task[]>();

      let todayCount = 0;
      let todayCompletedCount = 0;

      for (const task of sorted) {
        const localDate = getLocalDateFromUtcIso(
          task.scheduled_at,
          safeTimezone,
        );
        const scheduledUtc = DateTime.fromISO(task.scheduled_at, {
          zone: "utc",
        });
        const isPastDue = scheduledUtc < nowUtc;

        if (localDate === todayLocalDate) {
          todayCount += 1;
          if (task.status === "done") {
            todayCompletedCount += 1;
          }
        }

        if (
          (task.status === "pending" && isPastDue) ||
          (recentlyToggledOverdueIds.has(task.id) &&
            localDate < todayLocalDate)
        ) {
          overdue.push(task);
          continue;
        }

        if (localDate === todayLocalDate) {
          today.push(task);
          continue;
        }

        if (
          localDate >= tomorrowLocalDate &&
          localDate <= upcomingEndLocalDate
        ) {
          const existingGroup = upcomingMap.get(localDate) ?? [];
          existingGroup.push(task);
          upcomingMap.set(localDate, existingGroup);
        }
      }

      const grouped = Array.from(upcomingMap.entries())
        .sort(([dateA], [dateB]) => dateA.localeCompare(dateB))
        .map(([date, items]) => ({
          date,
          label: formatDateLabelInTimezone(date, safeTimezone),
          items,
        }));

      return {
        overdueTasks: overdue,
        todayTasks: today,
        upcomingGroups: grouped,
        todayTotal: todayCount,
        todayDone: todayCompletedCount,
      };
    }, [
      tasks,
      safeTimezone,
      todayLocalDate,
      tomorrowLocalDate,
      upcomingEndLocalDate,
      recentlyToggledOverdueIds,
    ]);

  async function handleToggleTask(targetTask: Task) {
    const previousTasks = tasks;
    const nextStatus = targetTask.status === "done" ? "pending" : "done";
    const optimisticCompletedAt =
      nextStatus === "done" ? DateTime.utc().toISO() : null;

    const localDate = getLocalDateFromUtcIso(
      targetTask.scheduled_at,
      safeTimezone,
    );
    if (localDate < todayLocalDate) {
      setRecentlyToggledOverdueIds((prev) => {
        const next = new Set(prev);
        next.add(targetTask.id);
        return next;
      });
    }

    // Optimistic UI update
    setTasks((prev) =>
      prev.map((item) =>
        item.id === targetTask.id
          ? {
              ...item,
              status: nextStatus,
              completed_at: optimisticCompletedAt,
            }
          : item,
      ),
    );

    try {
      const response = await fetch(
        `/api/tasks/${encodeURIComponent(targetTask.id)}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: nextStatus }),
        },
      );

      const payload = (await response.json()) as {
        task?: Task;
        nextTask?: Task | null;
        currentStreak?: number;
        error?: string;
      };

      if (!response.ok || !payload.task) {
        throw new Error(payload.error ?? "Failed to update task.");
      }

      const updatedTask = payload.task;
      const generatedNextTask = payload.nextTask ?? null;
      if (typeof payload.currentStreak === "number") {
        setCurrentStreak(payload.currentStreak);
      }

      setTasks((prev) => {
        const mapped = prev.map((item) =>
          item.id === updatedTask.id ? updatedTask : item,
        );
        if (
          generatedNextTask &&
          !mapped.some((item) => item.id === generatedNextTask.id)
        ) {
          return [...mapped, generatedNextTask];
        }
        return mapped;
      });

      if (generatedNextTask) {
        const nextDate = getLocalDateFromUtcIso(
          generatedNextTask.scheduled_at,
          safeTimezone,
        );
        pushToast(
          "success",
          `Completed! Next ${generatedNextTask.recurrence} task scheduled for ${formatDateLabelInTimezone(nextDate, safeTimezone)}.`,
        );
      }
    } catch (err) {
      // Roll back optimistic state
      setTasks(previousTasks);
      const message =
        err instanceof Error
          ? err.message
          : "Could not update task status. Rolled back.";
      pushToast("error", message);
    }
  }

  function handleTaskSaved(savedTask: Task, updatedStreak?: number) {
    setTasks((prev) => {
      const exists = prev.some((item) => item.id === savedTask.id);
      if (exists) {
        return prev.map((item) =>
          item.id === savedTask.id ? savedTask : item,
        );
      }
      return [...prev, savedTask];
    });
    if (typeof updatedStreak === "number") {
      setCurrentStreak(updatedStreak);
    }
    const isEdit = modalState?.mode === "edit";
    setModalState(null);
    pushToast("success", isEdit ? "Task updated." : "Task added.");
  }

  async function handleConfirmDelete() {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const response = await fetch(
        `/api/tasks/${encodeURIComponent(deleteTarget.id)}`,
        { method: "DELETE" },
      );

      const payload = (await response.json()) as {
        deleted?: boolean;
        currentStreak?: number;
        error?: string;
      };

      if (!response.ok || !payload.deleted) {
        throw new Error(payload.error ?? "Could not delete task.");
      }

      setTasks((prev) => prev.filter((item) => item.id !== deleteTarget.id));
      if (typeof payload.currentStreak === "number") {
        setCurrentStreak(payload.currentStreak);
      }
      setDeleteTarget(null);
      pushToast("info", "Task deleted.");
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to delete task.";
      pushToast("error", message);
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="space-y-8">
      {/* Header + Streak Card */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Dashboard{userName ? ` · ${userName}` : ""}
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            {formatDateLabelInTimezone(todayLocalDate, safeTimezone)} &middot;{" "}
            {safeTimezone}
          </p>
        </div>

        <Button
          type="button"
          onClick={() => setModalState({ mode: "create" })}
          size="md"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add Task
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardContent className="flex items-center gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
              <Flame className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Current Daily Streak
              </p>
              <p className="mt-0.5 text-2xl font-bold text-slate-900">
                {currentStreak} {currentStreak === 1 ? "day" : "days"}
              </p>
              <p className="text-xs text-slate-500">
                Complete all scheduled tasks on time each day
              </p>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="flex items-center gap-4">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
              <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
                Today&apos;s Progress
              </p>
              <p className="mt-0.5 text-2xl font-bold text-slate-900">
                {todayDone} / {todayTotal}
              </p>
              <p className="text-xs text-slate-500">
                {todayTotal === 0
                  ? "No tasks scheduled for today yet"
                  : todayDone === todayTotal
                    ? "All today's tasks complete!"
                    : `${todayTotal - todayDone} remaining today`}
              </p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Overdue Section */}
      <section aria-labelledby="overdue-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle
              className="h-4 w-4 text-rose-600"
              aria-hidden="true"
            />
            <h2
              id="overdue-heading"
              className="text-base font-semibold text-slate-900"
            >
              Overdue
            </h2>
            {overdueTasks.length > 0 && (
              <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-700">
                {overdueTasks.length}
              </span>
            )}
          </div>
          <span className="text-xs text-slate-500">
            Pending tasks past scheduled time
          </span>
        </div>

        {overdueTasks.length === 0 ? (
          <Card>
            <CardContent className="py-6 text-center text-sm text-slate-500">
              Nothing overdue — you&apos;re caught up.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {overdueTasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                timezone={safeTimezone}
                isOverdue
                showDate
                onToggle={handleToggleTask}
                onEdit={(t) => setModalState({ mode: "edit", task: t })}
                onDelete={(t) => setDeleteTarget(t)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Today Section */}
      <section aria-labelledby="today-heading" className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles
              className="h-4 w-4 text-indigo-600"
              aria-hidden="true"
            />
            <h2
              id="today-heading"
              className="text-base font-semibold text-slate-900"
            >
              Today
            </h2>
            {todayTasks.length > 0 && (
              <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs font-semibold text-indigo-700">
                {todayTasks.length}
              </span>
            )}
          </div>
          <span className="text-xs text-slate-500">
            Sorted by time ({safeTimezone})
          </span>
        </div>

        {todayTasks.length === 0 ? (
          <Card>
            <CardContent className="flex flex-col items-center py-10 text-center">
              <p className="text-sm font-medium text-slate-700">
                No tasks scheduled for today
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Add a task to start building momentum today.
              </p>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="mt-4"
                onClick={() => setModalState({ mode: "create" })}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add today&apos;s first task
              </Button>
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-2.5">
            {todayTasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                timezone={safeTimezone}
                onToggle={handleToggleTask}
                onEdit={(t) => setModalState({ mode: "edit", task: t })}
                onDelete={(t) => setDeleteTarget(t)}
              />
            ))}
          </div>
        )}
      </section>

      {/* Upcoming Next 7 Days Section */}
      <section aria-labelledby="upcoming-heading" className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <CalendarDays
              className="h-4 w-4 text-slate-600"
              aria-hidden="true"
            />
            <h2
              id="upcoming-heading"
              className="text-base font-semibold text-slate-900"
            >
              Upcoming (Next 7 Days)
            </h2>
          </div>
        </div>

        {upcomingGroups.length === 0 ? (
          <Card>
            <CardContent className="py-8 text-center text-sm text-slate-500">
              No upcoming tasks in the next 7 days.
            </CardContent>
          </Card>
        ) : (
          <div className="space-y-5">
            {upcomingGroups.map((group) => (
              <div key={group.date} className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {group.label}
                </h3>
                <div className="space-y-2.5">
                  {group.items.map((task) => (
                    <TaskRow
                      key={task.id}
                      task={task}
                      timezone={safeTimezone}
                      onToggle={handleToggleTask}
                      onEdit={(t) => setModalState({ mode: "edit", task: t })}
                      onDelete={(t) => setDeleteTarget(t)}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {modalState && (
        <TaskFormModal
          mode={modalState.mode}
          timezone={safeTimezone}
          initialTask={
            modalState.mode === "edit" ? modalState.task : undefined
          }
          onClose={() => setModalState(null)}
          onSaved={handleTaskSaved}
        />
      )}

      {deleteTarget && (
        <DeleteConfirmModal
          task={deleteTarget}
          deleting={deleting}
          onCancel={() => {
            if (!deleting) setDeleteTarget(null);
          }}
          onConfirm={handleConfirmDelete}
        />
      )}

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
