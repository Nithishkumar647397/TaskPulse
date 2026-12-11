import { z } from "zod";

export const coachOutputRawSchema = z.object({
  headline: z.string().trim().min(1).max(140),
  message: z.string().trim().min(1).max(800),
  todays_focus: z.array(z.string().trim().min(1).max(200)).max(6),
  one_suggestion: z.string().trim().min(1).max(300),
});

export const coachInsightSchema = z.object({
  headline: z.string().trim().min(1).max(140),
  message: z.string().trim().min(1).max(800),
  todays_focus: z.array(z.string().trim().min(1).max(200)).max(3),
  one_suggestion: z.string().trim().min(1).max(300),
  source: z.enum(["ai", "fallback"]),
  fallbackReason: z.string().nullable().optional(),
});

export type CoachInsight = z.infer<typeof coachInsightSchema>;
