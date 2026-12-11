import { z } from "zod";

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

function isRealCalendarDate(value: string): boolean {
  if (!DATE_REGEX.test(value)) return false;
  const [yearStr, monthStr, dayStr] = value.split("-");
  const year = Number(yearStr);
  const month = Number(monthStr);
  const day = Number(dayStr);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export const taskFieldsSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Task title is required.")
    .max(200, "Task title must be 200 characters or fewer."),
  notes: z
    .string()
    .trim()
    .max(2000, "Notes must be 2000 characters or fewer.")
    .optional()
    .transform((val) => (val && val.length > 0 ? val : null)),
  date: z
    .string()
    .trim()
    .regex(DATE_REGEX, "Date must be in YYYY-MM-DD format.")
    .refine(isRealCalendarDate, "Please enter a valid calendar date."),
  time: z
    .string()
    .trim()
    .regex(TIME_REGEX, "Time must be in HH:MM (24-hour) format."),
  recurrence: z.enum(["none", "daily", "weekly"]),
});

export const createTaskSchema = taskFieldsSchema;

export const updateTaskFieldsSchema = taskFieldsSchema;

export const toggleTaskStatusSchema = z.object({
  status: z.enum(["pending", "done"]),
});

export type TaskFormValues = z.input<typeof taskFieldsSchema>;
export type ValidatedTaskInput = z.output<typeof taskFieldsSchema>;
