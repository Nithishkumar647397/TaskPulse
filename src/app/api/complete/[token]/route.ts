import { NextResponse } from "next/server";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { completeTaskByToken } from "@/lib/reminders/complete";

interface RouteContext {
  params: Promise<{ token: string }>;
}

const COMPLETE_RATE_LIMIT = 15;
const COMPLETE_WINDOW_MS = 60 * 1000;

export async function POST(request: Request, context: RouteContext) {
  const clientIp = getClientIp(request);
  const rateLimit = checkRateLimit(
    `complete-post:${clientIp}`,
    COMPLETE_RATE_LIMIT,
    COMPLETE_WINDOW_MS,
  );

  if (!rateLimit.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Please wait a moment and try again." },
      {
        status: 429,
        headers: { "Retry-After": String(rateLimit.retryAfterSeconds) },
      },
    );
  }

  try {
    const { token } = await context.params;
    const result = await completeTaskByToken(token);

    if (result.status === "invalid") {
      return NextResponse.json(
        { status: "invalid", error: "This completion link is invalid." },
        { status: 404 },
      );
    }

    if (result.status === "deleted") {
      return NextResponse.json(
        { status: "deleted", error: "This task no longer exists." },
        { status: 404 },
      );
    }

    if (result.status === "expired") {
      return NextResponse.json(
        {
          status: "expired",
          error: "This completion link has expired.",
          taskTitle: result.taskTitle,
          formattedTime: result.formattedTime,
        },
        { status: 410 },
      );
    }

    if (result.status === "already_completed") {
      return NextResponse.json({
        status: "already_completed",
        taskTitle: result.taskTitle,
        formattedTime: result.formattedTime,
      });
    }

    if (result.status === "completed") {
      return NextResponse.json({
        status: "completed",
        taskTitle: result.taskTitle,
        formattedTime: result.formattedTime,
      });
    }

    return NextResponse.json(
      { error: "Could not complete this task." },
      { status: 400 },
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unexpected server error.";
    console.error(`[api/complete] Error completing task: ${message}`);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
