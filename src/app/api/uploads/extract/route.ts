import { DateTime } from "luxon";
import { NextResponse } from "next/server";
import { z } from "zod";
import { checkRateLimit } from "@/lib/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { getUserTimezone } from "@/lib/tasks/queries";
import { normalizeSeriesTitle } from "@/lib/tasks/series";
import {
  getLocalDateFromUtcIso,
  getLocalTimeFromUtcIso,
  getTodayLocalDate,
} from "@/lib/timezone";
import {
  FileValidationError,
  validateUploadedFileBytes,
} from "@/lib/uploads/file-validation";
import {
  AiServiceError,
  extractTasksFromBinary,
  extractTasksFromText,
  type ExtractionOutput,
} from "@/lib/uploads/gemini";
import { parseCsvBuffer, parseExcelBuffer } from "@/lib/uploads/spreadsheet";
import { withTempUploadFile } from "@/lib/uploads/temp-file";
import type { TaskRecurrence, UploadRecord } from "@/types/database";

const MAX_UPLOADS_PER_HOUR = 10;
const RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;

const pastedTextBodySchema = z.object({
  text: z
    .string()
    .trim()
    .min(1, "Please paste your schedule or task list before extracting.")
    .max(
      100_000,
      "Pasted text is too long (max 100,000 characters). Split it into smaller batches.",
    ),
});

export interface ReviewRowPayload {
  id: string;
  title: string;
  date: string | null;
  time: string | null;
  recurrence: TaskRecurrence;
  notes: string | null;
  confidence: number;
  isDuplicate: boolean;
}

interface ExistingTaskKeyRow {
  title: string;
  scheduled_at: string;
}

export async function POST(request: Request) {
  let uploadRowId: string | null = null;
  let supabaseForCleanup: Awaited<
    ReturnType<typeof createSupabaseServerClient>
  > | null = null;

  try {
    const supabase = await createSupabaseServerClient();
    supabaseForCleanup = supabase;

    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // Per-user rate limit: 10 uploads/hour (in-memory + persisted DB count)
    const memoryLimit = checkRateLimit(
      `upload-extract:${user.id}`,
      MAX_UPLOADS_PER_HOUR,
      RATE_LIMIT_WINDOW_MS,
    );
    const oneHourAgoIso =
      DateTime.utc().minus({ hours: 1 }).toISO() ?? new Date().toISOString();
    const { count: recentUploadCount } = await supabase
      .from("uploads")
      .select("id", { count: "exact", head: true })
      .eq("user_id", user.id)
      .gte("created_at", oneHourAgoIso);

    if (!memoryLimit.allowed || (recentUploadCount ?? 0) >= MAX_UPLOADS_PER_HOUR) {
      return NextResponse.json(
        {
          error:
            "Hourly AI upload limit reached (10 uploads per hour). Please wait a bit or add tasks manually on your Dashboard.",
        },
        { status: 429 },
      );
    }

    const timezone = await getUserTimezone(supabase, user.id);
    const todayLocalDate = getTodayLocalDate(timezone);
    const contentType = request.headers.get("content-type")?.toLowerCase() ?? "";

    let extraction: ExtractionOutput;
    let fileKindLabel = "text";
    let rowsTruncated = false;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const fileEntry = formData.get("file");

      if (!(fileEntry instanceof File)) {
        return NextResponse.json(
          { error: "Please select a file to upload." },
          { status: 400 },
        );
      }

      const buffer = Buffer.from(await fileEntry.arrayBuffer());
      const validatedFile = validateUploadedFileBytes(fileEntry.name, buffer);
      fileKindLabel = validatedFile.kind;

      const { data: createdUpload, error: uploadInsertError } = await supabase
        .from("uploads")
        .insert({
          user_id: user.id,
          file_name: fileEntry.name.slice(0, 255),
          file_type: validatedFile.kind,
          status: "processing",
          tasks_created: 0,
        })
        .select("*")
        .single<UploadRecord>();

      if (uploadInsertError || !createdUpload) {
        return NextResponse.json(
          { error: "Could not initialize upload record." },
          { status: 500 },
        );
      }
      uploadRowId = createdUpload.id;

      extraction = await withTempUploadFile(
        validatedFile.extension,
        buffer,
        async () => {
          if (validatedFile.kind === "csv") {
            const parsedCsv = parseCsvBuffer(buffer);
            rowsTruncated = parsedCsv.rowsTruncated;
            return extractTasksFromText(
              parsedCsv.formattedText,
              timezone,
              "CSV schedule rows",
            );
          }

          if (
            validatedFile.kind === "xlsx" ||
            validatedFile.kind === "xls"
          ) {
            const parsedExcel = parseExcelBuffer(buffer);
            rowsTruncated = parsedExcel.rowsTruncated;
            return extractTasksFromText(
              parsedExcel.formattedText,
              timezone,
              "Excel workbook sheets and rows",
            );
          }

          return extractTasksFromBinary(
            buffer,
            validatedFile.mimeType,
            timezone,
            validatedFile.kind === "pdf"
              ? "PDF schedule or timetable document"
              : "Image or photo of a schedule/timetable",
          );
        },
      );
    } else {
      let rawBody: unknown;
      try {
        rawBody = await request.json();
      } catch {
        return NextResponse.json(
          { error: "Invalid request payload." },
          { status: 400 },
        );
      }

      const parsedBody = pastedTextBodySchema.safeParse(rawBody);
      if (!parsedBody.success) {
        return NextResponse.json(
          {
            error:
              parsedBody.error.issues[0]?.message ??
              "Please enter schedule text.",
          },
          { status: 400 },
        );
      }

      const { data: createdUpload, error: uploadInsertError } = await supabase
        .from("uploads")
        .insert({
          user_id: user.id,
          file_name: "Pasted text",
          file_type: "text",
          status: "processing",
          tasks_created: 0,
        })
        .select("*")
        .single<UploadRecord>();

      if (uploadInsertError || !createdUpload) {
        return NextResponse.json(
          { error: "Could not initialize upload record." },
          { status: 500 },
        );
      }
      uploadRowId = createdUpload.id;

      extraction = await extractTasksFromText(
        parsedBody.data.text,
        timezone,
        "Pasted user schedule text",
      );
    }

    if (extraction.tasks.length === 0) {
      if (uploadRowId) {
        await supabase
          .from("uploads")
          .update({ status: "failed" })
          .eq("id", uploadRowId)
          .eq("user_id", user.id);
      }

      const noTasksMessage =
        fileKindLabel === "pdf" ||
        fileKindLabel === "png" ||
        fileKindLabel === "jpeg"
          ? "No tasks were found in this file. If it is a scanned, blurry, or empty document, try a clearer file, paste the text, or add tasks manually."
          : "No tasks were found in this input. Check the contents or add tasks manually.";

      return NextResponse.json({ error: noTasksMessage }, { status: 422 });
    }

    // Check likely duplicates against user's existing tasks under RLS
    const { data: existingTasksData } = await supabase
      .from("tasks")
      .select("title, scheduled_at")
      .eq("user_id", user.id);

    const existingKeys = new Set<string>();
    for (const existing of (existingTasksData ?? []) as ExistingTaskKeyRow[]) {
      const localDate = getLocalDateFromUtcIso(existing.scheduled_at, timezone);
      const localTime = getLocalTimeFromUtcIso(existing.scheduled_at, timezone);
      existingKeys.add(
        `${normalizeSeriesTitle(existing.title)}::${localDate}::${localTime}`,
      );
    }

    const reviewRows: ReviewRowPayload[] = extraction.tasks.map((item, idx) => {
      const isDuplicate =
        item.date !== null &&
        item.time !== null &&
        existingKeys.has(
          `${normalizeSeriesTitle(item.title)}::${item.date}::${item.time}`,
        );

      return {
        id: `row-${idx}-${Date.now()}`,
        title: item.title,
        date: item.date,
        time: item.time,
        recurrence: item.recurrence,
        notes: item.notes,
        confidence: item.confidence,
        isDuplicate,
      };
    });

    await supabase
      .from("uploads")
      .update({ status: "review" })
      .eq("id", uploadRowId)
      .eq("user_id", user.id);

    return NextResponse.json({
      uploadId: uploadRowId,
      tasks: reviewRows,
      truncated: extraction.truncated,
      rowsTruncated,
      timezone,
      todayLocalDate,
    });
  } catch (err) {
    if (uploadRowId && supabaseForCleanup) {
      try {
        await supabaseForCleanup
          .from("uploads")
          .update({ status: "failed" })
          .eq("id", uploadRowId);
      } catch {
        // Ignore cleanup status update failure
      }
    }

    if (err instanceof FileValidationError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode },
      );
    }

    if (err instanceof AiServiceError) {
      return NextResponse.json(
        { error: err.message },
        { status: err.statusCode },
      );
    }

    const message =
      err instanceof Error ? err.message : "Could not process this upload.";
    console.error(`[api/uploads/extract] Error: ${message}`);
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
