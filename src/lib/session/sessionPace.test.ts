import { describe, it, expect } from "vitest";
import { startSession, pause, logSlot, skipSlot, syncSlotClock, addSlot, type ActiveSession } from "./activeSession";
import { sessionPace, formatDelta, paceBreaks, type PaceSettings } from "./sessionPace";
import { NO_LEARNED } from "../planning/sessionDuration";

/** Most of these are about the exercises: no planned changeover in the way, nothing learned. */
const PACE: PaceSettings = { changeoverMin: 0, learned: NO_LEARNED };
import { startExercise, pauseExercise, endWarmup } from "./phases";
import { startBreak, endBreak } from "./breaks";
import type { ExerciseSlot, Workout } from "../types";

const T0 = Date.parse("2026-09-22T18:00:00.000Z");
const MIN = 60_000;
const slot = (id: string, duration: number, extra: Partial<ExerciseSlot> = {}): ExerciseSlot => ({ id, typeId: `type-${id}`, prescribed: { duration }, ...extra });
const workout = (exercises: ExerciseSlot[], extra: Partial<Workout> = {}): Workout => ({ id: "w1", status: "planned", date: null, weekId: "2026-W39", loadFactor: 0, exercises, ...extra });

function apply(s: ActiveSession, fn: (s: ActiveSession) => ActiveSession, now: number) {
  return syncSlotClock(s, fn(s), now);
}

/** A session with its first exercise started at T0 (the old tests' "current exercise is timed"). */
const started = (w: Workout) => apply(startSession(w, T0), (x) => startExercise(x, w.exercises[0].id), T0);

describe("sessionPace", () => {
  it("at the start: everything remains, finish = now + plan", () => {
    const s = startSession(workout([slot("a", 10), slot("b", 20)]), T0);
    const p = sessionPace(s, T0, PACE);
    expect(p.plannedMin).toBe(30);
    expect(p.remainingMin).toBe(30);
    expect(p.pendingCount).toBe(2);
    expect(p.deltaMin).toBe(0);
    expect(p.finishAt).toBe(T0 + 30 * MIN);
  });

  it("time on the current exercise eats into its remaining time, never below zero", () => {
    const s = started(workout([slot("a", 10), slot("b", 20)]));
    expect(sessionPace(s, T0 + 4 * MIN, PACE).remainingMin).toBe(26);
    expect(sessionPace(s, T0 + 4 * MIN, PACE).deltaMin).toBe(0);
    // 15 minutes on a 10-minute exercise: it is over by 5, the session with it.
    const p = sessionPace(s, T0 + 15 * MIN, PACE);
    expect(p.remainingMin).toBe(20);
    expect(p.deltaMin).toBe(5);
    expect(p.finishAt).toBe(T0 + 35 * MIN);
  });

  it("a quick exercise brings the finish forward", () => {
    let s = started(workout([slot("a", 10), slot("b", 20)]));
    s = apply(s, (x) => logSlot(x, "a", { duration: 6 }), T0 + 6 * MIN);
    const p = sessionPace(s, T0 + 6 * MIN, PACE);
    expect(p.rows[0]).toMatchObject({ status: "done", plannedMin: 10, spentMin: 6, remainingMin: 0 });
    expect(p.remainingMin).toBe(20);
    expect(p.deltaMin).toBe(-4);
  });

  it("a skipped exercise drops out of what remains", () => {
    let s = startSession(workout([slot("a", 10), slot("b", 20)]), T0);
    s = apply(s, (x) => skipSlot(x, "a"), T0 + MIN);
    const p = sessionPace(s, T0 + MIN, PACE);
    expect(p.rows[0].status).toBe("skipped");
    expect(p.remainingMin).toBe(20);
    expect(p.deltaMin).toBe(-9);
  });

  it("pauses do not count", () => {
    let s = started(workout([slot("a", 10)]));
    s = apply(s, (x) => pause(x, T0 + 2 * MIN), T0 + 2 * MIN);
    const p = sessionPace(s, T0 + 60 * MIN, PACE);
    expect(p.elapsedMin).toBe(2);
    expect(p.remainingMin).toBe(8);
    expect(p.finishAt).toBe(T0 + 68 * MIN);
  });

  it("an exercise added on the spot was never planned", () => {
    let s = startSession(workout([slot("a", 10)]), T0);
    s = apply(s, (x) => addSlot(x, { id: "x", typeId: "t", values: { duration: 5 }, activeParameters: [] }, "none"), T0);
    const p = sessionPace(s, T0, PACE);
    expect(p.plannedMin).toBe(10);
    expect(p.rows.find((r) => r.key === "x")?.plannedMin).toBe(0);
  });

  it("each exercise keeps its own plan; what the session length has beyond is changeover (rest between)", () => {
    const p = sessionPace(startSession(workout([slot("a", 10), slot("b", 30)], { plannedDuration: 60 }), T0), T0, PACE);
    expect(p.plannedMin).toBe(60);
    expect(p.rows.map((r) => r.plannedMin)).toEqual([10, 30]);
    expect(p.changeover).toEqual({ plannedMin: 20, spentMin: 0, remainingMin: 20 });
    expect(p.warmup).toBeNull();
    expect(p.remainingMin).toBe(60);
    expect(p.deltaMin).toBe(0);
  });

  it("planned warm-up and changeovers, measured from what the time went on", () => {
    const withChangeover: PaceSettings = { ...PACE, changeoverMin: 2 };
    let s = startSession(workout([slot("a", 10), slot("b", 30)], { warmup: { minutes: 15 } }), T0);
    let p = sessionPace(s, T0, withChangeover);
    expect(p.warmup).toEqual({ plannedMin: 15, spentMin: 0, remainingMin: 15 });
    expect(p.changeover).toEqual({ plannedMin: 2, spentMin: 0, remainingMin: 2 });
    expect(p.plannedMin).toBe(57);
    // 18 minutes of warm-up, then a: the warm-up ran 3 over.
    s = apply(s, (x) => startExercise(x, "a"), T0 + 18 * MIN);
    p = sessionPace(s, T0 + 18 * MIN, withChangeover);
    expect(p.warmup).toEqual({ plannedMin: 15, spentMin: 18, remainingMin: 0 });
    expect(p.deltaMin).toBe(3);
    // a done in 10; 4 minutes of changeover before b.
    s = apply(s, (x) => logSlot(x, "a", { duration: 10 }), T0 + 28 * MIN);
    s = apply(s, (x) => startExercise(x, "b"), T0 + 32 * MIN);
    p = sessionPace(s, T0 + 32 * MIN, withChangeover);
    expect(p.changeover).toMatchObject({ plannedMin: 2, spentMin: 4, remainingMin: 0 });
    expect(p.rows.map((r) => Math.round(r.spentMin))).toEqual([10, 0]);
    expect(p.deltaMin).toBe(5);
  });

  it("an exercise paused while the session runs on is changeover time", () => {
    let s = started(workout([slot("a", 10)], { changeover: 0 }));
    s = apply(s, (x) => pauseExercise(x), T0 + 3 * MIN);
    const p = sessionPace(s, T0 + 8 * MIN, PACE);
    expect(p.rows[0].spentMin).toBe(3);
    expect(p.changeover?.spentMin).toBe(5);
  });

  it("ending the warm-up without starting anything: changeover from there", () => {
    let s = startSession(workout([slot("a", 10)], { warmup: { minutes: 10 } }), T0);
    s = apply(s, (x) => endWarmup(x), T0 + 6 * MIN);
    const p = sessionPace(s, T0 + 9 * MIN, PACE);
    expect(p.warmup).toMatchObject({ spentMin: 6, remainingMin: 0 });
    expect(p.changeover?.spentMin).toBe(3);
  });

  it("parts adding up to more than the session length: their sum is the plan", () => {
    const p = sessionPace(startSession(workout([slot("a", 40), slot("b", 30)], { plannedDuration: 60 }), T0), T0, PACE);
    expect(p.plannedMin).toBe(70);
    expect(p.changeover).toBeNull();
    expect(p.deltaMin).toBe(0);
  });

  it("a circuit is one row, its members timed together", () => {
    const members = [
      slot("m1", 0, { groupId: "g", prescribed: { sets: 3, reps: 1, timeOn: 60 } }),
      slot("m2", 0, { groupId: "g", prescribed: { sets: 3, reps: 1, timeOn: 60 } }),
    ];
    const s = startSession(workout([slot("a", 10), ...members], { groups: [{ id: "g", rounds: 3, transition: 0, roundRest: 0 }] }), T0);
    const p = sessionPace(s, T0, PACE);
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
    const pace = sessionPace(s, T0 + 40 * MIN, PACE); // 10 min over on "a"
    expect(cutSuggestion(pace, 10, "a").map((r) => r.key)).toEqual(["c", "d"]);
    expect(cutSuggestion(pace, 3, "a").map((r) => r.key)).toEqual(["d"]);
    expect(cutSuggestion(pace, 100, "a").map((r) => r.key)).toEqual(["b", "c", "d"]);
  });
});

describe("paceBreaks: the breaks in the Time sheet", () => {
  let n = 0;
  const ids = () => `b${++n}`;
  const food = { id: "pb", at: 1, minutes: 25, kind: "food" as const, note: "Wrap" };
  const w = () => workout([slot("a", 10), slot("b", 20)], { plannedBreaks: [food] });

  it("lists a planned break still to come with its planned minutes, at its place", () => {
    const s = started(w());
    expect(paceBreaks(s, T0)).toEqual([{ key: "pb", at: 1, planned: food, reason: "food", note: "Wrap", status: "pending", plannedMin: 25, spentMin: 0, remainingMin: 25 }]);
    expect(sessionPace(s, T0, PACE).breaks).toHaveLength(1);
  });

  it("shows the one under way with what is left of it, and adds it to the breaks so far", () => {
    let s = started(w());
    s = apply(s, (x) => logSlot(x, "a", { duration: 10 }), T0 + 10 * MIN);
    s = apply(s, (x) => startBreak(x, T0 + 10 * MIN, "pb"), T0 + 10 * MIN);
    const [b] = paceBreaks(s, T0 + 22 * MIN);
    expect(b).toMatchObject({ status: "open", spentMin: 12, remainingMin: 13, plannedMin: 25 });
    const pace = sessionPace(s, T0 + 22 * MIN, PACE);
    expect(pace.breakSpentMin).toBe(12);
    // Still never session time: what is left of the break is only in the finish.
    expect(pace.breakMin).toBe(13);
  });

  it("an overrun break has nothing left, and counts all it took", () => {
    let s = started(w());
    s = apply(s, (x) => startBreak(x, T0 + 10 * MIN, "pb"), T0 + 10 * MIN);
    expect(paceBreaks(s, T0 + 40 * MIN)[0]).toMatchObject({ status: "open", spentMin: 30, remainingMin: 0 });
  });

  it("a taken planned break is done with the time it took; an unplanned one follows it at its place", () => {
    let s = started(w());
    s = apply(s, (x) => logSlot(x, "a", { duration: 10 }), T0 + 10 * MIN);
    s = apply(s, (x) => startBreak(x, T0 + 10 * MIN, "pb"), T0 + 10 * MIN);
    s = apply(s, (x) => endBreak(x, T0 + 32 * MIN, ids), T0 + 32 * MIN);
    s = apply(s, (x) => startBreak(x, T0 + 40 * MIN), T0 + 40 * MIN);
    s = apply(s, (x) => endBreak(x, T0 + 45 * MIN, ids, { reason: "interrupted" }), T0 + 45 * MIN);
    const list = paceBreaks(s, T0 + 50 * MIN);
    expect(list.map((b) => [b.status, b.at, b.plannedMin, Math.round(b.spentMin), b.reason])).toEqual([
      ["done", 1, 25, 22, "food"],
      ["done", 1, 0, 5, "interrupted"],
    ]);
    expect(Math.round(sessionPace(s, T0 + 50 * MIN, PACE).breakSpentMin)).toBe(27);
  });

  it("an unplanned break under way is listed as open, with no time left to count", () => {
    let s = started(workout([slot("a", 10)]));
    s = apply(s, (x) => startBreak(x, T0 + 3 * MIN), T0 + 3 * MIN);
    expect(paceBreaks(s, T0 + 9 * MIN)).toEqual([{ key: "open", at: 0, status: "open", plannedMin: 0, spentMin: 6, remainingMin: 0 }]);
  });
});
