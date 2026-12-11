"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { DateTime } from "luxon";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Search,
  X,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card, CardContent } from "@/components/ui/Card";
import {
  formatCompletionTiming,
  type CompletedTasksPageResult,
} from "@/lib/stats/completed";
import { normalizeTimezone } from "@/lib/timezone";

interface CompletedClientProps {
  initialData: CompletedTasksPageResult;
  timezone: string;
}

export function CompletedClient({
  initialData,
  timezone,
}: CompletedClientProps) {
  const safeTz = normalizeTimezone(timezone);
  const [data, setData] = useState<CompletedTasksPageResult>(initialData);
  const [search, setSearch] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasActiveFilters =
    search.trim().length > 0 || fromDate.length > 0 || toDate.length > 0;

  async function fetchPage(
    nextPage: number,
    overrides?: { search?: string; fromDate?: string; toDate?: string },
  ) {
    const q = (overrides?.search ?? search).trim();
    const from = overrides?.fromDate ?? fromDate;
    const to = overrides?.toDate ?? toDate;

    setLoading(true);
    setError(null);

    try {
      const params = new URLSearchParams();
      params.set("page", String(nextPage));
      if (q) params.set("q", q);
      if (from) params.set("from", from);
      if (to) params.set("to", to);

      const response = await fetch(`/api/completed?${params.toString()}`);
      const payload = (await response.json()) as CompletedTasksPageResult & {
        error?: string;
      };

      if (!response.ok) {
        setError(payload.error ?? "Failed to load completed tasks.");
        return;
      }

      setData({
        tasks: payload.tasks,
        totalCount: payload.totalCount,
        page: payload.page,
        pageSize: payload.pageSize,
        totalPages: payload.totalPages,
      });
    } catch {
      setError("Network error while loading completed tasks.");
    } finally {
      setLoading(false);
    }
  }

  function handleFilterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void fetchPage(1);
  }

  function handleClearFilters() {
    setSearch("");
    setFromDate("");
    setToDate("");
    void fetchPage(1, { search: "", fromDate: "", toDate: "" });
  }

  function formatDateTime(iso: string | null): string {
    if (!iso) return "—";
    const dt = DateTime.fromISO(iso, { zone: "utc" }).setZone(safeTz);
    if (!dt.isValid) return "—";
    return dt.toFormat("ccc, LLL d, yyyy · h:mm a");
  }

  const startItem =
    data.totalCount === 0 ? 0 : (data.page - 1) * data.pageSize + 1;
  const endItem = Math.min(data.totalCount, data.page * data.pageSize);

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Completed Tasks
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            History of finished work in your timezone ({safeTz}).
          </p>
        </div>

        <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          {data.totalCount} {data.totalCount === 1 ? "task" : "tasks"}
        </span>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="p-4 sm:p-5">
          <form
            onSubmit={handleFilterSubmit}
            className="grid gap-3 sm:grid-cols-2 lg:grid-cols-12 lg:items-end"
          >
            <div className="lg:col-span-5">
              <label
                htmlFor="completed-search"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                Search title
              </label>
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400"
                  aria-hidden="true"
                />
                <input
                  id="completed-search"
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search completed tasks..."
                  className="block w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                />
              </div>
            </div>

            <div className="lg:col-span-2">
              <label
                htmlFor="completed-from"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                From date
              </label>
              <input
                id="completed-from"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>

            <div className="lg:col-span-2">
              <label
                htmlFor="completed-to"
                className="block text-xs font-medium text-slate-600 mb-1"
              >
                To date
              </label>
              <input
                id="completed-to"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>

            <div className="flex items-center gap-2 lg:col-span-3">
              <Button type="submit" loading={loading} className="flex-1">
                Apply
              </Button>
              {hasActiveFilters && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleClearFilters}
                  disabled={loading}
                  aria-label="Clear filters"
                >
                  <X className="h-4 w-4" />
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {error && (
        <Alert variant="error" title="Could not load history">
          {error}
        </Alert>
      )}

      {/* Results */}
      {data.tasks.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center py-12 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-500">
              <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
            </div>
            <h2 className="mt-4 text-base font-semibold text-slate-900">
              {hasActiveFilters
                ? "No completed tasks match these filters"
                : "No completed tasks yet"}
            </h2>
            <p className="mt-1 max-w-sm text-sm text-slate-500">
              {hasActiveFilters
                ? "Try widening your date range or clearing your search."
                : "Once you check off tasks on your Dashboard or via email reminders, they will appear here."}
            </p>
            {hasActiveFilters ? (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="mt-4"
                onClick={handleClearFilters}
              >
                Clear filters
              </Button>
            ) : (
              <Link
                href="/dashboard"
                className="mt-4 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
              >
                Go to Dashboard
              </Link>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {data.tasks.map((task) => {
            const delta = formatCompletionTiming(
              task.scheduled_at,
              task.completed_at,
            );
            const deltaBadgeClass =
              delta.tone === "early"
                ? "bg-emerald-50 text-emerald-700"
                : delta.tone === "late"
                  ? "bg-amber-50 text-amber-800"
                  : "bg-slate-100 text-slate-700";

            return (
              <Card key={task.id}>
                <CardContent className="p-4 sm:p-5">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <CheckCircle2
                          className="h-4 w-4 shrink-0 text-emerald-600"
                          aria-hidden="true"
                        />
                        <h3 className="text-sm font-semibold text-slate-900">
                          {task.title}
                        </h3>
                      </div>
                      {task.notes && (
                        <p className="mt-1 pl-6 text-xs text-slate-600 whitespace-pre-line">
                          {task.notes}
                        </p>
                      )}
                    </div>

                    <span
                      className={`inline-flex w-fit shrink-0 items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${deltaBadgeClass}`}
                    >
                      {delta.label}
                    </span>
                  </div>

                  <div className="mt-3 flex flex-col gap-1.5 pl-6 text-xs text-slate-500 sm:flex-row sm:flex-wrap sm:gap-5">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                      Scheduled: {formatDateTime(task.scheduled_at)}
                    </span>
                    <span className="inline-flex items-center gap-1.5">
                      <CheckCircle2
                        className="h-3.5 w-3.5 text-emerald-600"
                        aria-hidden="true"
                      />
                      Completed: {formatDateTime(task.completed_at)}
                    </span>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Pagination */}
      {data.totalCount > 0 && (
        <div className="flex flex-col items-center justify-between gap-3 border-t border-slate-200 pt-4 sm:flex-row">
          <p className="text-xs text-slate-600">
            Showing <strong>{startItem}</strong>–<strong>{endItem}</strong> of{" "}
            <strong>{data.totalCount}</strong>
          </p>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={loading || data.page <= 1}
              onClick={() => void fetchPage(data.page - 1)}
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
              Previous
            </Button>
            <span className="px-2 text-xs font-medium text-slate-600">
              Page {data.page} of {data.totalPages}
            </span>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={loading || data.page >= data.totalPages}
              onClick={() => void fetchPage(data.page + 1)}
            >
              Next
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
