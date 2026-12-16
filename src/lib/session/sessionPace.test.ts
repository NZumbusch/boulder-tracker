import { describe, it, expect } from "vitest";
import { startSession, pause, logSlot, skipSlot, syncSlotClock, addSlot, type ActiveSession } from "./activeSession";
import { sessionPace, formatDelta } from "./sessionPace";
import type { ExerciseSlot, Workout } from "../types";

const T0 = Date.parse("2026-09-22T18:00:00.000Z");
const MIN = 60_000;
const slot = (id: string, duration: number, extra: Partial<ExerciseSlot> = {}): ExerciseSlot => ({ id, typeId: `type-${id}`, prescribed: { duration }, ...extra });
const workout = (exercises: ExerciseSlot[], extra: Partial<Workout> = {}): Workout => ({ id: "w1", status: "planned", date: null, weekId: "2026-W39", loadFactor: 0, exercises, ...extra });

function apply(s: ActiveSession, fn: (s: ActiveSession) => ActiveSession, now: number) {
  return syncSlotClock(s, fn(s), now);
}

describe("sessionPace", () => {
  it("at the start: everything remains, finish = now + plan", () => {
    const s = startSession(workout([slot("a", 10), slot("b", 20)]), T0);
    const p = sessionPace(s, T0);
    expect(p.plannedMin).toBe(30);
    expect(p.remainingMin).toBe(30);
    expect(p.pendingCount).toBe(2);
    expect(p.deltaMin).toBe(0);
    expect(p.finishAt).toBe(T0 + 30 * MIN);
  });

  it("time on the current exercise eats into its remaining time, never below zero", () => {
    const s = startSession(workout([slot("a", 10), slot("b", 20)]), T0);
    expect(sessionPace(s, T0 + 4 * MIN).remainingMin).toBe(26);
    expect(sessionPace(s, T0 + 4 * MIN).deltaMin).toBe(0);
    // 15 minutes on a 10-minute exercise: it is over by 5, the session with it.
    const p = sessionPace(s, T0 + 15 * MIN);
    expect(p.remainingMin).toBe(20);
    expect(p.deltaMin).toBe(5);
    expect(p.finishAt).toBe(T0 + 35 * MIN);
  });

  it("a quick exercise brings the finish forward", () => {
    let s = startSession(workout([slot("a", 10), slot("b", 20)]), T0);
    s = apply(s, (x) => logSlot(x, "a", { duration: 6 }), T0 + 6 * MIN);
    const p = sessionPace(s, T0 + 6 * MIN);
    expect(p.rows[0]).toMatchObject({ status: "done", plannedMin: 10, spentMin: 6, remainingMin: 0 });
    expect(p.remainingMin).toBe(20);
    expect(p.deltaMin).toBe(-4);
  });

  it("a skipped exercise drops out of what remains", () => {
    let s = startSession(workout([slot("a", 10), slot("b", 20)]), T0);
    s = apply(s, (x) => skipSlot(x, "a"), T0 + MIN);
    const p = sessionPace(s, T0 + MIN);
    expect(p.rows[0].status).toBe("skipped");
    expect(p.remainingMin).toBe(20);
    expect(p.deltaMin).toBe(-9);
  });

  it("pauses do not count", () => {
    let s = startSession(workout([slot("a", 10)]), T0);
    s = apply(s, (x) => pause(x, T0 + 2 * MIN), T0 + 2 * MIN);
    const p = sessionPace(s, T0 + 60 * MIN);
    expect(p.elapsedMin).toBe(2);
    expect(p.remainingMin).toBe(8);
    expect(p.finishAt).toBe(T0 + 68 * MIN);
  });

  it("an exercise added on the spot was never planned", () => {
    let s = startSession(workout([slot("a", 10)]), T0);
    s = apply(s, (x) => addSlot(x, { id: "x", typeId: "t", values: { duration: 5 }, activeParameters: [] }, "none"), T0);
    const p = sessionPace(s, T0);
    expect(p.plannedMin).toBe(10);
    expect(p.rows.find((r) => r.key === "x")?.plannedMin).toBe(0);
  });

  it("each exercise keeps its own plan; the rest of the session length is its own line", () => {
    const s = startSession(workout([slot("a", 10), slot("b", 30)], { plannedDuration: 60 }), T0);
    const p = sessionPace(s, T0);
    expect(p.plannedMin).toBe(60);
    expect(p.rows.map((r) => r.plannedMin)).toEqual([10, 30]);
    expect(p.other).toEqual({ plannedMin: 20, spentMin: 0, remainingMin: 20 });
    expect(p.remainingMin).toBe(60);
    expect(p.deltaMin).toBe(0);
  });

  it("time on no exercise (warm-up, changeovers) uses up the other line, not an exercise's", () => {
    // 12 minutes of warm-up before "a" was made current: the clock runs, no exercise is being timed.
    let s = startSession(workout([slot("a", 10), slot("b", 30)], { plannedDuration: 60 }), T0);
    s = { ...s, slotClock: { slotId: null, since: null }, slotMs: {} };
    const p = sessionPace(s, T0 + 12 * MIN);
    expect(p.rows.map((r) => r.remainingMin)).toEqual([10, 30]);
    expect(p.other).toEqual({ plannedMin: 20, spentMin: 12, remainingMin: 8 });
    expect(p.deltaMin).toBe(0);
    // Past the other line's time it runs long.
    expect(sessionPace(s, T0 + 25 * MIN).deltaMin).toBe(5);
  });

  it("exercises that add up to more than the session length: the exercises' sum is the plan, no other line", () => {
    const p = sessionPace(startSession(workout([slot("a", 40), slot("b", 30)], { plannedDuration: 60 }), T0), T0);
    expect(p.plannedMin).toBe(70);
    expect(p.other).toBeNull();
    expect(p.deltaMin).toBe(0);
  });

  it("a circuit is one row, its members timed together", () => {
    const members = [
      slot("m1", 0, { groupId: "g", prescribed: { sets: 3, reps: 1, timeOn: 60 } }),
      slot("m2", 0, { groupId: "g", prescribed: { sets: 3, reps: 1, timeOn: 60 } }),
    ];
    const s = startSession(workout([slot("a", 10), ...members], { groups: [{ id: "g", rounds: 3, transition: 0, roundRest: 0 }] }), T0);
    const p = sessionPace(s, T0);
    expect(p.rows).toHaveLength(2);
    expect(p.rows[1]).toMatchObject({ key: "group:g", kind: "group", slotIds: ["m1", "m2"], status: "pending", plannedMin: 6 });
    expect(p.plannedMin).toBe(16);
  });
});

describe("formatDelta", () => {
  it("signs and rounds", () => {
    expect(formatDelta(0.3)).toBe("on plan");
    expect(formatDelta(4.4)).toBe("+4m");
    expect(formatDelta(-3)).toBe("−3m");
    expect(formatDelta(75)).toBe("+1h 15m");
    expect(formatDelta(-120)).toBe("−2h");
  });
});

describe("the pace alert", () => {
  it("steps every 15 minutes behind", async () => {
    const { paceAlertStep } = await import("./sessionPace");
    expect(paceAlertStep(-5)).toBe(0);
    expect(paceAlertStep(14.9)).toBe(0);
    expect(paceAlertStep(15)).toBe(1);
    expect(paceAlertStep(31)).toBe(2);
  });

  it("suggests cutting pending items from the end, not the current one, until it covers the gap", async () => {
    const { cutSuggestion } = await import("./sessionPace");
    const s = startSession(workout([slot("a", 30), slot("b", 10), slot("c", 8), slot("d", 6)]), T0);
    const pace = sessionPace(s, T0 + 40 * MIN); // 10 min over on "a"
    expect(cutSuggestion(pace, 10, "a").map((r) => r.key)).toEqual(["c", "d"]);
    expect(cutSuggestion(pace, 3, "a").map((r) => r.key)).toEqual(["d"]);
    expect(cutSuggestion(pace, 100, "a").map((r) => r.key)).toEqual(["b", "c", "d"]);
  });
});
