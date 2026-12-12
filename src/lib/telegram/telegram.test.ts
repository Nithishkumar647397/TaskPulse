import { describe, expect, it, vi } from "vitest";
import { resolveChannelsToSend } from "@/lib/reminders/channels";
import {
  completeTaskByToken,
  type CompleteByTokenResult,
  type CompleteTokenDeps,
} from "@/lib/reminders/complete";
import type { TokenLookupResult } from "@/lib/reminders/token";
import {
  buildTelegramReminderMessage,
  escapeTelegramHtml,
  formatTodayTasksMessage,
} from "@/lib/telegram/format";
import {
  handleTelegramCallbackQuery,
  parseTelegramCommand,
  verifyTelegramWebhookSecret,
} from "@/lib/telegram/webhook";
import type { Task } from "@/types/database";

describe("Telegram message formatting and HTML escaping", () => {
  const scheduledAtIso = "2026-12-12T09:30:00.000Z"; // 3:00 PM IST
  const token = "a".repeat(43);

  it("escapes &, <, > in task titles so HTML parse_mode cannot break", () => {
    expect(escapeTelegramHtml("<b>hi</b> & co > test")).toBe(
      "&lt;b&gt;hi&lt;/b&gt; &amp; co &gt; test",
    );

    const msg = buildTelegramReminderMessage({
      taskTitle: "<b>hi</b> & co",
      scheduledAtIso,
      timezone: "Asia/Kolkata",
      token,
      kind: "lead",
      offsetMinutes: 30,
      appUrl: "https://taskpulse.example.com",
    });

    expect(msg.parseMode).toBe("HTML");
    expect(msg.text).toContain("<b>&lt;b&gt;hi&lt;/b&gt; &amp; co</b>");
    expect(msg.text).not.toContain("<b><b>hi</b>");
    expect(msg.text).toContain("Starts in 30 min");
    expect(msg.text).toContain("3:00 PM");
  });

  it("formats lead, start, and followup reminder kinds accurately", () => {
    const leadMsg = buildTelegramReminderMessage({
      taskTitle: "Standup",
      scheduledAtIso,
      timezone: "UTC",
      token,
      kind: "lead",
      offsetMinutes: 30,
      appUrl: "https://taskpulse.example.com",
    });
    expect(leadMsg.text).toContain("Starts in 30 min");

    const startMsg = buildTelegramReminderMessage({
      taskTitle: "Standup",
      scheduledAtIso,
      timezone: "UTC",
      token,
      kind: "start",
      offsetMinutes: 0,
      appUrl: "https://taskpulse.example.com",
    });
    expect(startMsg.text).toContain("Starting now");

    const followupMsg = buildTelegramReminderMessage({
      taskTitle: "Standup",
      scheduledAtIso,
      timezone: "UTC",
      token,
      kind: "followup",
      offsetMinutes: null,
      appUrl: "https://taskpulse.example.com",
    });
    expect(followupMsg.text).toContain("Still pending");
  });

  it("includes inline Done callback button under 64 bytes and Open dashboard URL button", () => {
    const msg = buildTelegramReminderMessage({
      taskTitle: "Review PR",
      scheduledAtIso,
      timezone: "UTC",
      token,
      kind: "start",
      offsetMinutes: 0,
      appUrl: "https://taskpulse.example.com/",
    });

    const row = msg.replyMarkup.inline_keyboard[0]!;
    expect(row).toHaveLength(2);
    expect(row[0]?.text).toBe("✅ Done");
    expect(row[0]?.callback_data).toBe(`done:${token}`);
    expect(Buffer.byteLength(row[0]!.callback_data!, "utf8")).toBeLessThanOrEqual(
      64,
    );
    expect(row[1]).toEqual({
      text: "Open dashboard",
      url: "https://taskpulse.example.com/dashboard",
    });
  });

  it("rejects callback_data exceeding 64 bytes", () => {
    expect(() =>
      buildTelegramReminderMessage({
        taskTitle: "Task",
        scheduledAtIso,
        timezone: "UTC",
        token: "x".repeat(64),
        kind: "start",
        offsetMinutes: 0,
        appUrl: "https://taskpulse.example.com",
      }),
    ).toThrow(/64-byte/);
  });

  it("escapes /today task titles and formats times in user timezone", () => {
    const todayMsg = formatTodayTasksMessage(
      [{ title: "<script>alert(1)</script> & milk", scheduled_at: scheduledAtIso }],
      "Asia/Kolkata",
    );

    expect(todayMsg.text).toContain("3:00 PM");
    expect(todayMsg.text).toContain(
      "&lt;script&gt;alert(1)&lt;/script&gt; &amp; milk",
    );
  });
});

describe("Channel selection logic", () => {
  it("returns telegram when channel is telegram and chat is connected & enabled", () => {
    expect(
      resolveChannelsToSend({
        reminderChannel: "telegram",
        telegramEnabled: true,
        telegramChatId: 123456789,
        reminderEmailEnabled: true,
      }),
    ).toEqual(["telegram"]);
  });

  it("returns empty when channel is telegram but chat is not connected or disabled", () => {
    expect(
      resolveChannelsToSend({
        reminderChannel: "telegram",
        telegramEnabled: true,
        telegramChatId: null,
        reminderEmailEnabled: true,
      }),
    ).toEqual([]);

    expect(
      resolveChannelsToSend({
        reminderChannel: "telegram",
        telegramEnabled: false,
        telegramChatId: 123456789,
        reminderEmailEnabled: true,
      }),
    ).toEqual([]);
  });

  it("returns email when channel is email and email is enabled", () => {
    expect(
      resolveChannelsToSend({
        reminderChannel: "email",
        telegramEnabled: true,
        telegramChatId: 123456789,
        reminderEmailEnabled: true,
      }),
    ).toEqual(["email"]);
  });

  it("returns both telegram and email when channel is both and both are enabled", () => {
    expect(
      resolveChannelsToSend({
        reminderChannel: "both",
        telegramEnabled: true,
        telegramChatId: 123456789,
        reminderEmailEnabled: true,
      }),
    ).toEqual(["telegram", "email"]);
  });

  it("falls back to email only when channel is both and telegram is disabled", () => {
    expect(
      resolveChannelsToSend({
        reminderChannel: "both",
        telegramEnabled: false,
        telegramChatId: 123456789,
        reminderEmailEnabled: true,
      }),
    ).toEqual(["email"]);
  });
});

describe("Telegram webhook secret & command parsing", () => {
  it("verifies webhook secret in constant time", () => {
    expect(verifyTelegramWebhookSecret("secret-123", "secret-123")).toBe(true);
    expect(verifyTelegramWebhookSecret("secret-124", "secret-123")).toBe(false);
    expect(verifyTelegramWebhookSecret("short", "secret-123")).toBe(false);
    expect(verifyTelegramWebhookSecret(null, "secret-123")).toBe(false);
    expect(verifyTelegramWebhookSecret("", "secret-123")).toBe(false);
  });

  it("parses bot commands with optional bot username and args", () => {
    expect(parseTelegramCommand("/start abc123")).toEqual({
      command: "/start",
      arg: "abc123",
    });
    expect(parseTelegramCommand("/today@TaskPulseBot")).toEqual({
      command: "/today",
      arg: "",
    });
    expect(parseTelegramCommand("hello")).toBeNull();
  });
});

describe("Telegram callback validation and completion", () => {
  const sampleTask: Task = {
    id: "task-1",
    user_id: "user-1",
    upload_id: null,
    parent_task_id: null,
    series_id: null,
    title: "Pay rent",
    notes: null,
    scheduled_at: "2026-12-12T09:30:00.000Z",
    recurrence: "none",
    status: "pending",
    completed_at: null,
    completed_on_time: false,
    source: "manual",
    created_at: "2026-12-12T00:00:00.000Z",
  };

  function makeTokenDeps(
    lookupResult: TokenLookupResult,
    markResult?: CompleteByTokenResult,
  ): { deps: CompleteTokenDeps; markTaskDone: ReturnType<typeof vi.fn> } {
    const markTaskDone = vi.fn(
      async (): Promise<CompleteByTokenResult> =>
        markResult ?? {
          status: "completed",
          taskTitle: sampleTask.title,
          formattedTime: "Sat, Dec 12 at 3:00 PM IST",
        },
    );

    return {
      deps: {
        lookupToken: async () => lookupResult,
        markTaskDone,
      },
      markTaskDone,
    };
  }

  it("rejects callback from a wrong chat id without mutating task or calling Telegram APIs", async () => {
    const { deps, markTaskDone } = makeTokenDeps({
      state: "ready",
      reminderId: "rem-1",
      task: sampleTask,
      timezone: "Asia/Kolkata",
      ownerTelegramChatId: 111111,
      reminderPreferences: {
        offsetsMinutes: [30, 10],
        remindAtStart: false,
        followUpEnabled: false,
      },
      formattedTime: "Sat, Dec 12 at 3:00 PM IST",
    });

    const answerCallbackQuery = vi.fn();
    const editMessageText = vi.fn();

    const outcome = await handleTelegramCallbackQuery(
      {
        id: "cb-1",
        data: "done:validtokenvalue1234567890123456789012",
        message: { message_id: 42, chat: { id: 999999 } },
      },
      {
        completeByToken: (t, opts) => completeTaskByToken(t, opts, deps),
        answerCallbackQuery,
        editMessageText,
      },
    );

    expect(outcome).toEqual({ handled: false, reason: "wrong_chat" });
    expect(markTaskDone).not.toHaveBeenCalled();
    expect(answerCallbackQuery).not.toHaveBeenCalled();
    expect(editMessageText).not.toHaveBeenCalled();
  });

  it("rejects expired token and answers callback with short message", async () => {
    const { deps, markTaskDone } = makeTokenDeps({
      state: "expired",
      taskTitle: sampleTask.title,
      formattedTime: "Sat, Dec 12 at 3:00 PM IST",
      ownerTelegramChatId: 111111,
    });

    const answerCallbackQuery = vi.fn();
    const editMessageText = vi.fn();

    const outcome = await handleTelegramCallbackQuery(
      {
        id: "cb-2",
        data: "done:expiredtokenvalue12345678901234567890",
        message: { message_id: 43, chat: { id: 111111 } },
      },
      {
        completeByToken: (t, opts) => completeTaskByToken(t, opts, deps),
        answerCallbackQuery,
        editMessageText,
      },
    );

    expect(outcome).toEqual({ handled: true, status: "expired" });
    expect(markTaskDone).not.toHaveBeenCalled();
    expect(answerCallbackQuery).toHaveBeenCalledWith(
      "cb-2",
      "This reminder has expired.",
    );
    expect(editMessageText).not.toHaveBeenCalled();
  });

  it("handles repeated tap on already completed task safely without re-completing", async () => {
    const { deps, markTaskDone } = makeTokenDeps({
      state: "already_completed",
      taskTitle: sampleTask.title,
      formattedTime: "Sat, Dec 12 at 3:00 PM IST",
      ownerTelegramChatId: 111111,
    });

    const answerCallbackQuery = vi.fn();
    const editMessageText = vi.fn();

    const outcome = await handleTelegramCallbackQuery(
      {
        id: "cb-3",
        data: "done:completedtokenvalue123456789012345678",
        message: { message_id: 44, chat: { id: 111111 } },
      },
      {
        completeByToken: (t, opts) => completeTaskByToken(t, opts, deps),
        answerCallbackQuery,
        editMessageText,
      },
    );

    expect(outcome).toEqual({ handled: true, status: "already_completed" });
    expect(markTaskDone).not.toHaveBeenCalled();
    expect(answerCallbackQuery).toHaveBeenCalledWith(
      "cb-3",
      "Already completed.",
    );
    expect(editMessageText).toHaveBeenCalledWith({
      chatId: 111111,
      messageId: 44,
      text: "✅ Completed",
    });
  });

  it("completes ready task for matching chat id, answers callback, and edits message", async () => {
    const { deps, markTaskDone } = makeTokenDeps({
      state: "ready",
      reminderId: "rem-1",
      task: sampleTask,
      timezone: "Asia/Kolkata",
      ownerTelegramChatId: 111111,
      reminderPreferences: {
        offsetsMinutes: [30, 10],
        remindAtStart: false,
        followUpEnabled: false,
      },
      formattedTime: "Sat, Dec 12 at 3:00 PM IST",
    });

    const answerCallbackQuery = vi.fn();
    const editMessageText = vi.fn();

    const outcome = await handleTelegramCallbackQuery(
      {
        id: "cb-4",
        data: "done:readytokenvalue1234567890123456789012",
        message: { message_id: 45, chat: { id: 111111 } },
      },
      {
        completeByToken: (t, opts) => completeTaskByToken(t, opts, deps),
        answerCallbackQuery,
        editMessageText,
      },
    );

    expect(outcome).toEqual({ handled: true, status: "completed" });
    expect(markTaskDone).toHaveBeenCalledTimes(1);
    expect(answerCallbackQuery).toHaveBeenCalledWith("cb-4", "✅ Completed");
    expect(editMessageText).toHaveBeenCalledWith({
      chatId: 111111,
      messageId: 45,
      text: "✅ Completed",
    });
  });
});
