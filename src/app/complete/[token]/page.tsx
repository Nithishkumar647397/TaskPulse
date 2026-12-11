import { headers } from "next/headers";
import Link from "next/link";
import {
  Activity,
  AlertCircle,
  CheckCircle2,
  Clock,
  ShieldAlert,
} from "lucide-react";
import { CompleteTaskClient } from "@/components/complete/CompleteTaskClient";
import { Card, CardContent } from "@/components/ui/Card";
import { checkRateLimit } from "@/lib/rate-limit";
import { lookupCompletionToken } from "@/lib/reminders/token";

export const dynamic = "force-dynamic";

interface CompleteTokenPageProps {
  params: Promise<{ token: string }>;
}

const PAGE_RATE_LIMIT = 30;
const PAGE_WINDOW_MS = 60 * 1000;

export default async function CompleteTokenPage({
  params,
}: CompleteTokenPageProps) {
  const { token } = await params;

  const headerStore = await headers();
  const forwardedFor = headerStore.get("x-forwarded-for");
  const clientIp =
    forwardedFor?.split(",")[0]?.trim() ||
    headerStore.get("x-real-ip")?.trim() ||
    "unknown";

  const rateLimit = checkRateLimit(
    `complete-get:${clientIp}`,
    PAGE_RATE_LIMIT,
    PAGE_WINDOW_MS,
  );

  if (!rateLimit.allowed) {
    return (
      <PageShell>
        <StatusCard
          icon="error"
          title="Too many requests"
          description="Please wait a minute before opening this link again."
        />
      </PageShell>
    );
  }

  let lookup;
  try {
    lookup = await lookupCompletionToken(token);
  } catch {
    return (
      <PageShell>
        <StatusCard
          icon="error"
          title="Unable to verify link"
          description="Something went wrong while validating this completion link. Please try again shortly."
        />
      </PageShell>
    );
  }

  if (lookup.state === "invalid" || lookup.state === "deleted") {
    return (
      <PageShell>
        <StatusCard
          icon="error"
          title="Link invalid or task deleted"
          description="This reminder link is not valid, or the task has already been deleted."
        />
      </PageShell>
    );
  }

  if (lookup.state === "expired") {
    return (
      <PageShell>
        <StatusCard
          icon="expired"
          title="Completion link expired"
          taskTitle={lookup.taskTitle}
          formattedTime={lookup.formattedTime}
          description="This link expired 48 hours after the reminder time. Log in to TaskPulse to update this task."
        />
      </PageShell>
    );
  }

  if (lookup.state === "already_completed") {
    return (
      <PageShell>
        <StatusCard
          icon="done"
          title="Already completed"
          taskTitle={lookup.taskTitle}
          formattedTime={lookup.formattedTime}
          description="This task has already been marked as done."
        />
      </PageShell>
    );
  }

  return (
    <PageShell>
      <CompleteTaskClient
        token={token}
        taskTitle={lookup.task.title}
        taskNotes={lookup.task.notes}
        formattedTime={lookup.formattedTime}
      />
    </PageShell>
  );
}

function PageShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-slate-50 px-4 py-12">
      <div className="mb-6 flex items-center gap-2 text-lg font-bold text-slate-900">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-600 text-white">
          <Activity className="h-4 w-4" aria-hidden="true" />
        </span>
        <span>TaskPulse</span>
      </div>
      <Card className="w-full max-w-md">
        <CardContent className="p-6 sm:p-8">{children}</CardContent>
      </Card>
    </div>
  );
}

interface StatusCardProps {
  icon: "done" | "expired" | "error";
  title: string;
  description: string;
  taskTitle?: string;
  formattedTime?: string;
}

function StatusCard({
  icon,
  title,
  description,
  taskTitle,
  formattedTime,
}: StatusCardProps) {
  const IconComponent =
    icon === "done"
      ? CheckCircle2
      : icon === "expired"
        ? Clock
        : icon === "error"
          ? ShieldAlert
          : AlertCircle;

  const badgeClass =
    icon === "done"
      ? "bg-emerald-50 text-emerald-600"
      : icon === "expired"
        ? "bg-amber-50 text-amber-600"
        : "bg-rose-50 text-rose-600";

  return (
    <div className="text-center space-y-4">
      <div
        className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full ${badgeClass}`}
      >
        <IconComponent className="h-6 w-6" aria-hidden="true" />
      </div>
      <h1 className="text-xl font-bold text-slate-900">{title}</h1>
      {taskTitle && (
        <p className="text-sm font-medium text-slate-800">{taskTitle}</p>
      )}
      {formattedTime && (
        <p className="text-xs text-slate-500">{formattedTime}</p>
      )}
      <p className="text-sm text-slate-600">{description}</p>
      <div className="pt-2">
        <Link
          href="/"
          className="inline-flex items-center justify-center rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
        >
          Go to TaskPulse
        </Link>
      </div>
    </div>
  );
}
