import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { SessionStore } from "./sessionStore.svelte";
import { DEFAULT_SESSION_SETTINGS, type SessionSettings } from "../session/settings";
import { ACTIVE_SESSION_KEY } from "../session/persistSession";
import type { ExerciseSlot, Workout } from "../types";

/**
 * Covers the reactive/persisted wrapper specifically - the parts that
 * `activeSession.test.ts` can't reach because they're about storage, the
 * one-session-at-a-time invariant, and the ticker's lifecycle.
 */

/** Minimal in-memory localStorage - the store only uses get/set/remove. */
function installLocalStorage(): Map<string, string> {
  const map = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  });
  return map;
}

function slot(id: string): ExerciseSlot {
  return { id, typeId: `type-${id}`, prescribed: { duration: 20 } };
}

function workout(id = "w1", exercises = [slot("a"), slot("b")]): Workout {
  return {
    id,
    status: "planned",
    date: null,
    weekId: "2026-W39",
    notes: "Session",
    loadFactor: 0,
    exercises,
  };
}

let store: Map<string, string>;

beforeEach(() => {
  store = installLocalStorage();
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("the one-session-at-a-time invariant", () => {
  it("starts with no session", () => {
    const s = new SessionStore();
    expect(s.isActive).toBe(false);
    expect(s.session).toBeNull();
  });

  it("starts a session and opens the modal", () => {
    const s = new SessionStore();
    expect(s.start(workout())).toBe(true);
    expect(s.isActive).toBe(true);
    expect(s.isModalOpen).toBe(true);
  });

  it("refuses a second session rather than replacing the first", () => {
    const s = new SessionStore();
    s.start(workout("first"), { sourceWorkoutId: "first" });
    s.logExercise("a", { duration: 25 });

    expect(s.start(workout("second"))).toBe(false);
    expect(s.session!.workout.id).toBe("first");
    // The logged work is still there - this is the whole point of refusing.
    expect(s.session!.workout.exercises[0].logged).toEqual({ duration: 25 });
  });

  it("allows a new session once the previous one is discarded", () => {
    const s = new SessionStore();
    s.start(workout("first"));
    s.discard();
    expect(s.isActive).toBe(false);
    expect(s.start(workout("second"))).toBe(true);
    expect(s.session!.workout.id).toBe("second");
  });

  it("recognises the running session by its own id and by its source id", () => {
    const s = new SessionStore();
    s.start(workout("w1"), { sourceWorkoutId: "planned-7" });
    expect(s.isRunning("w1")).toBe(true);
    expect(s.isRunning("planned-7")).toBe(true);
    expect(s.isRunning("something-else")).toBe(false);
  });

  it("reports nothing as running when no session is active", () => {
    expect(new SessionStore().isRunning("w1")).toBe(false);
  });
});

describe("persistence", () => {
  it("writes the session to localStorage on start", () => {
    new SessionStore().start(workout());
    expect(store.has(ACTIVE_SESSION_KEY)).toBe(true);
  });

  it("persists every edit, not just the start", () => {
    const s = new SessionStore();
    s.start(workout());
    s.logExercise("a", { duration: 31 });

    const stored = JSON.parse(store.get(ACTIVE_SESSION_KEY)!);
    expect(stored.workout.exercises[0].logged).toEqual({ duration: 31 });
  });

  it("restores a session a fresh store finds in storage", () => {
    const first = new SessionStore();
    first.start(workout("w1"), { sourceWorkoutId: "w1" });
    first.logExercise("a", { duration: 31 });
    first.skipExercise("b");

    const restored = new SessionStore();
    expect(restored.isActive).toBe(true);
    expect(restored.session!.workout.exercises[0].logged).toEqual({ duration: 31 });
    expect(restored.session!.workout.exercises[1].skipped).toBe(true);
    expect(restored.isRunning("w1")).toBe(true);
  });

  it("clears storage when the session is discarded", () => {
    const s = new SessionStore();
    s.start(workout());
    s.discard();
    expect(store.has(ACTIVE_SESSION_KEY)).toBe(false);
    expect(new SessionStore().isActive).toBe(false);
  });

  it("does not restore the modal open - a restart lands on the normal screen", () => {
    new SessionStore().start(workout());
    expect(new SessionStore().isModalOpen).toBe(false);
  });

  it("starts clean rather than throwing when storage holds garbage", () => {
    store.set(ACTIVE_SESSION_KEY, "{not json");
    expect(() => new SessionStore()).not.toThrow();
    expect(new SessionStore().isActive).toBe(false);
  });

  it("keeps working when localStorage writes throw", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => null,
      setItem: () => { throw new Error("QuotaExceededError"); },
      removeItem: () => {},
    });
    const s = new SessionStore();
    expect(() => s.start(workout())).not.toThrow();
    expect(s.isActive).toBe(true);
    expect(() => s.logExercise("a", { duration: 20 })).not.toThrow();
    expect(s.session!.workout.exercises[0].logged).toEqual({ duration: 20 });
  });
});

describe("derived readouts", () => {
  it("reports progress as exercises are settled", () => {
    const s = new SessionStore();
    s.start(workout());
    expect(s.progress).toEqual({ done: 0, skipped: 0, settled: 0, total: 2 });

    s.logExercise("a", { duration: 20 });
    expect(s.progress.settled).toBe(1);
    expect(s.isComplete).toBe(false);

    s.skipExercise("b");
    expect(s.progress).toEqual({ done: 1, skipped: 1, settled: 2, total: 2 });
    expect(s.isComplete).toBe(true);
  });

  it("reports zeroes with no session rather than throwing", () => {
    const s = new SessionStore();
    expect(s.progress).toEqual({ done: 0, skipped: 0, settled: 0, total: 0 });
    expect(s.elapsedMinutes).toBe(0);
    expect(s.expectedMinutes).toBe(0);
    expect(s.isComplete).toBe(false);
    expect(s.isPaused).toBe(false);
    expect(s.currentSlot).toBeUndefined();
    expect(s.workout).toBeNull();
    expect(s.exercises).toEqual([]);
  });

  it("estimates the expected length from the exercises", () => {
    const s = new SessionStore();
    s.start(workout());
    expect(s.expectedMinutes).toBe(40);
  });

  it("advances the current slot as exercises are logged", () => {
    const s = new SessionStore();
    s.start(workout());
    expect(s.currentSlot?.id).toBe("a");
    s.logExercise("a", { duration: 20 });
    expect(s.currentSlot?.id).toBe("b");
  });
});

describe("the clock and its ticker", () => {
  it("counts elapsed time as the ticker fires", () => {
    const s = new SessionStore();
    s.start(workout());
    expect(s.elapsedMinutes).toBe(0);

    vi.advanceTimersByTime(5 * 60_000);
    expect(s.elapsedMinutes).toBe(5);
  });

  it("stops counting while paused and resumes cleanly", () => {
    const s = new SessionStore();
    s.start(workout());

    vi.advanceTimersByTime(10 * 60_000);
    s.togglePause();
    expect(s.isPaused).toBe(true);

    vi.advanceTimersByTime(60 * 60_000);
    expect(s.elapsedMinutes).toBe(10);

    s.togglePause();
    vi.advanceTimersByTime(5 * 60_000);
    expect(s.elapsedMinutes).toBe(15);
  });

  it("ticks while running and during a break (its timer runs on screen), and not at all once the session ends", () => {
    const s = new SessionStore();
    s.start(workout());
    expect(vi.getTimerCount()).toBe(1);

    s.pause();
    expect(s.session?.openBreak).toBeDefined();
    expect(vi.getTimerCount()).toBe(1);

    s.resume();
    expect(vi.getTimerCount()).toBe(1);

    s.discard();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("resumes a restored session's clock from where it left off", () => {
    const first = new SessionStore();
    first.start(workout());
    vi.advanceTimersByTime(12 * 60_000);
    first.pause();

    const restored = new SessionStore();
    expect(restored.elapsedMinutes).toBe(12);
    expect(restored.isPaused).toBe(true);
  });
});

describe("finishing", () => {
  it("builds a completed workout without ending the session", () => {
    const s = new SessionStore();
    s.start(workout());
    s.logExercise("a", { duration: 25 });
    vi.advanceTimersByTime(47 * 60_000);

    const finished = s.buildCompletedWorkout()!;
    expect(finished.status).toBe("completed");
    expect(finished.actualDuration).toBe(47);
    expect(finished.exercises[0].logged).toEqual({ duration: 25 });

    // Still running - the caller clears it only once the save succeeded.
    expect(s.isActive).toBe(true);
    expect(store.has(ACTIVE_SESSION_KEY)).toBe(true);
  });

  it("honours an overridden duration", () => {
    const s = new SessionStore();
    s.start(workout());
    vi.advanceTimersByTime(200 * 60_000);
    expect(s.buildCompletedWorkout({ actualDuration: 90 })!.actualDuration).toBe(90);
  });

  it("returns null with no session running", () => {
    expect(new SessionStore().buildCompletedWorkout()).toBeNull();
  });
});

describe("modal vs bubble", () => {
  it("minimising leaves the session running", () => {
    const s = new SessionStore();
    s.start(workout());
    s.minimize();
    expect(s.isModalOpen).toBe(false);
    expect(s.isActive).toBe(true);
    vi.advanceTimersByTime(3 * 60_000);
    expect(s.elapsedMinutes).toBe(3);
  });

  it("reopens to the same session", () => {
    const s = new SessionStore();
    s.start(workout());
    s.minimize();
    s.openModal();
    expect(s.isModalOpen).toBe(true);
    expect(s.session!.workout.id).toBe("w1");
  });
});

describe("editing through the store", () => {
  it("adds an exercise as extra under the default preference", () => {
    const s = new SessionStore();
    s.start(workout());
    s.addExercise({ id: "x", typeId: "pullups", values: { sets: 3, reps: 8 } }, "none");

    const added = s.exercises.at(-1)!;
    expect(added.logged).toEqual({ sets: 3, reps: 8 });
    expect(added.prescribed).toBeUndefined();
  });

  it("adds an exercise as planned under 'mirror'", () => {
    const s = new SessionStore();
    s.start(workout());
    s.addExercise({ id: "x", typeId: "pullups", values: { sets: 3, reps: 8 } }, "mirror");
    expect(s.exercises.at(-1)!.prescribed).toEqual({ sets: 3, reps: 8 });
  });

  it("removes and reorders exercises", () => {
    const s = new SessionStore();
    s.start(workout("w1", [slot("a"), slot("b"), slot("c")]));

    s.reorderExercises([s.exercises[2], s.exercises[0], s.exercises[1]]);
    expect(s.exercises.map((e) => e.id)).toEqual(["c", "a", "b"]);

    s.removeExercise("a");
    expect(s.exercises.map((e) => e.id)).toEqual(["c", "b"]);
  });

  it("un-finishes an exercise back to pending and focuses it", () => {
    const s = new SessionStore();
    s.start(workout());
    s.logExercise("a", { duration: 25 });
    expect(s.currentSlot?.id).toBe("b");

    s.unfinishExercise("a");
    expect(s.exercises[0].logged).toBeUndefined();
    expect(s.currentSlot?.id).toBe("a");
  });

  it("ignores edits when no session is running", () => {
    const s = new SessionStore();
    expect(() => {
      s.logExercise("a", {});
      s.skipExercise("a");
      s.removeExercise("a");
      s.focusExercise(2);
      s.updateWorkout({ notes: "x" });
      s.togglePause();
    }).not.toThrow();
    expect(s.isActive).toBe(false);
  });
});

describe("breaks (a pause is a break)", () => {
  it("the footer's Break starts the planned break whose turn it is, else a plain one", () => {
    const s = new SessionStore();
    s.start({ ...workout(), plannedBreaks: [{ id: "p1", at: 1, minutes: 20, kind: "food" }] });
    s.takeBreak();
    expect(s.openBreak?.plannedId).toBeUndefined(); // nothing done yet: not its turn
    s.resume();
    s.logExercise("a", { duration: 20 });
    s.takeBreak();
    expect(s.openBreak?.plannedId).toBe("p1");
    s.resume({ reason: "food" });
    s.skipPlannedBreak("p1"); // taken already: a no-op for the due logic
    expect(s.duePlannedBreak).toBeUndefined();
  });

  it("a skipped planned break isn't due; a taken one can be corrected", () => {
    const s = new SessionStore();
    s.start({ ...workout(), plannedBreaks: [{ id: "p1", at: 1, minutes: 20, kind: "food" }] });
    s.logExercise("a", { duration: 20 });
    expect(s.duePlannedBreak?.id).toBe("p1");
    s.skipPlannedBreak("p1");
    expect(s.breakSkipped("p1")).toBe(true);
    expect(s.duePlannedBreak).toBeUndefined();
    s.unskipPlannedBreak("p1");
    s.startPlannedBreak("p1");
    vi.advanceTimersByTime(60_000);
    s.resume({ reason: "food" });
    const id = s.workout!.breaks![0].id;
    s.changeTakenBreak(id, { minutes: 25, note: "rice" });
    expect(s.workout!.breaks![0]).toMatchObject({ minutes: 25, note: "rice", plannedId: "p1" });
    s.changeTakenBreak(id, null);
    expect(s.workout!.breaks).toBeUndefined();
  });

  it("asks for the reason of a break long enough to keep, records it with the reason, and never counts it as time", () => {
    const s = new SessionStore();
    s.start(workout());
    vi.advanceTimersByTime(10 * 60_000);
    s.pause();
    expect(s.openBreak).not.toBeNull();
    vi.advanceTimersByTime(30_000);
    expect(s.needsReason).toBe(false);
    vi.advanceTimersByTime(7 * 60_000);
    expect(s.needsReason).toBe(true);
    expect(s.breakMs).toBe(7.5 * 60_000);
    s.describeBreak({ note: "pasta" });
    s.resume({ reason: "food" });
    expect(s.isPaused).toBe(false);
    expect(s.askReasonFor).toBeNull();
    expect(s.workout!.breaks).toEqual([expect.objectContaining({ minutes: 7.5, reason: "food", note: "pasta", at: 0 })]);
    expect(s.elapsedMinutes).toBe(10);
  });

  it("a resume that could not ask (the notification) asks afterwards, once", () => {
    const s = new SessionStore();
    s.start(workout());
    s.pause();
    vi.advanceTimersByTime(5 * 60_000);
    s.resume();
    const id = s.askReasonFor!;
    expect(id).toBeTruthy();
    s.explainBreak(id, "interrupted", "phone");
    expect(s.askReasonFor).toBeNull();
    expect(s.workout!.breaks![0]).toMatchObject({ reason: "interrupted", note: "phone" });
    // Skipping the question closes it with no reason.
    s.pause();
    vi.advanceTimersByTime(3 * 60_000);
    s.resume();
    s.explainBreak(s.askReasonFor!);
    expect(s.askReasonFor).toBeNull();
    expect(s.workout!.breaks![1].reason).toBeUndefined();
  });

  it("a planned break: started, counts down, recorded against the plan; finishing during a break records it", () => {
    const s = new SessionStore();
    s.start(workout());
    s.setPlannedBreaks([{ id: "din", at: 1, minutes: 30, kind: "food" }]);
    expect(s.duePlannedBreak).toBeUndefined();
    s.logExercise("a", { duration: 20 });
    expect(s.duePlannedBreak?.id).toBe("din");
    s.startPlannedBreak("din");
    expect(s.needsReason).toBe(false);
    vi.advanceTimersByTime(32 * 60_000);
    const done = s.buildCompletedWorkout()!;
    expect(done.breaks).toEqual([expect.objectContaining({ plannedId: "din", minutes: 32, reason: "food" })]);
    expect(done.plannedBreaks).toEqual([{ id: "din", at: 1, minutes: 30, kind: "food" }]);
  });

  it("an open break survives the app being closed", () => {
    const first = new SessionStore();
    first.start(workout());
    first.pause();
    first.describeBreak({ reason: "rest" });
    vi.advanceTimersByTime(4 * 60_000);
    const restored = new SessionStore();
    expect(restored.openBreak).toMatchObject({ reason: "rest" });
    expect(restored.breakMs).toBe(4 * 60_000);
    restored.resume();
    expect(restored.workout!.breaks![0]).toMatchObject({ minutes: 4, reason: "rest" });
  });
});

describe("updating the app in the middle of a session", () => {
  /** A session exactly as the version before breaks kept it (2026-12-01, main 7f4e4e1): no openBreak, no breaks. */
  const before = (runningSince: number | null) => JSON.stringify({
    workout: { ...workout(), exercises: [{ ...slot("a"), logged: { duration: 20 } }, slot("b")] },
    startedAt: new Date(Date.now() - 40 * 60_000).toISOString(),
    accumulatedMs: 35 * 60_000,
    runningSince,
    currentIndex: 1,
    sourceWorkoutId: null,
    slotMs: { a: 20 * 60_000 },
    slotClock: { slotId: runningSince === null ? null : "b", since: runningSince },
  });

  it("a running session carries on: same clock, same logged exercise, pause and finish work", () => {
    store.set(ACTIVE_SESSION_KEY, before(Date.now() - 5 * 60_000));
    const s = new SessionStore();
    expect(s.session).not.toBeNull();
    expect(s.isPaused).toBe(false);
    expect(s.elapsedMinutes).toBe(40);
    expect(s.workout!.exercises[0].logged).toEqual({ duration: 20 });
    s.pause();
    vi.advanceTimersByTime(3 * 60_000);
    s.resume({ reason: "food" });
    const done = s.buildCompletedWorkout()!;
    expect(done.actualDuration).toBe(40);
    expect(done.breaks).toEqual([expect.objectContaining({ minutes: 3, reason: "food" })]);
  });

  it("a session left paused by the old version resumes without asking and without a break to record", () => {
    store.set(ACTIVE_SESSION_KEY, before(null));
    const s = new SessionStore();
    expect(s.isPaused).toBe(true);
    expect(s.openBreak).toBeNull();
    expect(s.needsReason).toBe(false);
    s.togglePause();
    expect(s.isPaused).toBe(false);
    expect(s.askReasonFor).toBeNull();
    expect(s.workout!.breaks ?? []).toEqual([]);
    expect(s.elapsedMinutes).toBe(35);
  });
});

describe("the next exercise starting by itself (Settings -> Live sessions)", () => {
  it("starts after the changeover, from when it was due, and Undo puts the time back to changeover", async () => {
    const s = new SessionStore(() => ({ ...DEFAULT_SESSION_SETTINGS, autoStart: 1 }));
    s.start(workout());
    s.startExercise("a");
    s.logExercise("a", { duration: 20 });
    vi.advanceTimersByTime(90_000);
    expect(s.activeSlotId).toBeNull();
    vi.advanceTimersByTime(31_000);
    expect(s.activeSlotId).toBe("b");
    expect(s.autoStarted?.slotId).toBe("b");
    // Started at the 2-minute mark, not at the tick after it.
    expect(s.session!.segment!.since).toBe(s.autoStarted!.at);
    s.undoAutoStart();
    expect(s.activeSlotId).toBeNull();
    expect(s.session!.segment!.kind).toBe("changeover");
    // Held: it doesn't start again by itself.
    vi.advanceTimersByTime(5 * 60_000);
    expect(s.activeSlotId).toBeNull();
    // Logging b lets it work again (nothing left to start here).
    s.logExercise("b", { duration: 10 });
    expect(s.session!.autoStartHeld).toBeUndefined();
  });

  it("right away: logging one starts the next at once; off: nothing starts", async () => {
    const settings: SessionSettings = { ...DEFAULT_SESSION_SETTINGS, autoStart: 2 };
    const s = new SessionStore(() => settings);
    s.start(workout("w", [slot("a"), slot("b"), slot("c")]));
    s.startExercise("a");
    s.logExercise("a", { duration: 20 });
    expect(s.activeSlotId).toBe("b");
    // Read fresh on every use: switching it off in Settings holds from the next exercise.
    settings.autoStart = 0;
    s.logExercise("b", { duration: 20 });
    vi.advanceTimersByTime(30 * 60_000);
    expect(s.activeSlotId).toBeNull();
  });

  it("Undo after something was entered on it only pauses it (nothing entered is lost)", async () => {
    const s = new SessionStore(() => ({ ...DEFAULT_SESSION_SETTINGS, autoStart: 2 }));
    s.start(workout("w", [slot("a"), slot("b"), slot("c")]));
    s.startExercise("a");
    s.logExercise("a", { duration: 20 });
    vi.advanceTimersByTime(60_000);
    s.updateExercise("b", { typeId: "type-b", values: { duration: 20, notes: "kept" } }, "prescribed");
    s.undoAutoStart();
    expect(s.activeSlotId).toBeNull();
    expect(s.session!.autoStartHeld).toBe(true);
    expect(JSON.stringify(s.session!.workout.exercises[1])).toContain("kept");
  });
});
