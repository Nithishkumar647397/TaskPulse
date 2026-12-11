"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Award,
  BarChart3,
  Calendar,
  Check,
  CheckCircle2,
  Flame,
  TrendingUp,
  X,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Card, CardContent, CardHeader } from "@/components/ui/Card";
import type {
  HeatmapDay,
  HeatmapLevel,
  TrackerSummary,
} from "@/lib/stats/tracker";

interface TrackerClientProps {
  summary: TrackerSummary;
}

const HEATMAP_COLORS: Record<HeatmapLevel, string> = {
  none: "bg-slate-100 border-slate-200/70",
  low: "bg-emerald-200 border-emerald-300/70",
  medium: "bg-emerald-400 border-emerald-500/70",
  high: "bg-emerald-600 border-emerald-700/70",
};

const WEEKDAY_LABELS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function TrackerClient({ summary }: TrackerClientProps) {
  const [selectedDay, setSelectedDay] = useState<HeatmapDay | null>(null);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">
          Personal Tracker
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Streaks, daily consistency, and completion rates in your timezone (
          {summary.timezone}).
        </p>
      </div>

      {!summary.hasAnyData && (
        <Alert variant="info" title="Welcome to your Personal Tracker">
          You don&apos;t have any tracked task history yet. Add and complete a
          task on your{" "}
          <Link href="/dashboard" className="font-semibold underline">
            Dashboard
          </Link>{" "}
          to start building your streak and lighting up your activity heatmap.
        </Alert>
      )}

      {/* Summary Metric Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        <MetricCard
          icon={Flame}
          iconColor="bg-amber-50 text-amber-600"
          label="Current Streak"
          value={`${summary.currentStreak} ${summary.currentStreak === 1 ? "day" : "days"}`}
          hint="Consecutive active days"
        />
        <MetricCard
          icon={Award}
          iconColor="bg-indigo-50 text-indigo-600"
          label="Longest Streak"
          value={`${summary.longestStreak} ${summary.longestStreak === 1 ? "day" : "days"}`}
          hint="All-time personal best"
        />
        <MetricCard
          icon={CheckCircle2}
          iconColor="bg-emerald-50 text-emerald-600"
          label="Done This Week"
          value={String(summary.thisWeekCompleted)}
          hint={`of ${summary.thisWeekTotal} scheduled`}
        />
        <MetricCard
          icon={TrendingUp}
          iconColor="bg-sky-50 text-sky-600"
          label="Week Rate"
          value={`${summary.thisWeekRate}%`}
          hint={
            summary.thisWeekTotal === 0
              ? "No tasks scheduled yet"
              : `${summary.thisWeekCompleted}/${summary.thisWeekTotal} completed`
          }
        />
        <MetricCard
          icon={Calendar}
          iconColor="bg-violet-50 text-violet-600"
          label="Month Rate"
          value={`${summary.thisMonthRate}%`}
          hint={
            summary.thisMonthTotal === 0
              ? "No tasks scheduled yet"
              : `${summary.thisMonthCompleted}/${summary.thisMonthTotal} completed`
          }
        />
      </div>

      {/* Last 7 Days Strip */}
      <Card>
        <CardHeader>
          <h2 className="text-base font-semibold text-slate-900">
            Last 7 Days
          </h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Days with at least 1 completed task earn a check.
          </p>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-7 gap-2">
            {summary.last7Days.map((day) => (
              <div
                key={day.date}
                title={`${day.date}: ${day.completed}/${day.total} completed`}
                className={`flex flex-col items-center rounded-xl border p-2.5 text-center ${
                  day.isToday
                    ? "border-indigo-300 bg-indigo-50/40"
                    : "border-slate-200 bg-white"
                }`}
              >
                <span className="text-[11px] font-medium text-slate-500">
                  {day.dayShort}
                </span>
                <span className="text-xs font-semibold text-slate-800">
                  {day.dayNum}
                </span>
                <div
                  className={`mt-2 flex h-7 w-7 items-center justify-center rounded-full ${
                    day.qualified
                      ? "bg-emerald-100 text-emerald-700"
                      : "bg-slate-100 text-slate-400"
                  }`}
                >
                  {day.qualified ? (
                    <Check className="h-4 w-4 stroke-[2.5]" aria-label="Completed" />
                  ) : (
                    <X className="h-3.5 w-3.5" aria-label="No completions" />
                  )}
                </div>
                <span className="mt-1 text-[10px] text-slate-500">
                  {day.completed}/{day.total}
                </span>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* 12-Week Activity Heatmap */}
      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              12-Week Activity Heatmap
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Hover or tap any square to inspect completed vs. scheduled tasks.
            </p>
          </div>
          <div className="flex items-center gap-1.5 text-[11px] text-slate-500">
            <span>Less</span>
            <span className="h-3 w-3 rounded-xs border bg-slate-100 border-slate-200" />
            <span className="h-3 w-3 rounded-xs border bg-emerald-200 border-emerald-300" />
            <span className="h-3 w-3 rounded-xs border bg-emerald-400 border-emerald-500" />
            <span className="h-3 w-3 rounded-xs border bg-emerald-600 border-emerald-700" />
            <span>More</span>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="overflow-x-auto pb-2">
            <div className="inline-flex items-start gap-2 min-w-max">
              <div className="grid grid-rows-7 gap-1.5 pr-1 text-[10px] text-slate-400">
                {WEEKDAY_LABELS.map((dayLabel, idx) => (
                  <div key={dayLabel} className="flex h-4 items-center">
                    {idx % 2 === 0 ? dayLabel : ""}
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-12 gap-1.5">
                {summary.heatmapWeeks.map((week, weekIdx) => (
                  <div key={weekIdx} className="grid grid-rows-7 gap-1.5">
                    {week.map((day) => {
                      const tooltip = day.isFuture
                        ? `${day.label} (upcoming)`
                        : `${day.label}: ${day.completed} completed / ${day.total} total`;

                      return (
                        <button
                          key={day.date}
                          type="button"
                          disabled={day.isFuture}
                          title={tooltip}
                          aria-label={tooltip}
                          onMouseEnter={() => setSelectedDay(day)}
                          onFocus={() => setSelectedDay(day)}
                          onClick={() => setSelectedDay(day)}
                          className={`h-4 w-4 rounded-xs border transition-transform focus:outline-none focus:ring-2 focus:ring-indigo-500 ${
                            day.isFuture
                              ? "border-dashed border-slate-200 bg-transparent opacity-40 cursor-default"
                              : `${HEATMAP_COLORS[day.level]} hover:scale-110 cursor-pointer`
                          }`}
                        />
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="rounded-lg bg-slate-50 px-3.5 py-2 text-xs text-slate-600">
            {selectedDay ? (
              <span>
                <strong className="text-slate-900">{selectedDay.label}:</strong>{" "}
                {selectedDay.completed} completed out of {selectedDay.total}{" "}
                scheduled
              </span>
            ) : (
              <span>
                Select or hover over any day cell to view completion details.
              </span>
            )}
          </div>
        </CardContent>
      </Card>

      {/* 8-Week Completion % Bar Chart */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">
              Weekly Completion Rate (Last 8 Weeks)
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Percentage of scheduled tasks completed each week.
          </p>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-8 items-end gap-2 sm:gap-4 pt-4">
            {summary.weeklyBars.map((week) => {
              const barHeightPercent =
                week.total === 0 ? 0 : Math.max(6, week.percentage);
              return (
                <div
                  key={week.weekStart}
                  title={`Week of ${week.label}: ${week.percentage}% (${week.completed}/${week.total})`}
                  className="flex flex-col items-center gap-2"
                >
                  <span className="text-[11px] font-semibold text-slate-700">
                    {week.total === 0 ? "0%" : `${week.percentage}%`}
                  </span>
                  <div className="flex h-36 w-full max-w-10 items-end rounded-lg bg-slate-100 p-1">
                    <div
                      style={{ height: `${barHeightPercent}%` }}
                      className={`w-full rounded-md transition-all ${
                        week.total === 0
                          ? "bg-slate-200"
                          : week.percentage >= 80
                            ? "bg-emerald-500"
                            : week.percentage >= 50
                              ? "bg-indigo-500"
                              : "bg-amber-400"
                      }`}
                    />
                  </div>
                  <div className="text-center">
                    <p className="text-[10px] font-medium text-slate-600 leading-tight">
                      {week.label}
                    </p>
                    <p className="text-[10px] text-slate-400">
                      {week.completed}/{week.total}
                    </p>
                  </div>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

interface MetricCardProps {
  icon: typeof Flame;
  iconColor: string;
  label: string;
  value: string;
  hint: string;
}

function MetricCard({
  icon: Icon,
  iconColor,
  label,
  value,
  hint,
}: MetricCardProps) {
  return (
    <Card>
      <CardContent className="p-5">
        <div className="flex items-center gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${iconColor}`}
          >
            <Icon className="h-5 w-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-500 truncate">
              {label}
            </p>
            <p className="text-xl font-bold text-slate-900">{value}</p>
          </div>
        </div>
        <p className="mt-2 text-xs text-slate-500 truncate">{hint}</p>
      </CardContent>
    </Card>
  );
}
