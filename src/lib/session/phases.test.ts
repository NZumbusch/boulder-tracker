import { describe, it, expect } from "vitest";
import { startSession, logSlot, pause, resume, syncSlotClock, slotElapsedMs, toCompletedWorkout, phaseOf, type ActiveSession } from "./activeSession";
import { startExercise, pauseExercise, endWarmup, creditUnstarted, segmentTotals, plannedChangeoverTotal, changeoverMinutes, phaseLabel, wasStarted, nowLine, autoStartDue, releaseAutoStart } from "./phases";
import { parseStoredSession, serializeSession } from "./persistSession";
import { generateWorkoutsFromTemplate } from "../planning/generateWorkoutsFromTemplate";
import type { ExerciseSlot, Workout } from "../types";

const T0 = Date.parse("2026-12-16T17:00:00.000Z");
const MIN = 60_000;
const slot = (id: string, extra: Partial<ExerciseSlot> = {}): ExerciseSlot => ({ id, typeId: `type-${id}`, prescribed: { duration: 20 }, ...extra });
const workout = (exercises: ExerciseSlot[], extra: Partial<Workout> = {}): Workout => ({ id: "w", status: "planned", date: null, weekId: "2026-W51", loadFactor: 0, exercises, ...extra });
const apply = (s: ActiveSession, fn: (s: ActiveSession) => ActiveSession, now: number) => syncSlotClock(s, fn(s), now);
const kinds = (s: ActiveSession | Workout) => ((("workout" in s ? s.workout : s).segments) ?? []).map((g) => `${g.kind}${g.slotId ? `:${g.slotId}` : ""} ${g.minutes}`);

describe("what the time counts as", () => {
  it("opens in warm-up; an exercise started; changeover after it; break while paused", () => {
    let s = startSession(workout([slot("a"), slot("b")]), T0);
    expect(phaseOf(s)).toEqual({ kind: "warmup" });
    s = apply(s, (x) => startExercise(x, "a"), T0 + 12 * MIN);
    expect(phaseOf(s)).toEqual({ kind: "exercise", slotId: "a" });
    s = apply(s, (x) => logSlot(x, "a", { duration: 20 }), T0 + 32 * MIN);
    expect(phaseOf(s)).toEqual({ kind: "changeover" });
    s = apply(s, (x) => pause(x, T0 + 35 * MIN), T0 + 35 * MIN);
    expect(phaseOf(s)).toEqual({ kind: "break" });
    s = apply(s, (x) => resume(x, T0 + 45 * MIN), T0 + 45 * MIN);
    s = apply(s, (x) => startExercise(x, "b"), T0 + 47 * MIN);
    expect(kinds(s)).toEqual(["warmup 12", "exercise:a 20", "changeover 3", "break 10", "changeover 2"]);
    const done = toCompletedWorkout(s, T0 + 60 * MIN);
    expect(kinds(done)).toEqual(["warmup 12", "exercise:a 20", "changeover 3", "break 10", "changeover 2", "exercise:b 13"]);
    expect(segmentTotals(done)).toEqual({ warmup: 12, exercise: 33, changeover: 5, break: 10 });
  });

  it("a circuit is one stretch, filed under its first member; the active member hands over as members are logged", () => {
    let s = startSession(workout([slot("m1", { groupId: "g" }), slot("m2", { groupId: "g" }), slot("c")], { groups: [{ id: "g", rounds: 2 }] }), T0);
    s = apply(s, (x) => startExercise(x, "m1"), T0);
    s = apply(s, (x) => logSlot(x, "m1", { duration: 5 }), T0 + 5 * MIN);
    expect(s.activeSlotId).toBe("m2");
    expect(phaseOf(s)).toEqual({ kind: "exercise", slotId: "m1" });
    s = apply(s, (x) => logSlot(x, "m2", { duration: 5 }), T0 + 9 * MIN);
    expect(s.activeSlotId).toBeNull();
    expect(kinds(s)).toEqual(["exercise:m1 9"]);
  });

  it("pause on the exercise: changeover while the session runs on; ending the warm-up early: changeover too", () => {
    let s = apply(startSession(workout([slot("a")]), T0), (x) => endWarmup(x), T0 + 4 * MIN);
    s = apply(s, (x) => startExercise(x, "a"), T0 + 5 * MIN);
    s = apply(s, (x) => pauseExercise(x), T0 + 8 * MIN);
    s = apply(s, (x) => startExercise(x, "a"), T0 + 10 * MIN);
    expect(kinds(s)).toEqual(["warmup 4", "changeover 1", "exercise:a 3", "changeover 2"]);
  });

  it("nothing starts during a break; a done exercise can't be started", () => {
    let s = apply(startSession(workout([slot("a"), slot("b")]), T0), (x) => pause(x, T0), T0);
    expect(startExercise(s, "a")).toBe(s);
    s = apply(s, (x) => resume(x, T0 + MIN), T0 + MIN);
    s = apply(s, (x) => startExercise(x, "a"), T0 + MIN);
    s = apply(s, (x) => logSlot(x, "a", { duration: 1 }), T0 + 2 * MIN);
    expect(startExercise(s, "a")).toBe(s);
  });

  it("segments under 5 s are dropped, and the same thing twice in a row is merged", () => {
    let s = startSession(workout([slot("a")]), T0);
    s = apply(s, (x) => startExercise(x, "a"), T0 + 2_000);
    s = apply(s, (x) => pauseExercise(x), T0 + 5 * MIN);
    s = apply(s, (x) => startExercise(x, "a"), T0 + 5 * MIN + 3_000);
    s = apply(s, (x) => pauseExercise(x), T0 + 9 * MIN);
    expect(kinds(s)).toEqual(["exercise:a 9"]);
  });
});

describe("an exercise finished without Start", () => {
  it("gets the time since the last thing ended, less one changeover", () => {
    let s = apply(startSession(workout([slot("a"), slot("b")]), T0), (x) => startExercise(x, "a"), T0);
    s = apply(s, (x) => logSlot(x, "a", { duration: 10 }), T0 + 10 * MIN);
    // b done straight away 25 minutes later, Start never tapped.
    expect(wasStarted(s, "b")).toBe(false);
    s = apply(s, (x) => logSlot(creditUnstarted(x, "b", T0 + 35 * MIN, 2), "b", { duration: 20 }), T0 + 35 * MIN);
    expect(slotElapsedMs(s, "b", T0 + 40 * MIN)).toBe(23 * MIN);
    expect(kinds(s)).toEqual(["exercise:a 10", "changeover 2", "exercise:b 23"]);
  });

  it("works from the warm-up too, and does nothing for a started one or a short gap", () => {
    let s = startSession(workout([slot("a")]), T0);
    s = creditUnstarted(s, "a", T0 + 30 * MIN, 2);
    expect(s.slotMs?.a).toBe(28 * MIN);
    expect(s.warmupDone).toBe(true);
    const started = apply(startSession(workout([slot("a")]), T0), (x) => startExercise(x, "a"), T0);
    expect(creditUnstarted(started, "a", T0 + 30 * MIN, 2)).toBe(started);
    const short = startSession(workout([slot("a")]), T0);
    expect(creditUnstarted(short, "a", T0 + 2 * MIN, 2)).toBe(short);
  });
});

describe("plans and words", () => {
  it("changeover: the session's own, else the default; one per gap between items (a circuit is one)", () => {
    expect(changeoverMinutes({ changeover: 5 })).toBe(5);
    expect(changeoverMinutes({ changeover: 0 })).toBe(0);
    expect(changeoverMinutes({}, 3)).toBe(3);
    expect(plannedChangeoverTotal(workout([slot("a"), slot("m1", { groupId: "g" }), slot("m2", { groupId: "g" })], { groups: [{ id: "g", rounds: 2 }], changeover: 4 }))).toBe(4);
  });
  it("the header's word", () => {
    let s = startSession(workout([slot("a")]), T0);
    const name = () => "Board";
    expect(phaseLabel(s, name)).toBe("Warm-up");
    s = apply(s, (x) => startExercise(x, "a"), T0);
    expect(phaseLabel(s, name)).toBe("Board");
    s = apply(s, (x) => pauseExercise(x), T0);
    expect(phaseLabel(s, name)).toBe("Changeover");
  });
  it("a template's warm-up and changeover reach every week's session", () => {
    const [w] = generateWorkoutsFromTemplate("2026-W52", [{ id: "t", exercises: [slot("a")], warmup: { minutes: 15, notes: "Easy circuits" }, changeover: 3 }]);
    expect(w.warmup).toEqual({ minutes: 15, notes: "Easy circuits" });
    expect(w.changeover).toBe(3);
  });
});

describe("kept on the device", () => {
  it("the active exercise, the warm-up and the stretch under way survive a restart", () => {
    const s = apply(startSession(workout([slot("a")]), T0), (x) => startExercise(x, "a"), T0 + MIN);
    const back = parseStoredSession(serializeSession(s))!;
    expect(back.activeSlotId).toBe("a");
    expect(back.warmupDone).toBe(true);
    expect(back.segment).toEqual({ kind: "exercise", slotId: "a", since: T0 + MIN });
  });
  it("a session kept by the version before (no activeSlotId): the exercise in focus counts as started", () => {
    const old = JSON.parse(serializeSession(startSession(workout([slot("a")]), T0)));
    delete old.activeSlotId; delete old.warmupDone; delete old.segment;
    old.slotClock = { slotId: "a", since: T0 };
    const back = parseStoredSession(JSON.stringify(old))!;
    expect(back.activeSlotId).toBe("a");
    expect(back.warmupDone).toBe(true);
    expect(slotElapsedMs(back, "a", T0 + 4 * MIN)).toBe(4 * MIN);
  });
});

import { estimateSessionDuration } from "../planning/sessionDuration";
import { NO_LEARNED } from "../planning/sessionDuration";
describe("a planned session's length", () => {
  it("adds its own warm-up, changeover per gap and planned breaks; without them it is as before", () => {
    const base = workout([slot("a"), slot("b"), slot("c")]);
    const plain = estimateSessionDuration(base, NO_LEARNED);
    expect(estimateSessionDuration({ ...base, warmup: { minutes: 15 }, changeover: 3, plannedBreaks: [{ id: "x", at: 1, minutes: 30, kind: "food" }] }, NO_LEARNED)).toBe(plain + 15 + 6 + 30);
    expect(estimateSessionDuration({ ...base, warmup: { notes: "Bands" } }, NO_LEARNED)).toBe(plain);
    expect(estimateSessionDuration({ ...base, plannedDuration: 120, warmup: { minutes: 15 } }, NO_LEARNED)).toBe(120);
  });
});

describe("restarting a session", () => {
  it("with exercises already logged: the warm-up was done the first time", () => {
    const s = startSession(workout([{ ...slot("a"), logged: { duration: 20 } }, slot("b")]), T0);
    expect(s.warmupDone).toBe(true);
    expect(phaseOf(s)).toEqual({ kind: "changeover" });
    expect(startSession(workout([slot("a")]), T0).warmupDone).toBe(false);
  });
});

describe("nowLine", () => {
  const o = { between: false, complete: false };
  it("names the exercise under way", () => expect(nowLine("exercise", "Max hangs", o)).toBe("Max hangs"));
  it("says what follows the warm-up", () => expect(nowLine("warmup", "Max hangs", o)).toBe("Warm-up · next: Max hangs"));
  it("says Next between exercises", () => expect(nowLine("changeover", "Rows", { between: true, complete: false })).toBe("Next: Rows"));
  it("drops Next once everything is done", () => expect(nowLine("changeover", "Rows", { between: true, complete: true })).toBe("Rows"));
  it("says Break during one, with or without a current exercise", () => { expect(nowLine("break", "Rows", o)).toBe("Break"); expect(nowLine("break", undefined, o)).toBe("Break"); });
  it("has nothing to say without an exercise", () => expect(nowLine("exercise", undefined, o)).toBeUndefined());
});

describe("the next exercise starting by itself", () => {
  const AFTER = { mode: 1 as const, changeoverMin: 2, warmup: false };
  const afterA = () => {
    let s = startSession(workout([slot("a"), slot("b"), slot("c")], { warmup: { minutes: 10 } }), T0);
    s = apply(s, (x) => startExercise(x, "a"), T0 + 10 * MIN);
    return apply(s, (x) => logSlot(x, "a", { duration: 20 }), T0 + 30 * MIN);
  };

  it("after the changeover: the exercise in focus, due when the planned changeover is up", () => {
    const s = afterA();
    expect(autoStartDue(s, AFTER)).toEqual({ slotId: "b", at: T0 + 32 * MIN });
    expect(autoStartDue(s, { ...AFTER, changeoverMin: 5 })!.at).toBe(T0 + 35 * MIN);
    // Another exercise picked first: that one starts.
    expect(autoStartDue({ ...s, currentIndex: 2 }, AFTER)!.slotId).toBe("c");
  });

  it("right away: at once; off: never", () => {
    const s = afterA();
    expect(autoStartDue(s, { ...AFTER, mode: 2 })).toEqual({ slotId: "b", at: T0 + 30 * MIN });
    expect(autoStartDue(s, { ...AFTER, mode: 0 })).toBeNull();
  });

  it("started from when it was due: the changeover is the planned one, the rest is the exercise's", () => {
    let s = afterA();
    const due = autoStartDue(s, AFTER)!;
    // The app comes back 7 minutes into the changeover: b started at 32, not at 37.
    s = syncSlotClock(s, startExercise(s, due.slotId), due.at);
    expect(slotElapsedMs(s, "b", T0 + 37 * MIN)).toBe(5 * MIN);
    expect(kinds(s)).toEqual(["warmup 10", "exercise:a 20", "changeover 2"]);
    expect(autoStartDue(s, AFTER)).toBeNull();
  });

  it("never during a break, while an exercise runs, after a hand pause, or with nothing left", () => {
    let s = afterA();
    expect(autoStartDue(apply(s, (x) => pause(x, T0 + 31 * MIN), T0 + 31 * MIN), AFTER)).toBeNull();
    s = apply(s, (x) => startExercise(x, "b"), T0 + 31 * MIN);
    expect(autoStartDue(s, AFTER)).toBeNull();
    s = apply(s, (x) => pauseExercise(x), T0 + 40 * MIN);
    expect(s.autoStartHeld).toBe(true);
    expect(autoStartDue(s, AFTER)).toBeNull();
    // Logging (or starting) one lets it work again.
    s = apply(s, (x) => releaseAutoStart(logSlot(x, "b", { duration: 9 }), T0 + 45 * MIN), T0 + 45 * MIN);
    expect(autoStartDue(s, AFTER)).toEqual({ slotId: "c", at: T0 + 47 * MIN });
    s = apply(s, (x) => releaseAutoStart(logSlot(x, "c", { duration: 9 }), T0 + 50 * MIN), T0 + 50 * MIN);
    expect(autoStartDue(s, AFTER)).toBeNull();
    expect(startExercise({ ...afterA(), autoStartHeld: true }, "b").autoStartHeld).toBeUndefined();
  });

  it("logging one paused by hand long ago: the changeover to the next counts from the log, not the pause", () => {
    let s = apply(afterA(), (x) => startExercise(x, "b"), T0 + 31 * MIN);
    s = apply(s, (x) => pauseExercise(x), T0 + 40 * MIN);
    s = apply(s, (x) => releaseAutoStart(logSlot(x, "b", { duration: 9 }), T0 + 50 * MIN), T0 + 50 * MIN);
    expect(autoStartDue(s, AFTER)!.at).toBe(T0 + 52 * MIN);
    expect(autoStartDue(s, { ...AFTER, mode: 2 })!.at).toBe(T0 + 50 * MIN);
  });

  it("after a break the changeover starts again from the resume", () => {
    let s = afterA();
    s = apply(s, (x) => pause(x, T0 + 31 * MIN), T0 + 31 * MIN);
    s = apply(s, (x) => resume(x, T0 + 61 * MIN), T0 + 61 * MIN);
    expect(autoStartDue(s, AFTER)!.at).toBe(T0 + 63 * MIN);
  });

  it("the warm-up only with its own setting and planned minutes, counting the warm-up before a break", () => {
    let s = startSession(workout([slot("a")], { warmup: { minutes: 10 } }), T0);
    expect(autoStartDue(s, AFTER)).toBeNull();
    expect(autoStartDue(s, { ...AFTER, warmup: true })).toEqual({ slotId: "a", at: T0 + 10 * MIN });
    s = apply(s, (x) => pause(x, T0 + 6 * MIN), T0 + 6 * MIN);
    s = apply(s, (x) => resume(x, T0 + 20 * MIN), T0 + 20 * MIN);
    expect(autoStartDue(s, { ...AFTER, warmup: true })!.at).toBe(T0 + 24 * MIN);
    expect(autoStartDue(startSession(workout([slot("a")]), T0), { ...AFTER, warmup: true })).toBeNull();
    // Warm-up ended by hand: the changeover rule takes over.
    const ended = apply(startSession(workout([slot("a")]), T0), (x) => endWarmup(x), T0 + 5 * MIN);
    expect(autoStartDue(ended, AFTER)!.at).toBe(T0 + 7 * MIN);
  });

  it("the hold is kept with the running session on the device", () => {
    const held = apply(apply(afterA(), (x) => startExercise(x, "b"), T0 + 31 * MIN), (x) => pauseExercise(x), T0 + 33 * MIN);
    expect(parseStoredSession(serializeSession(held))!.autoStartHeld).toBe(true);
    expect(parseStoredSession(serializeSession(afterA()))!.autoStartHeld).toBeUndefined();
  });
});
