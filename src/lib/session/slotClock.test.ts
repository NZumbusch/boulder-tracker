import { describe, it, expect } from "vitest";
import { startSession, pause, resume, logSlot, focusSlot, unfinishSlot, skipSlot, syncSlotClock, slotElapsedMs, type ActiveSession } from "./activeSession";
import { parseStoredSession, serializeSession } from "./persistSession";
import { startExercise, pauseExercise, wasStarted } from "./phases";
import type { ExerciseSlot, Workout } from "../types";

const T0 = Date.parse("2026-09-22T18:00:00.000Z");
const MIN = 60_000;
const slot = (id: string): ExerciseSlot => ({ id, typeId: `type-${id}`, prescribed: { duration: 20 } });
const workout = (ids: string[]): Workout => ({ id: "w1", status: "planned", date: null, weekId: "2026-W39", loadFactor: 0, exercises: ids.map(slot) });

/** What the store does: every change goes through syncSlotClock. */
function apply(s: ActiveSession, fn: (s: ActiveSession) => ActiveSession, now: number) {
  return syncSlotClock(s, fn(s), now);
}

describe("per-exercise clock (only a started exercise is timed)", () => {
  it("times nothing until an exercise is started; then only it", () => {
    let s = startSession(workout(["a", "b"]), T0);
    expect(slotElapsedMs(s, "a", T0 + 5 * MIN)).toBe(0);
    s = apply(s, (x) => startExercise(x, "a"), T0 + 5 * MIN);
    expect(slotElapsedMs(s, "a", T0 + 9 * MIN)).toBe(4 * MIN);
    expect(slotElapsedMs(s, "b", T0 + 9 * MIN)).toBe(0);
  });

  it("stops while the session is paused, and goes on after", () => {
    let s = apply(startSession(workout(["a"]), T0), (x) => startExercise(x, "a"), T0);
    s = apply(s, (x) => pause(x, T0 + 2 * MIN), T0 + 2 * MIN);
    expect(slotElapsedMs(s, "a", T0 + 30 * MIN)).toBe(2 * MIN);
    s = apply(s, (x) => resume(x, T0 + 30 * MIN), T0 + 30 * MIN);
    expect(slotElapsedMs(s, "a", T0 + 33 * MIN)).toBe(5 * MIN);
  });

  it("a finished exercise keeps its time; the next waits for its start (changeover meanwhile)", () => {
    let s = apply(startSession(workout(["a", "b"]), T0), (x) => startExercise(x, "a"), T0);
    s = apply(s, (x) => logSlot(x, "a", { duration: 12 }), T0 + 12 * MIN);
    expect(s.activeSlotId).toBeNull();
    expect(slotElapsedMs(s, "a", T0 + 20 * MIN)).toBe(12 * MIN);
    expect(slotElapsedMs(s, "b", T0 + 20 * MIN)).toBe(0);
    s = apply(s, (x) => startExercise(x, "b"), T0 + 15 * MIN);
    expect(slotElapsedMs(s, "b", T0 + 20 * MIN)).toBe(5 * MIN);
  });

  it("focusing another exercise doesn't start or stop anything; starting another moves the clock to it", () => {
    let s = apply(startSession(workout(["a", "b"]), T0), (x) => startExercise(x, "a"), T0);
    s = apply(s, (x) => focusSlot(x, 1), T0 + 4 * MIN);
    expect(slotElapsedMs(s, "a", T0 + 6 * MIN)).toBe(6 * MIN);
    s = apply(s, (x) => startExercise(x, "b"), T0 + 6 * MIN);
    expect(slotElapsedMs(s, "a", T0 + 11 * MIN)).toBe(6 * MIN);
    expect(slotElapsedMs(s, "b", T0 + 11 * MIN)).toBe(5 * MIN);
  });

  it("pausing an exercise stops its clock while the session runs on", () => {
    let s = apply(startSession(workout(["a"]), T0), (x) => startExercise(x, "a"), T0);
    s = apply(s, (x) => pauseExercise(x), T0 + 3 * MIN);
    expect(slotElapsedMs(s, "a", T0 + 10 * MIN)).toBe(3 * MIN);
    expect(wasStarted(s, "a")).toBe(true);
  });

  it("a reopened exercise carries on from its logged (possibly corrected) duration once started again", () => {
    let s = apply(startSession(workout(["a", "b"]), T0), (x) => startExercise(x, "a"), T0);
    s = apply(s, (x) => logSlot(x, "a", { duration: 15 }), T0 + 12 * MIN);
    s = apply(s, (x) => unfinishSlot(x, "a"), T0 + 20 * MIN);
    expect(slotElapsedMs(s, "a", T0 + 21 * MIN)).toBe(15 * MIN);
    s = apply(s, (x) => startExercise(x, "a"), T0 + 21 * MIN);
    expect(slotElapsedMs(s, "a", T0 + 22 * MIN)).toBe(16 * MIN);
  });

  it("does not time a skipped exercise", () => {
    let s = apply(startSession(workout(["a"]), T0), (x) => startExercise(x, "a"), T0);
    s = apply(s, (x) => skipSlot(x, "a"), T0 + MIN);
    expect(slotElapsedMs(s, "a", T0 + 10 * MIN)).toBe(MIN);
    expect(s.slotClock).toEqual({ slotId: null, since: null });
  });

  it("survives being saved and restored", () => {
    const s = apply(startSession(workout(["a"]), T0), (x) => startExercise(x, "a"), T0);
    const restored = parseStoredSession(serializeSession(s))!;
    expect(restored.activeSlotId).toBe("a");
    expect(slotElapsedMs(restored, "a", T0 + 3 * MIN)).toBe(3 * MIN);
  });
});

describe("time per exercise kept on save", () => {
  it("toCompletedWorkout writes minutesSpent for exercises worked on half a minute or more", async () => {
    const { toCompletedWorkout } = await import("./activeSession");
    let s = apply(startSession(workout(["a", "b", "c"]), T0), (x) => startExercise(x, "a"), T0);
    s = apply(s, (x) => logSlot(x, "a", { duration: 20 }), T0 + 12 * MIN);
    s = apply(s, (x) => startExercise(x, "b"), T0 + 12 * MIN);
    s = apply(s, (x) => logSlot(x, "b", { duration: 20 }), T0 + 12 * MIN + 10_000);
    s = apply(s, (x) => startExercise(x, "c"), T0 + 12 * MIN + 10_000);
    const w = toCompletedWorkout(s, T0 + 15 * MIN);
    expect(w.exercises.find((e) => e.id === "a")?.minutesSpent).toBe(12);
    expect(w.exercises.find((e) => e.id === "b")?.minutesSpent).toBeUndefined(); // 10 s
    expect(w.exercises.find((e) => e.id === "c")?.minutesSpent).toBe(2.8); // still running on it: 2 min 50 s
  });
});
