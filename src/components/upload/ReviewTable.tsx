"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  Plus,
  Trash2,
  XCircle,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import type { ReviewRowPayload } from "@/app/api/uploads/extract/route";
import { taskFieldsSchema } from "@/lib/validations/task";
import type { TaskRecurrence } from "@/types/database";

export interface EditableReviewRow {
  id: string;
  selected: boolean;
  title: string;
  date: string;
  time: string;
  recurrence: TaskRecurrence;
  notes: string;
  confidence: number;
  reviewedLowConfidence: boolean;
  isDuplicate: boolean;
}

interface ReviewTableProps {
  uploadId: string;
  initialRows: ReviewRowPayload[];
  truncated: boolean;
  rowsTruncated: boolean;
  timezone: string;
  todayLocalDate: string;
  onConfirmed: (createdCount: number) => void;
  onCancelled: () => void;
}

function createInitialEditableRows(
  rows: ReviewRowPayload[],
): EditableReviewRow[] {
  return rows.map((row) => ({
    id: row.id,
    selected: !row.isDuplicate,
    title: row.title,
    date: row.date ?? "",
    time: row.time ?? "",
    recurrence: row.recurrence,
    notes: row.notes ?? "",
    confidence: row.confidence,
    reviewedLowConfidence: row.confidence >= 0.7,
    isDuplicate: row.isDuplicate,
  }));
}

interface RowEvaluation {
  needsAttention: boolean;
  reasons: string[];
  isPastDate: boolean;
  canApproveConfidenceOnly: boolean;
}

function evaluateRow(
  row: EditableReviewRow,
  todayLocalDate: string,
): RowEvaluation {
  const reasons: string[] = [];

  if (!row.title.trim()) {
    reasons.push("Missing title");
  }
  if (!row.date.trim()) {
    reasons.push("Missing date");
  }
  if (!row.time.trim()) {
    reasons.push("Missing time");
  }

  const schemaCheck = taskFieldsSchema.safeParse({
    title: row.title,
    notes: row.notes,
    date: row.date,
    time: row.time,
    recurrence: row.recurrence,
  });

  if (!schemaCheck.success && reasons.length === 0) {
    reasons.push(schemaCheck.error.issues[0]?.message ?? "Invalid value");
  }

  const hasLowConfidence = !row.reviewedLowConfidence && row.confidence < 0.7;
  if (hasLowConfidence) {
    reasons.push("Low confidence — review or edit");
  }

  const isPastDate =
    /^\d{4}-\d{2}-\d{2}$/.test(row.date) && row.date < todayLocalDate;

  return {
    needsAttention: reasons.length > 0,
    reasons,
    isPastDate,
    canApproveConfidenceOnly: hasLowConfidence && schemaCheck.success,
  };
}

export function ReviewTable({
  uploadId,
  initialRows,
  truncated,
  rowsTruncated,
  timezone,
  todayLocalDate,
  onConfirmed,
  onCancelled,
}: ReviewTableProps) {
  const [rows, setRows] = useState<EditableReviewRow[]>(() =>
    createInitialEditableRows(initialRows),
  );
  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const evaluations = useMemo(
    () => rows.map((row) => evaluateRow(row, todayLocalDate)),
    [rows, todayLocalDate],
  );

  const selectedCount = rows.filter((r) => r.selected).length;
  const blockingSelectedCount = rows.filter(
    (r, idx) => r.selected && evaluations[idx]?.needsAttention,
  ).length;
  const duplicateCount = rows.filter((r) => r.isDuplicate).length;
  const pastCount = rows.filter(
    (r, idx) => r.selected && evaluations[idx]?.isPastDate,
  ).length;

  function updateRow(
    id: string,
    patch: Partial<EditableReviewRow>,
    markReviewed = true,
  ) {
    setRows((prev) =>
      prev.map((row) =>
        row.id === id
          ? {
              ...row,
              ...patch,
              reviewedLowConfidence: markReviewed
                ? true
                : row.reviewedLowConfidence,
            }
          : row,
      ),
    );
  }

  function deleteRow(id: string) {
    setRows((prev) => prev.filter((row) => row.id !== id));
  }

  function addBlankRow() {
    setRows((prev) => [
      ...prev,
      {
        id: `manual-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        selected: true,
        title: "",
        date: todayLocalDate,
        time: "09:00",
        recurrence: "none",
        notes: "",
        confidence: 1,
        reviewedLowConfidence: true,
        isDuplicate: false,
      },
    ]);
  }

  async function handleConfirm() {
    setError(null);
    if (selectedCount === 0) {
      setError("Select at least one task to create.");
      return;
    }
    if (blockingSelectedCount > 0) {
      setError(
        "Fix, review, or remove all selected rows marked 'Needs attention' before confirming.",
      );
      return;
    }

    const selectedTasks = rows
      .filter((r) => r.selected)
      .map((r) => ({
        title: r.title.trim(),
        notes: r.notes.trim(),
        date: r.date.trim(),
        time: r.time.trim(),
        recurrence: r.recurrence,
      }));

    setSubmitting(true);
    try {
      const response = await fetch("/api/uploads/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          uploadId,
          tasks: selectedTasks,
        }),
      });

      const payload = (await response.json()) as {
        createdCount?: number;
        error?: string;
      };

      if (!response.ok) {
        setError(payload.error ?? "Failed to save confirmed tasks.");
        return;
      }

      onConfirmed(payload.createdCount ?? selectedTasks.length);
    } catch {
      setError("Network error while saving tasks. Nothing was saved.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCancel() {
    setCancelling(true);
    setError(null);
    try {
      await fetch("/api/uploads/cancel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ uploadId }),
      });
    } catch {
      // Proceed resetting UI cleanly
    } finally {
      setCancelling(false);
      onCancelled();
    }
  }

  return (
    <Card>
      <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">
            Review Extracted Tasks
          </h2>
          <p className="mt-0.5 text-sm text-slate-600">
            Nothing is saved yet. Edit any field, fix highlighted rows, or
            remove items before confirming ({timezone}).
          </p>
        </div>

        <Button
          type="button"
          variant="secondary"
          size="sm"
          onClick={addBlankRow}
          disabled={submitting || cancelling}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          Add row
        </Button>
      </CardHeader>

      <CardContent className="space-y-4">
        {truncated && (
          <Alert variant="warning" title="Task limit applied">
            Extraction was capped at 200 tasks for this upload. Remaining items
            in the file were truncated.
          </Alert>
        )}

        {rowsTruncated && (
          <Alert variant="info" title="Spreadsheet rows capped">
            Only the first 500 non-empty spreadsheet rows were sent for
            extraction.
          </Alert>
        )}

        {duplicateCount > 0 && (
          <Alert variant="warning" title="Possible duplicates detected">
            {duplicateCount}{" "}
            {duplicateCount === 1 ? "row matches" : "rows match"} an existing
            task with the same title, date, and time and{" "}
            {duplicateCount === 1 ? "was" : "were"} unchecked by default.
          </Alert>
        )}

        {pastCount > 0 && (
          <Alert variant="warning" title="Past dates selected">
            {pastCount} selected {pastCount === 1 ? "row is" : "rows are"}{" "}
            scheduled in the past (before {todayLocalDate}).
          </Alert>
        )}

        {blockingSelectedCount > 0 && (
          <Alert variant="error" title="Rows need attention">
            {blockingSelectedCount} selected{" "}
            {blockingSelectedCount === 1 ? "row needs" : "rows need"} attention
            (missing date/time or low confidence). Fix or delete{" "}
            {blockingSelectedCount === 1 ? "it" : "them"} to enable Confirm.
          </Alert>
        )}

        {error && (
          <Alert variant="error" title="Could not confirm tasks">
            {error}
          </Alert>
        )}

        {rows.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500">
            No rows left in the review table. Add a row manually or cancel this
            upload.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-[820px] w-full divide-y divide-slate-200 text-sm">
              <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="w-10 px-3 py-3 text-center">Save</th>
                  <th className="px-3 py-3">Title</th>
                  <th className="w-40 px-3 py-3">Date</th>
                  <th className="w-32 px-3 py-3">Time</th>
                  <th className="w-36 px-3 py-3">Recurrence</th>
                  <th className="px-3 py-3">Notes</th>
                  <th className="w-44 px-3 py-3">Status</th>
                  <th className="w-12 px-3 py-3 text-center">Del</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 bg-white">
                {rows.map((row, index) => {
                  const evalResult = evaluations[index];
                  const isAttention =
                    row.selected && evalResult?.needsAttention;

                  return (
                    <tr
                      key={row.id}
                      className={
                        isAttention
                          ? "bg-rose-50/50"
                          : !row.selected
                            ? "bg-slate-50/60 opacity-70"
                            : ""
                      }
                    >
                      <td className="px-3 py-2.5 text-center align-top">
                        <input
                          type="checkbox"
                          checked={row.selected}
                          onChange={(e) =>
                            updateRow(
                              row.id,
                              { selected: e.target.checked },
                              false,
                            )
                          }
                          aria-label={`Include row ${row.title || index + 1}`}
                          className="mt-2 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
                        />
                      </td>

                      <td className="px-3 py-2.5 align-top">
                        <input
                          type="text"
                          value={row.title}
                          onChange={(e) =>
                            updateRow(row.id, { title: e.target.value })
                          }
                          placeholder="Task title"
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </td>

                      <td className="px-3 py-2.5 align-top">
                        <input
                          type="date"
                          value={row.date}
                          onChange={(e) =>
                            updateRow(row.id, { date: e.target.value })
                          }
                          className={`w-full rounded-lg border bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-1 ${
                            !row.date.trim()
                              ? "border-rose-400 focus:border-rose-500 focus:ring-rose-400"
                              : "border-slate-300 focus:border-indigo-500 focus:ring-indigo-500"
                          }`}
                        />
                      </td>

                      <td className="px-3 py-2.5 align-top">
                        <input
                          type="time"
                          value={row.time}
                          onChange={(e) =>
                            updateRow(row.id, { time: e.target.value })
                          }
                          className={`w-full rounded-lg border bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:outline-none focus:ring-1 ${
                            !row.time.trim()
                              ? "border-rose-400 focus:border-rose-500 focus:ring-rose-400"
                              : "border-slate-300 focus:border-indigo-500 focus:ring-indigo-500"
                          }`}
                        />
                      </td>

                      <td className="px-3 py-2.5 align-top">
                        <select
                          value={row.recurrence}
                          onChange={(e) =>
                            updateRow(row.id, {
                              recurrence: e.target.value as TaskRecurrence,
                            })
                          }
                          className="w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        >
                          <option value="none">One-time</option>
                          <option value="daily">Daily</option>
                          <option value="weekly">Repeat every week</option>
                        </select>
                      </td>

                      <td className="px-3 py-2.5 align-top">
                        <input
                          type="text"
                          value={row.notes}
                          onChange={(e) =>
                            updateRow(row.id, { notes: e.target.value })
                          }
                          placeholder="Optional notes"
                          className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                        />
                      </td>

                      <td className="px-3 py-2.5 align-top space-y-1">
                        {evalResult?.needsAttention && (
                          <div className="space-y-1">
                            <span className="inline-flex items-center gap-1 rounded-full bg-rose-100 px-2 py-0.5 text-[11px] font-semibold text-rose-700">
                              <AlertTriangle className="h-3 w-3" />
                              Needs attention
                            </span>
                            <p className="text-[11px] text-rose-700">
                              {evalResult.reasons.join(", ")}
                            </p>
                            {evalResult.canApproveConfidenceOnly && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateRow(
                                    row.id,
                                    { reviewedLowConfidence: true },
                                    true,
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded bg-white px-2 py-0.5 text-[11px] font-medium text-indigo-700 border border-indigo-200 hover:bg-indigo-50"
                              >
                                <Check className="h-3 w-3" />
                                Looks right
                              </button>
                            )}
                          </div>
                        )}

                        {evalResult?.isPastDate && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                            Past date
                          </span>
                        )}

                        {row.isDuplicate && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                            Possible duplicate
                          </span>
                        )}

                        {!evalResult?.needsAttention &&
                          !evalResult?.isPastDate &&
                          !row.isDuplicate && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                              Ready
                            </span>
                          )}
                      </td>

                      <td className="px-3 py-2.5 text-center align-top">
                        <button
                          type="button"
                          onClick={() => deleteRow(row.id)}
                          aria-label={`Delete row ${row.title || index + 1}`}
                          className="mt-1 rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex flex-col gap-3 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-sm font-medium text-slate-700">
            <strong>{selectedCount}</strong>{" "}
            {selectedCount === 1 ? "task" : "tasks"} will be created.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="button"
              variant="secondary"
              loading={cancelling}
              disabled={submitting}
              onClick={handleCancel}
            >
              <XCircle className="h-4 w-4" aria-hidden="true" />
              Cancel
            </Button>

            <Button
              type="button"
              loading={submitting}
              disabled={
                cancelling || selectedCount === 0 || blockingSelectedCount > 0
              }
              onClick={handleConfirm}
            >
              Confirm &amp; Save ({selectedCount})
            </Button>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}
