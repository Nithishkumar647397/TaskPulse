"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Award,
  BarChart3,
  CalendarRange,
  Check,
  Circle,
  Flame,
  Minus,
  Repeat,
  Trophy,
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
          Daily (100% on-time), weekly (80%+ on-time), and recurring task
          streaks in {summary.timezone}.
        </p>
      </div>

      {!summary.hasAnyData && (
        <Alert variant="info" title="Welcome to your Personal Tracker">
          You don&apos;t have any tracked task history yet. Add and complete
          your scheduled tasks on time from your{" "}
          <Link href="/dashboard" className="font-semibold underline">
            Dashboard
          </Link>{" "}
          to build your daily, weekly, and recurring task streaks.
        </Alert>
      )}

      {/* 4 Streak Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          icon={Flame}
          iconColor="bg-amber-50 text-amber-600"
          label="Current Daily Streak"
          value={`${summary.currentDailyStreak} ${summary.currentDailyStreak === 1 ? "day" : "days"}`}
          hint="100% of scheduled tasks on time"
        />
        <MetricCard
          icon={Award}
          iconColor="bg-indigo-50 text-indigo-600"
          label="Longest Daily Streak"
          value={`${summary.longestDailyStreak} ${summary.longestDailyStreak === 1 ? "day" : "days"}`}
          hint="Best daily run"
        />
        <MetricCard
          icon={CalendarRange}
          iconColor="bg-emerald-50 text-emerald-600"
          label="Current Weekly Streak"
          value={`${summary.currentWeeklyStreak} ${summary.currentWeeklyStreak === 1 ? "week" : "weeks"}`}
          hint="80%+ completed on time (Mon–Sun)"
        />
        <MetricCard
          icon={Trophy}
          iconColor="bg-violet-50 text-violet-600"
          label="Longest Weekly Streak"
          value={`${summary.longestWeeklyStreak} ${summary.longestWeeklyStreak === 1 ? "week" : "weeks"}`}
          hint="Best weekly run"
        />
      </div>

      {/* Last 7 Days Strip */}
      <Card>
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Last 7 Days
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Every scheduled task for a day must be finished on time to qualify.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-emerald-100 text-emerald-700">
                <Check className="h-2.5 w-2.5 stroke-[2.5]" />
              </span>
              Qualifying
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-rose-100 text-rose-600">
                <X className="h-2.5 w-2.5 stroke-[2.5]" />
              </span>
              Broken
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full bg-slate-100 text-slate-500">
                <Minus className="h-2.5 w-2.5" />
              </span>
              Neutral (0)
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-flex h-4 w-4 items-center justify-center rounded-full border border-indigo-400 text-indigo-600">
                <Circle className="h-2 w-2" />
              </span>
              In progress
            </span>
          </div>
        </CardHeader>
        <CardContent className="px-3 sm:px-6">
          <div className="grid grid-cols-7 gap-1 sm:gap-2">
            {summary.last7Days.map((day) => {
              const badge =
                day.status === "qualifying"
                  ? {
                      className: "bg-emerald-100 text-emerald-700",
                      icon: (
                        <Check
                          className="h-4 w-4 stroke-[2.5]"
                          aria-label="Qualifying day"
                        />
                      ),
                    }
                  : day.status === "broken"
                    ? {
                        className: "bg-rose-100 text-rose-600",
                        icon: (
                          <X
                            className="h-4 w-4 stroke-[2.5]"
                            aria-label="Broken day"
                          />
                        ),
                      }
                    : day.status === "in_progress"
                      ? {
                          className:
                            "border-2 border-indigo-400 bg-white text-indigo-600",
                          icon: (
                            <Circle
                              className="h-2.5 w-2.5"
                              aria-label="In progress today"
                            />
                          ),
                        }
                      : {
                          className: "bg-slate-100 text-slate-400",
                          icon: (
                            <Minus
                              className="h-4 w-4"
                              aria-label="Neutral day (no tasks)"
                            />
                          ),
                        };

              return (
                <div
                  key={day.date}
                  title={`${day.date}: ${day.completedOnTime}/${day.total} on time (${day.status.replace("_", " ")})`}
                  className={`flex flex-col items-center rounded-xl border p-1.5 sm:p-2.5 text-center ${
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
                    className={`mt-2 flex h-7 w-7 items-center justify-center rounded-full ${badge.className}`}
                  >
                    {badge.icon}
                  </div>
                  <span className="mt-1.5 text-[11px] font-medium text-slate-600">
                    {day.completedOnTime}/{day.total}
                  </span>
                </div>
              );
            })}
          </div>
        </CardContent>
      </Card>

      {/* Task Streaks (Recurring Series) */}
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <Repeat className="h-4 w-4 text-indigo-600" aria-hidden="true" />
            <h2 className="text-base font-semibold text-slate-900">
              Task Streaks
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            Consecutive on-time completions per recurring task series (last 10
            occurrences shown).
          </p>
        </CardHeader>
        <CardContent>
          {summary.taskStreaks.length === 0 ? (
            <div className="py-8 text-center text-sm text-slate-500">
              No recurring tasks yet. Create a <strong>Daily</strong> or{" "}
              <strong>Weekly</strong> task on your{" "}
              <Link
                href="/dashboard"
                className="font-medium text-indigo-600 hover:underline"
              >
                Dashboard
              </Link>{" "}
              to track a per-task streak.
            </div>
          ) : (
            <div className="divide-y divide-slate-100">
              {summary.taskStreaks.map((series) => (
                <div
                  key={series.seriesId}
                  className="flex flex-col gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900 truncate">
                        {series.title}
                      </p>
                      <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-[11px] font-medium capitalize text-indigo-700">
                        {series.recurrence}
                      </span>
                    </div>
                    <p className="mt-1 text-xs text-slate-500">
                      Current streak:{" "}
                      <strong className="text-slate-800">
                        {series.currentStreak}
                      </strong>{" "}
                      &middot; Best:{" "}
                      <strong className="text-slate-800">
                        {series.bestStreak}
                      </strong>
                    </p>
                  </div>

                  <div
                    className="flex items-center gap-1.5 overflow-x-auto"
                    aria-label={`Last 10 occurrences for ${series.title}`}
                  >
                    {series.last10Occurrences.map((occ) => {
                      const titleText = `${occ.localDate}: ${occ.status}`;
                      if (occ.status === "done") {
                        return (
                          <span
                            key={occ.id}
                            title={titleText}
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"
                          >
                            <Check className="h-3.5 w-3.5 stroke-[2.5]" />
                          </span>
                        );
                      }
                      if (occ.status === "missed") {
                        return (
                          <span
                            key={occ.id}
                            title={titleText}
                            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-rose-100 text-rose-600"
                          >
                            <X className="h-3.5 w-3.5 stroke-[2.5]" />
                          </span>
                        );
                      }
                      return (
                        <span
                          key={occ.id}
                          title={titleText}
                          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-dashed border-slate-300 bg-slate-50 text-slate-400"
                        >
                          <Circle className="h-2.5 w-2.5" />
                        </span>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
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
              Hover or tap any square to inspect on-time completions vs.
              scheduled tasks.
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
          <div
            role="region"
            aria-label={`12-week activity heatmap across 84 days. Total on-time completions: ${summary.heatmapWeeks
              .flat()
              .reduce((acc, d) => acc + d.completedOnTime, 0)}.`}
            className="overflow-x-auto pb-2"
          >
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
                        : `${day.label}: ${day.completedOnTime} on time / ${day.total} total`;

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
                {selectedDay.completedOnTime} completed on time out of{" "}
                {selectedDay.total} scheduled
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
              Weekly On-Time Rate (Last 8 Weeks)
            </h2>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            80% or higher qualifies a week toward your weekly streak.
          </p>
        </CardHeader>
        <CardContent>
          <div
            role="img"
            aria-label={`Weekly on-time completion bar chart for the last 8 weeks: ${summary.weeklyBars
              .map((w) => `${w.label} ${w.percentage}% (${w.completedOnTime} of ${w.total})`)
              .join(", ")}.`}
            className="grid grid-cols-8 items-end gap-1 sm:gap-4 pt-4"
          >
            {summary.weeklyBars.map((week) => {
              const barHeightPercent =
                week.total === 0 ? 0 : Math.max(6, week.percentage);
              return (
                <div
                  key={week.weekStart}
                  title={`Week of ${week.label}: ${week.percentage}% (${week.completedOnTime}/${week.total})`}
                  className="flex flex-col items-center gap-1.5 sm:gap-2"
                >
                  <span className="text-[10px] sm:text-[11px] font-semibold text-slate-700">
                    {week.total === 0 ? "0%" : `${week.percentage}%`}
                  </span>
                  <div className="flex h-32 sm:h-36 w-full max-w-10 items-end rounded-lg bg-slate-100 p-0.5 sm:p-1">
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
                      {week.completedOnTime}/{week.total}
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
