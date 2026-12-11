import { z } from "zod";
import { taskFieldsSchema } from "@/lib/validations/task";

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;
const TIME_WITH_SECONDS_REGEX = /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/;

function isValidCalendarDateOrNull(value: string | null): boolean {
  if (value === null) return true;
  if (!DATE_REGEX.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

export const extractedTaskRawSchema = z.object({
  title: z.string().trim().min(1).max(200),
  date: z
    .string()
    .trim()
    .regex(DATE_REGEX)
    .nullable()
    .refine(isValidCalendarDateOrNull, "Invalid calendar date"),
  time: z
    .string()
    .trim()
    .transform((val) =>
      TIME_WITH_SECONDS_REGEX.test(val) ? val.slice(0, 5) : val,
    )
    .nullable()
    .refine(
      (val) => val === null || TIME_REGEX.test(val),
      "Time must be HH:mm or null",
    ),
  recurrence: z.enum(["none", "daily", "weekly"]),
  notes: z
    .string()
    .trim()
    .max(2000)
    .nullable()
    .transform((val) => (val && val.length > 0 ? val : null)),
  confidence: z.number().min(0).max(1),
});

export const extractedTasksArraySchema = z.array(extractedTaskRawSchema);

export type ExtractedTaskItem = z.output<typeof extractedTaskRawSchema>;

export const confirmUploadSchema = z.object({
  uploadId: z.string().uuid("Invalid upload ID."),
  tasks: z
    .array(taskFieldsSchema)
    .min(1, "Select at least one task to confirm.")
    .max(200, "You can confirm at most 200 tasks per upload."),
});

export const cancelUploadSchema = z.object({
  uploadId: z.string().uuid("Invalid upload ID."),
});
