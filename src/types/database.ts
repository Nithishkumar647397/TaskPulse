export type TaskRecurrence = "none" | "daily" | "weekly";
export type TaskStatus = "pending" | "done" | "missed";
export type TaskSource = "manual" | "upload";
export type ReminderKind = "lead" | "start" | "followup";
export type ReminderChannel = "telegram" | "email" | "both";
export type UploadStatus =
  | "pending"
  | "processing"
  | "review"
  | "extracted"
  | "confirmed"
  | "cancelled"
  | "failed";

export interface Profile {
  id: string;
  name: string;
  email: string;
  timezone: string;
  reminder_email_enabled: boolean;
  reminder_offsets_minutes: number[];
  remind_at_start: boolean;
  follow_up_reminder_enabled: boolean;
  telegram_chat_id: number | null;
  telegram_enabled: boolean;
  reminder_channel: ReminderChannel;
  created_at: string;
  updated_at: string;
}

export interface UploadRecord {
  id: string;
  user_id: string;
  file_name: string;
  file_type: string;
  status: UploadStatus;
  tasks_created: number;
  created_at: string;
}

export interface TaskSeries {
  id: string;
  user_id: string;
  title_normalized: string;
  recurrence: Exclude<TaskRecurrence, "none">;
  created_at: string;
}

export interface Task {
  id: string;
  user_id: string;
  upload_id: string | null;
  parent_task_id: string | null;
  series_id: string | null;
  title: string;
  notes: string | null;
  scheduled_at: string;
  recurrence: TaskRecurrence;
  status: TaskStatus;
  completed_at: string | null;
  completed_on_time: boolean;
  source: TaskSource;
  created_at: string;
}

export interface Reminder {
  id: string;
  task_id: string;
  user_id: string;
  kind: ReminderKind;
  offset_minutes: number | null;
  send_at: string;
  sent: boolean;
  sent_at: string | null;
  token: string;
  token_expires_at: string;
  created_at: string;
}

export type PublicReminderSchedule = Pick<
  Reminder,
  | "id"
  | "task_id"
  | "user_id"
  | "kind"
  | "offset_minutes"
  | "send_at"
  | "sent"
  | "sent_at"
  | "created_at"
>;

export interface DailyStat {
  user_id: string;
  date: string;
  total_tasks: number;
  completed_tasks: number;
  completed_on_time_count: number;
}

export interface CoachCache {
  user_id: string;
  message: string;
  stats_fingerprint: string;
  refresh_date: string | null;
  refresh_count: number;
  generated_at: string;
  expires_at: string;
}
