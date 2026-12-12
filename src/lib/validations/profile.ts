import { z } from "zod";
import { isValidTimezone } from "@/lib/timezone";

export const profilePreferencesSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name is required.")
    .max(100, "Name must be 100 characters or fewer."),
  timezone: z
    .string()
    .trim()
    .refine(isValidTimezone, "Please select a valid IANA timezone."),
  reminder_email_enabled: z.boolean(),
  reminder_offsets_minutes: z
    .array(
      z
        .number()
        .int("Lead time must be a whole number of minutes.")
        .min(1, "Lead time must be at least 1 minute.")
        .max(1440, "Lead time cannot exceed 1440 minutes (1 day)."),
    )
    .max(3, "Select at most 3 lead-time reminders.")
    .refine(
      (arr) => new Set(arr).size === arr.length,
      "Duplicate lead times are not allowed.",
    ),
  remind_at_start: z.boolean(),
  follow_up_reminder_enabled: z.boolean(),
  reminder_channel: z.enum(["telegram", "email", "both"]).optional(),
});

export type ProfilePreferencesInput = z.infer<typeof profilePreferencesSchema>;
