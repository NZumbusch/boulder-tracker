import { duePlannedBreak } from "./breaks";
import type { SegmentKind, SessionSegment, Workout } from "../types";
import { workoutItems } from "../exercise/groups";
import { phaseOf, slotStatus, currentSlot, MIN_SEGMENT_MS, type ActiveSession } from "./activeSession";

/**
 * Where a live session's time goes (2026-12-16, Nathan): nothing is timed until
 * an exercise is *started* - the session opens in its warm-up, and between
 * exercises the time is changeover. An exercise starts with its Start button,
 * or by itself when its timer or circuit is started or it is logged; Pause on
 * the exercise stops it while the session runs on (changeover); the footer's
 * Pause is the session break. Every stretch is recorded (`Workout.segments`).
 * Pure; the store applies these and `syncSlotClock` keeps the clocks and the
 * segments in step.
 */

/** Default minutes between exercises when a session doesn't say (Settings → Live sessions). */
export const DEFAULT_CHANGEOVER_MIN = 2;

/** Starts working on an exercise: it is timed from now, the warm-up is over. A no-op during a break or for one already done. */
export function startExercise(session: ActiveSession, slotId: string): ActiveSession {
  if (session.runningSince === null) return session;
  const index = session.workout.exercises.findIndex((s) => s.id === slotId);
  if (index === -1 || slotStatus(session.workout.exercises[index]) !== "pending") return session;
  const { autoStartHeld: _held, ...rest } = session;
  return { ...rest, activeSlotId: slotId, warmupDone: true, currentIndex: index };
}

/** Stops the exercise without ending it: the session runs on, the time is changeover until it is started again - nothing starts by itself meanwhile. */
export function pauseExercise(session: ActiveSession): ActiveSession {
  return session.activeSlotId ? { ...session, activeSlotId: null, autoStartHeld: true } : session;
}

/** An exercise was logged or skipped at `now`: the changeover to the next counts from here, and exercises may start by themselves again. */
export function releaseAutoStart(session: ActiveSession, now: number): ActiveSession {
  const { autoStartHeld: _held, ...rest } = session;
  return { ...rest, settledAt: now };
}

/** Settings → Live sessions → Start the next exercise: 0 never (Start by hand), 1 after the changeover, 2 right away. */
export type AutoStartMode = 0 | 1 | 2;
/** The live values of those settings (`App.svelte` keeps them in step with Settings). */
export const autoStartSettings: { mode: AutoStartMode; warmup: boolean } = { mode: 1, warmup: false };

/**
 * When the exercise in focus starts by itself (2026-12-28, Nathan: "I often forget to start the next exercise"), or
 * null. Between exercises: once the changeover is over (its planned minutes since the last exercise was logged or skipped, or the session resumed, or at once with "right
 * away"). In the warm-up, only with "end the warm-up by itself" and planned warm-up minutes: once those are used up
 * (time before a break counts). Never during a break, while an exercise runs, after a hand pause (`autoStartHeld`),
 * or with nothing left to do. `at` is when it should have started - it may be in the past (the app was in the
 * background); the store starts it from then, so the time goes where it belongs.
 */
export function autoStartDue(
  session: ActiveSession,
  opts: { mode: AutoStartMode; changeoverMin: number; warmup: boolean },
): { slotId: string; at: number } | null {
  if (session.runningSince === null || session.openBreak || session.activeSlotId || session.autoStartHeld) return null;
  // A planned break is due here (dinner after this exercise): the next one waits - start the break, or skip it.
  if (duePlannedBreak(session)) return null;
  const open = session.segment;
  const slot = currentSlot(session);
  if (!open || !slot || slotStatus(slot) !== "pending") return null;
  const from = Math.max(open.since, session.runningSince, session.settledAt ?? 0);
  if (open.kind === "changeover") {
    if (opts.mode === 0) return null;
    return { slotId: slot.id, at: from + (opts.mode === 2 ? 0 : Math.max(0, opts.changeoverMin) * 60_000) };
  }
  if (open.kind === "warmup") {
    const planned = session.workout.warmup?.minutes ?? 0;
    if (!opts.warmup || planned <= 0) return null;
    const before = (session.workout.segments ?? []).filter((s) => s.kind === "warmup").reduce((t, s) => t + s.minutes, 0);
    return { slotId: slot.id, at: from + Math.max(0, planned - before) * 60_000 };
  }
  return null;
}

/** Ends the warm-up (or skips it) without starting an exercise: changeover until one is started. */
export function endWarmup(session: ActiveSession): ActiveSession {
  return session.warmupDone ? session : { ...session, warmupDone: true };
}

/** Whether an exercise has been worked on (started at some point). */
export function wasStarted(session: ActiveSession, slotId: string): boolean {
  return (session.slotMs?.[slotId] ?? 0) > 0 || session.activeSlotId === slotId || session.slotClock?.slotId === slotId;
}

/**
 * An exercise logged without ever being started (Done straight away - the Start tap forgotten): the time since the
 * last thing ended was spent on it, less a changeover. That much of the changeover (or warm-up past its planned
 * length) under way is credited to it, so forgetting the tap costs nothing. Call just before logging it.
 */
export function creditUnstarted(session: ActiveSession, slotId: string, now: number, reserveMin: number): ActiveSession {
  const open = session.segment;
  if (session.runningSince === null || !open || (open.kind !== "changeover" && open.kind !== "warmup")) return session;
  if (wasStarted(session, slotId)) return session;
  const slot = session.workout.exercises.find((s) => s.id === slotId);
  if (!slot || slotStatus(slot) !== "pending") return session;
  const reserve = Math.max(0, reserveMin) * 60_000;
  const credit = now - open.since - reserve;
  if (credit < MIN_SEGMENT_MS) return session;
  const splitAt = now - credit;
  const first = slot.groupId ? session.workout.exercises.find((s) => s.groupId === slot.groupId) ?? slot : slot;
  const segments: SessionSegment[] = [...(session.workout.segments ?? [])];
  if (splitAt - open.since >= MIN_SEGMENT_MS) segments.push({ kind: open.kind, start: new Date(open.since).toISOString(), minutes: Math.round(((splitAt - open.since) / 60_000) * 10) / 10 });
  segments.push({ kind: "exercise", start: new Date(splitAt).toISOString(), minutes: Math.round((credit / 60_000) * 10) / 10, slotId: first.id });
  return {
    ...session,
    warmupDone: true,
    slotMs: { ...(session.slotMs ?? {}), [first.id]: (session.slotMs?.[first.id] ?? 0) + credit },
    workout: { ...session.workout, segments },
    // The stretch under way restarts now, as what it is after the logging.
    segment: { ...open, since: now },
  };
}

/** Minutes per kind of stretch, from the recorded segments (and the one under way, up to `now`). */
export function segmentTotals(workout: Pick<Workout, "segments">, open?: ActiveSession["segment"], now?: number): Record<SegmentKind, number> {
  const out: Record<SegmentKind, number> = { warmup: 0, exercise: 0, changeover: 0, break: 0 };
  for (const s of workout.segments ?? []) out[s.kind] += s.minutes;
  if (open && now !== undefined) out[open.kind] += Math.max(0, now - open.since) / 60_000;
  return out;
}

/** The session's planned changeover per gap between exercises: its own, else the default. */
export function changeoverMinutes(workout: Pick<Workout, "changeover">, fallback = DEFAULT_CHANGEOVER_MIN): number {
  const own = Number(workout.changeover);
  return Number.isFinite(own) && own >= 0 ? own : fallback;
}

/** Planned changeover in total: one per gap between the session's items (a circuit is one item). */
export function plannedChangeoverTotal(workout: Pick<Workout, "exercises" | "groups" | "changeover">, fallback = DEFAULT_CHANGEOVER_MIN): number {
  return Math.max(0, workoutItems(workout).length - 1) * changeoverMinutes(workout, fallback);
}

/** What the time under way counts as, in words for the header: "Warm-up", "Changeover", "Break", or the exercise. */
export function phaseLabel(session: ActiveSession, exerciseName: (slotId: string) => string): string {
  const p = phaseOf(session);
  if (p.kind === "exercise") return exerciseName(p.slotId!);
  return p.kind === "warmup" ? "Warm-up" : p.kind === "changeover" ? "Changeover" : "Break";
}

/**
 * The one line that says where a running session is, for the notification and the minimised strip: the exercise under
 * way, "Warm-up · next: X" before it, "Next: X" between exercises, "Break" during one.
 */
export function nowLine(phase: SegmentKind, current: string | undefined, opts: { between: boolean; complete: boolean }): string | undefined {
  if (phase === "break") return "Break";
  if (!current) return undefined;
  if (phase === "warmup") return `Warm-up · next: ${current}`;
  if (phase === "changeover" && opts.between && !opts.complete) return `Next: ${current}`;
  return current;
}

export const SEGMENT_LABEL: Record<SegmentKind, string> = { warmup: "Warm-up", exercise: "Exercises", changeover: "Changeovers", break: "Breaks" };
