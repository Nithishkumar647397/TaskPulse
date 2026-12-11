"use client";

import { Check, Clock, Pencil, Repeat, Trash2 } from "lucide-react";
import {
  formatDateLabelInTimezone,
  formatTimeInTimezone,
  getLocalDateFromUtcIso,
} from "@/lib/timezone";
import type { Task } from "@/types/database";

interface TaskRowProps {
  task: Task;
  timezone: string;
  isOverdue?: boolean;
  showDate?: boolean;
  onToggle: (task: Task) => void;
  onEdit: (task: Task) => void;
  onDelete: (task: Task) => void;
}

export function TaskRow({
  task,
  timezone,
  isOverdue = false,
  showDate = false,
  onToggle,
  onEdit,
  onDelete,
}: TaskRowProps) {
  const isDone = task.status === "done";
  const localTimeLabel = formatTimeInTimezone(task.scheduled_at, timezone);
  const localDate = getLocalDateFromUtcIso(task.scheduled_at, timezone);
  const localDateLabel = showDate
    ? formatDateLabelInTimezone(localDate, timezone)
    : null;

  return (
    <div
      className={`group flex items-start gap-2 rounded-xl border px-2.5 py-2.5 transition-colors sm:px-3.5 ${
        isDone
          ? "border-slate-200/80 bg-slate-50/70"
          : isOverdue
            ? "border-rose-200 bg-rose-50/30 hover:bg-rose-50/50"
            : "border-slate-200 bg-white hover:border-slate-300"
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
        onClick={() => onToggle(task)}
        className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
      >
        <span
          className={`flex h-5 w-5 items-center justify-center rounded-md border transition-colors ${
            isDone
              ? "border-emerald-600 bg-emerald-600 text-white"
              : isOverdue
                ? "border-rose-400 bg-white hover:border-rose-600"
                : "border-slate-300 bg-white hover:border-indigo-500"
          }`}
        >
          {isDone && <Check className="h-3.5 w-3.5 stroke-[2.5]" />}
        </span>
      </button>

      <div className="min-w-0 flex-1 py-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <p
            className={`break-words text-sm font-medium leading-snug ${
              isDone ? "text-slate-500 line-through" : "text-slate-900"
            }`}
          >
            {task.title}
          </p>

          {task.recurrence !== "none" && (
            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium text-indigo-700">
              <Repeat className="h-3 w-3" aria-hidden="true" />
              {task.recurrence === "daily" ? "Daily" : "Weekly"}
            </span>
          )}

          {isOverdue && !isDone && (
            <span className="inline-flex items-center rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-medium text-rose-700">
              Overdue
            </span>
          )}
        </div>

        {task.notes && (
          <p
            className={`mt-1 break-words text-xs leading-relaxed whitespace-pre-line ${
              isDone ? "text-slate-500" : "text-slate-600"
            }`}
          >
            {task.notes}
          </p>
        )}

        <div className="mt-1.5 flex flex-wrap items-center gap-3 text-xs text-slate-600">
          <span className="inline-flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" aria-hidden="true" />
            {localDateLabel
              ? `${localDateLabel} · ${localTimeLabel}`
              : localTimeLabel}
          </span>
        </div>
      </div>

      <div className="flex shrink-0 items-center">
        <button
          type="button"
          onClick={() => onEdit(task)}
          aria-label={`Edit "${task.title}"`}
          className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
        >
          <Pencil className="h-4 w-4" aria-hidden="true" />
        </button>
        <button
          type="button"
          onClick={() => onDelete(task)}
          aria-label={`Delete "${task.title}"`}
          className="flex h-11 w-11 items-center justify-center rounded-lg text-slate-500 hover:bg-rose-50 hover:text-rose-600 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-rose-600"
        >
          <Trash2 className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
