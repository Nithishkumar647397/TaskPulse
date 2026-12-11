"use client";

import { useRef, useState, type DragEvent, type FormEvent } from "react";
import Link from "next/link";
import { DateTime } from "luxon";
import {
  CheckCircle2,
  ClipboardList,
  FileSpreadsheet,
  FileUp,
  History,
  Loader2,
  Sparkles,
} from "lucide-react";
import type { ReviewRowPayload } from "@/app/api/uploads/extract/route";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import { ReviewTable } from "@/components/upload/ReviewTable";
import { MAX_UPLOAD_SIZE_BYTES } from "@/lib/constants";
import { normalizeTimezone } from "@/lib/timezone";
import type { UploadRecord } from "@/types/database";

interface UploadClientProps {
  initialUploads: UploadRecord[];
  timezone: string;
}

interface ReviewSessionState {
  uploadId: string;
  tasks: ReviewRowPayload[];
  truncated: boolean;
  rowsTruncated: boolean;
  timezone: string;
  todayLocalDate: string;
}

const ACCEPTED_EXTENSIONS = ".xlsx,.xls,.csv,.pdf,.png,.jpg,.jpeg";

const STATUS_BADGE: Record<UploadRecord["status"], string> = {
  pending: "bg-slate-100 text-slate-700",
  processing: "bg-indigo-50 text-indigo-700",
  review: "bg-amber-50 text-amber-800",
  extracted: "bg-amber-50 text-amber-800",
  confirmed: "bg-emerald-50 text-emerald-700",
  cancelled: "bg-slate-100 text-slate-500",
  failed: "bg-rose-50 text-rose-700",
};

export function UploadClient({ initialUploads, timezone }: UploadClientProps) {
  const safeTz = normalizeTimezone(timezone);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [tab, setTab] = useState<"file" | "text">("file");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [pastedText, setPastedText] = useState("");
  const [dragging, setDragging] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [reviewSession, setReviewSession] =
    useState<ReviewSessionState | null>(null);
  const [confirmedCount, setConfirmedCount] = useState<number | null>(null);
  const [history, setHistory] = useState<UploadRecord[]>(initialUploads);

  async function refreshHistory() {
    try {
      const response = await fetch("/api/uploads");
      if (!response.ok) return;
      const payload = (await response.json()) as { uploads?: UploadRecord[] };
      if (payload.uploads) {
        setHistory(payload.uploads);
      }
    } catch {
      // Non-critical history refresh failure
    }
  }

  function handleChosenFile(file: File | null) {
    setError(null);
    setConfirmedCount(null);
    if (!file) {
      setSelectedFile(null);
      return;
    }

    if (file.size === 0) {
      setSelectedFile(null);
      setError(
        "This file is empty (0 bytes). Choose a non-empty schedule file or add tasks manually.",
      );
      return;
    }

    if (file.size > MAX_UPLOAD_SIZE_BYTES) {
      setSelectedFile(null);
      setError(
        "File exceeds the 10 MB size limit. Please upload a smaller file.",
      );
      return;
    }

    setSelectedFile(file);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    const dropped = event.dataTransfer.files?.[0] ?? null;
    handleChosenFile(dropped);
  }

  async function handleExtract(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setConfirmedCount(null);

    if (tab === "file" && !selectedFile) {
      setError("Please select or drop a file first.");
      return;
    }
    if (tab === "text" && !pastedText.trim()) {
      setError("Please paste your schedule or task list first.");
      return;
    }

    setExtracting(true);
    try {
      let response: Response;
      if (tab === "file" && selectedFile) {
        const formData = new FormData();
        formData.append("file", selectedFile);
        response = await fetch("/api/uploads/extract", {
          method: "POST",
          body: formData,
        });
      } else {
        response = await fetch("/api/uploads/extract", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ text: pastedText }),
        });
      }

      const payload = (await response.json()) as ReviewSessionState & {
        error?: string;
      };

      await refreshHistory();

      if (!response.ok) {
        setError(
          payload.error ?? "Extraction failed. Try adding tasks manually.",
        );
        return;
      }

      setReviewSession({
        uploadId: payload.uploadId,
        tasks: payload.tasks,
        truncated: payload.truncated,
        rowsTruncated: payload.rowsTruncated,
        timezone: payload.timezone,
        todayLocalDate: payload.todayLocalDate,
      });
    } catch {
      setError(
        "Network error while extracting tasks. Please try again or add tasks manually.",
      );
    } finally {
      setExtracting(false);
    }
  }

  function formatUploadTime(iso: string): string {
    const dt = DateTime.fromISO(iso, { zone: "utc" }).setZone(safeTz);
    return dt.isValid ? dt.toFormat("ccc, LLL d · h:mm a") : iso;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Upload Schedule
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Import Excel, CSV, PDF, images, or pasted text. Review every task
            before saving ({safeTz}).
          </p>
        </div>

        <Link
          href="/dashboard"
          className="inline-flex w-fit items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs hover:bg-slate-50"
        >
          Add tasks manually
        </Link>
      </div>

      {confirmedCount !== null && (
        <Alert variant="success" title="Tasks created">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <span>
              Saved <strong>{confirmedCount}</strong>{" "}
              {confirmedCount === 1 ? "task" : "tasks"} with reminders and daily
              stats updated.
            </span>
            <Link
              href="/dashboard"
              className="inline-flex w-fit rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
            >
              View on Dashboard
            </Link>
          </div>
        </Alert>
      )}

      {reviewSession ? (
        <ReviewTable
          uploadId={reviewSession.uploadId}
          initialRows={reviewSession.tasks}
          truncated={reviewSession.truncated}
          rowsTruncated={reviewSession.rowsTruncated}
          timezone={reviewSession.timezone}
          todayLocalDate={reviewSession.todayLocalDate}
          onConfirmed={(count) => {
            setReviewSession(null);
            setSelectedFile(null);
            setPastedText("");
            setConfirmedCount(count);
            void refreshHistory();
          }}
          onCancelled={() => {
            setReviewSession(null);
            void refreshHistory();
          }}
        />
      ) : (
        <Card>
          <CardHeader className="pb-0">
            <div className="flex gap-4 border-b border-slate-100">
              <button
                type="button"
                onClick={() => {
                  setTab("file");
                  setError(null);
                }}
                className={`inline-flex items-center gap-2 border-b-2 pb-3 text-sm font-medium transition-colors ${
                  tab === "file"
                    ? "border-indigo-600 text-indigo-600"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <FileUp className="h-4 w-4" aria-hidden="true" />
                Upload File
              </button>

              <button
                type="button"
                onClick={() => {
                  setTab("text");
                  setError(null);
                }}
                className={`inline-flex items-center gap-2 border-b-2 pb-3 text-sm font-medium transition-colors ${
                  tab === "text"
                    ? "border-indigo-600 text-indigo-600"
                    : "border-transparent text-slate-500 hover:text-slate-800"
                }`}
              >
                <ClipboardList className="h-4 w-4" aria-hidden="true" />
                Paste Text
              </button>
            </div>
          </CardHeader>

          <CardContent>
            {error && (
              <Alert variant="error" title="Extraction failed" className="mb-5">
                <p>{error}</p>
                <div className="mt-2">
                  <Link
                    href="/dashboard"
                    className="inline-flex items-center rounded-md bg-white px-2.5 py-1 text-xs font-semibold text-rose-800 border border-rose-200 hover:bg-rose-50"
                  >
                    Add tasks manually on Dashboard
                  </Link>
                </div>
              </Alert>
            )}

            <form onSubmit={handleExtract} className="space-y-5">
              {tab === "file" ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDragging(true);
                  }}
                  onDragLeave={() => setDragging(false)}
                  onDrop={handleDrop}
                  className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed px-6 py-10 text-center transition-colors ${
                    dragging
                      ? "border-indigo-500 bg-indigo-50/50"
                      : "border-slate-300 bg-slate-50/50 hover:border-slate-400"
                  }`}
                >
                  <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
                    <FileSpreadsheet className="h-6 w-6" aria-hidden="true" />
                  </div>
                  <p className="mt-3 text-sm font-medium text-slate-900">
                    Drag &amp; drop your schedule file here, or{" "}
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="text-indigo-600 hover:underline"
                    >
                      browse files
                    </button>
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    Accepted: .xlsx, .xls, .csv, .pdf, .png, .jpg/.jpeg &middot;
                    Max 10 MB
                  </p>

                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={ACCEPTED_EXTENSIONS}
                    className="sr-only"
                    onChange={(e) =>
                      handleChosenFile(e.target.files?.[0] ?? null)
                    }
                  />

                  {selectedFile && (
                    <div className="mt-4 inline-flex items-center gap-2 rounded-lg border border-indigo-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 shadow-xs">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      <span>{selectedFile.name}</span>
                      <span className="text-slate-400">
                        ({(selectedFile.size / 1024).toFixed(1)} KB)
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-2">
                  <label
                    htmlFor="pasted-schedule"
                    className="block text-sm font-medium text-slate-700"
                  >
                    Paste your daily or weekly plan
                  </label>
                  <textarea
                    id="pasted-schedule"
                    rows={8}
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    disabled={extracting}
                    placeholder={`Example:\nTomorrow 9:00 AM - Team standup\nMonday: Gym at 6:30 PM (weekly)\nFriday 14:00 - Submit weekly report`}
                    className="block w-full rounded-xl border border-slate-300 bg-white p-3.5 text-sm text-slate-900 shadow-xs placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                  />
                  <p className="text-xs text-slate-500">
                    Relative dates like &ldquo;tomorrow&rdquo; or
                    &ldquo;Monday&rdquo; resolve using {safeTz}.
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between gap-4">
                <p className="text-xs text-slate-500">
                  Uploaded files are processed in memory and deleted right after
                  extraction.
                </p>

                <Button type="submit" loading={extracting}>
                  {extracting ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Extracting...
                    </>
                  ) : (
                    <>
                      <Sparkles className="h-4 w-4" aria-hidden="true" />
                      Extract Tasks
                    </>
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}

      {/* Recent Uploads History */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-slate-600" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">
              Recent Uploads
            </h2>
          </div>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <p className="py-4 text-center text-sm text-slate-500">
              No uploads yet. Your last 10 uploads will appear here.
            </p>
          ) : (
            <div className="divide-y divide-slate-100">
              {history.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col gap-1.5 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-900">
                      {item.file_name}
                    </p>
                    <p className="text-xs text-slate-500">
                      {item.file_type.toUpperCase()} &middot;{" "}
                      {formatUploadTime(item.created_at)}
                    </p>
                  </div>

                  <div className="flex items-center gap-2.5">
                    {item.status === "confirmed" && (
                      <span className="text-xs text-slate-600">
                        {item.tasks_created}{" "}
                        {item.tasks_created === 1 ? "task" : "tasks"} created
                      </span>
                    )}
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ${STATUS_BADGE[item.status]}`}
                    >
                      {item.status}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
