import { DateTime } from "luxon";
import { describe, expect, it } from "vitest";
import { buildTaskRemindersPlan } from "./builder";

describe("buildTaskRemindersPlan", () => {
  const now = DateTime.fromISO("2026-12-11T10:00:00.000Z", { zone: "utc" });
  const nowIso = now.toISO()!;

  it("task in 3 hours gives 30-min and 10-min reminders (plus start/followup if enabled, capped at 4)", () => {
    const scheduledIso = now.plus({ hours: 3 }).toISO()!;

    const defaultPlan = buildTaskRemindersPlan({
      scheduledAtIso: scheduledIso,
      nowIso,
      offsetsMinutes: [30, 10],
      remindAtStart: false,
      followUpEnabled: false,
      status: "pending",
    });

    expect(defaultPlan).toHaveLength(2);
    expect(defaultPlan.map((r) => [r.kind, r.offsetMinutes])).toEqual([
      ["lead", 30],
      ["lead", 10],
    ]);
    expect(defaultPlan[0]?.sendAtIso).toBe(
      now.plus({ hours: 3 }).minus({ minutes: 30 }).toISO(),
    );
    expect(defaultPlan[0]?.tokenExpiresAtIso).toBe(
      now.plus({ hours: 51 }).toISO(),
    );

    const allEnabledPlan = buildTaskRemindersPlan({
      scheduledAtIso: scheduledIso,
      nowIso,
      offsetsMinutes: [30, 10],
      remindAtStart: true,
      followUpEnabled: true,
      status: "pending",
    });

    expect(allEnabledPlan).toHaveLength(4);
    expect(allEnabledPlan.map((r) => r.kind)).toEqual([
      "lead",
      "lead",
      "start",
      "followup",
    ]);
  });

  it("task in 20 minutes skips the 30-min reminder and keeps the 10-min one", () => {
    const scheduledIso = now.plus({ minutes: 20 }).toISO()!;

    const plan = buildTaskRemindersPlan({
      scheduledAtIso: scheduledIso,
      nowIso,
      offsetsMinutes: [30, 10],
      remindAtStart: false,
      followUpEnabled: false,
      status: "pending",
    });

    expect(plan).toHaveLength(1);
    expect(plan[0]?.kind).toBe("lead");
    expect(plan[0]?.offsetMinutes).toBe(10);
  });

  it("task in 5 minutes with no usable lead reminder creates one immediate reminder", () => {
    const scheduledIso = now.plus({ minutes: 5 }).toISO()!;

    const plan = buildTaskRemindersPlan({
      scheduledAtIso: scheduledIso,
      nowIso,
      offsetsMinutes: [30, 10],
      remindAtStart: false,
      followUpEnabled: false,
      status: "pending",
    });

    expect(plan).toHaveLength(1);
    expect(plan[0]?.kind).toBe("lead");
    expect(plan[0]?.offsetMinutes).toBe(5);
    expect(plan[0]?.sendAtIso).toBe(nowIso);
  });

  it("task in the past creates none", () => {
    const pastIso = now.minus({ minutes: 10 }).toISO()!;

    const plan = buildTaskRemindersPlan({
      scheduledAtIso: pastIso,
      nowIso,
      offsetsMinutes: [30, 10],
      remindAtStart: true,
      followUpEnabled: true,
      status: "pending",
    });

    expect(plan).toEqual([]);
  });

  it("respects existing sent reminders and max 4 total limit when regenerating", () => {
    const scheduledIso = now.plus({ hours: 3 }).toISO()!;

    const plan = buildTaskRemindersPlan({
      scheduledAtIso: scheduledIso,
      nowIso,
      offsetsMinutes: [60, 30, 10],
      remindAtStart: true,
      followUpEnabled: true,
      status: "pending",
      existingSentReminders: [{ kind: "lead", offset_minutes: 60 }],
    });

    // Already 1 sent -> remaining budget is 3 (so 4 total max)
    expect(plan).toHaveLength(3);
    expect(plan.map((r) => [r.kind, r.offsetMinutes])).toEqual([
      ["lead", 30],
      ["lead", 10],
      ["start", 0],
    ]);
  });

  it("completed (or non-pending) task produces zero reminders", () => {
    const scheduledIso = now.plus({ hours: 3 }).toISO()!;

    const donePlan = buildTaskRemindersPlan({
      scheduledAtIso: scheduledIso,
      nowIso,
      offsetsMinutes: [30, 10],
      remindAtStart: true,
      followUpEnabled: true,
      status: "done",
    });

    expect(donePlan).toEqual([]);
  });

  it("offsets {30,10} with follow-up enabled creates 3 reminders", () => {
    const scheduledIso = now.plus({ hours: 3 }).toISO()!;

    const plan = buildTaskRemindersPlan({
      scheduledAtIso: scheduledIso,
      nowIso,
      offsetsMinutes: [30, 10],
      remindAtStart: false,
      followUpEnabled: true,
      status: "pending",
    });

    expect(plan).toHaveLength(3);
    expect(plan.map((r) => [r.kind, r.offsetMinutes])).toEqual([
      ["lead", 30],
      ["lead", 10],
      ["followup", null],
    ]);
  });
});
