"use client";

import { useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import {
  getLocalDateFromUtcIso,
  getLocalTimeFromUtcIso,
  getTodayLocalDate,
} from "@/lib/timezone";
import { taskFieldsSchema } from "@/lib/validations/task";
import type { Task, TaskRecurrence } from "@/types/database";

interface TaskFormModalProps {
  mode: "create" | "edit";
  timezone: string;
  initialTask?: Task;
  onClose: () => void;
  onSaved: (task: Task, currentStreak?: number) => void;
}

interface FieldErrors {
  title?: string;
  notes?: string;
  date?: string;
  time?: string;
  recurrence?: string;
}

export function TaskFormModal({
  mode,
  timezone,
  initialTask,
  onClose,
  onSaved,
}: TaskFormModalProps) {
  const defaultDate = initialTask
    ? getLocalDateFromUtcIso(initialTask.scheduled_at, timezone)
    : getTodayLocalDate(timezone);
  const defaultTime = initialTask
    ? getLocalTimeFromUtcIso(initialTask.scheduled_at, timezone)
    : "09:00";

  const [title, setTitle] = useState(initialTask?.title ?? "");
  const [notes, setNotes] = useState(initialTask?.notes ?? "");
  const [date, setDate] = useState(defaultDate);
  const [time, setTime] = useState(defaultTime);
  const [recurrence, setRecurrence] = useState<TaskRecurrence>(
    initialTask?.recurrence ?? "none",
  );
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    setFieldErrors({});

    const parsed = taskFieldsSchema.safeParse({
      title,
      notes,
      date,
      time,
      recurrence,
    });

    if (!parsed.success) {
      const nextErrors: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0];
        if (
          key === "title" ||
          key === "notes" ||
          key === "date" ||
          key === "time" ||
          key === "recurrence"
        ) {
          if (!nextErrors[key]) {
            nextErrors[key] = issue.message;
          }
        }
      }
      setFieldErrors(nextErrors);
      setFormError(parsed.error.issues[0]?.message ?? "Please fix the form errors.");
      return;
    }

    setSubmitting(true);
    try {
      const endpoint =
        mode === "create"
          ? "/api/tasks"
          : `/api/tasks/${encodeURIComponent(initialTask?.id ?? "")}`;
      const method = mode === "create" ? "POST" : "PATCH";

      const response = await fetch(endpoint, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: parsed.data.title,
          notes: parsed.data.notes ?? "",
          date: parsed.data.date,
          time: parsed.data.time,
          recurrence: parsed.data.recurrence,
        }),
      });

      const payload = (await response.json()) as {
        task?: Task;
        currentStreak?: number;
        error?: string;
      };

      if (!response.ok || !payload.task) {
        setFormError(payload.error ?? "Could not save task.");
        return;
      }

      onSaved(payload.task, payload.currentStreak);
    } catch {
      setFormError("Network error while saving task. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="task-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
          <div>
            <h2
              id="task-modal-title"
              className="text-lg font-semibold text-slate-900"
            >
              {mode === "create" ? "Add Task" : "Edit Task"}
            </h2>
            <p className="text-xs text-slate-500">
              Times are entered in your profile timezone ({timezone})
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close modal"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {formError && <Alert variant="error">{formError}</Alert>}

          <Input
            label="Title"
            name="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Review weekly sprint goals"
            error={fieldErrors.title}
            disabled={submitting}
            autoFocus
            required
          />

          <div className="space-y-1.5">
            <label
              htmlFor="task-notes"
              className="block text-sm font-medium text-slate-700"
            >
              Notes <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <textarea
              id="task-notes"
              name="notes"
              rows={3}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add helpful context or links..."
              disabled={submitting}
              className={`block w-full rounded-lg border bg-white px-3.5 py-2 text-sm text-slate-900 shadow-xs placeholder:text-slate-400 focus:outline-none focus:ring-2 ${
                fieldErrors.notes
                  ? "border-rose-400 focus:border-rose-500 focus:ring-rose-200"
                  : "border-slate-300 focus:border-indigo-500 focus:ring-indigo-200"
              }`}
            />
            {fieldErrors.notes && (
              <p className="text-xs text-rose-600">{fieldErrors.notes}</p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <Input
              label="Date"
              name="date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              error={fieldErrors.date}
              disabled={submitting}
              required
            />

            <Input
              label="Time"
              name="time"
              type="time"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              error={fieldErrors.time}
              disabled={submitting}
              required
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="task-recurrence"
              className="block text-sm font-medium text-slate-700"
            >
              Recurrence
            </label>
            <select
              id="task-recurrence"
              name="recurrence"
              value={recurrence}
              onChange={(e) => setRecurrence(e.target.value as TaskRecurrence)}
              disabled={submitting}
              className="block w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm text-slate-900 shadow-xs focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            >
              <option value="none">One-time (no repeat)</option>
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
            </select>
            {fieldErrors.recurrence && (
              <p className="text-xs text-rose-600">{fieldErrors.recurrence}</p>
            )}
          </div>

          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" loading={submitting}>
              {mode === "create" ? "Create task" : "Save changes"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
