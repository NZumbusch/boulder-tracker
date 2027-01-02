import type { ExerciseSlot, ExerciseValues, Workout } from "../types";
import { slotValues } from "../exerciseSlot";
import { repsPerSet } from "../exercise/reps";
import { restSeconds } from "../exercise/rest";
import { groupMinutes, workoutItems, type GroupMode } from "../exercise/groups";

/**
 * How long each exercise type takes you, learned from your live sessions (`learnedDurationsFrom`), by type id. An input
 * of every estimate: the app's is `trainingState.learnedDurations`; `NO_LEARNED` when there is nothing to go on.
 */
export type LearnedDurations = ReadonlyMap<string, number>;

/** Nothing learned. */
export const NO_LEARNED: LearnedDurations = new Map();

/** Re-exported: reps live in `lib/exercise/reps.ts`, the duration maths just uses them. */
export { repsPerSet };

/**
 * The one place that answers "how long is/was this session?".
 *
 * Before this module the question had three different answers living in
 * three places: `ics.ts`'s `calculateWorkoutDuration` (sum of per-exercise
 * `duration`, 30 min per exercise with none, 60 for an empty session),
 * `History.svelte`'s own inline `reduce` (same sum but 0 for a missing
 * duration), and `Analytics.svelte`'s category weighting (same sum, 30 for
 * a missing one). None of them looked at `Workout.plannedDuration`, which
 * is the field that actually records the scheduled wall-clock length, and
 * none of them could estimate an exercise that tracks sets/reps/rest
 * instead of a flat duration - a 5x5 hangboard session with real timeOn/
 * timeOff/timeBetweenSets values was still guessed at "30 minutes".
 *
 * Three distinct questions, deliberately three functions:
 * - `estimateExerciseDuration` - how long one exercise should take.
 * - `estimateSessionDuration` - how long the session is *expected* to take,
 *   used before/during it (the bubble's "50/100 min", the ICS event length,
 *   the fatigue reminder's fire time).
 * - `sessionDuration` - how long it *actually* took, used after it, for
 *   load factor and History. Falls back to the estimate so a session
 *   logged by hand (never run live) still reports something sensible.
 */

/**
 * What one exercise is assumed to take when it carries no duration and no
 * set/rep/rest structure to derive one from. Matches `ics.ts`'s historical
 * per-exercise default, so calendar exports and fatigue reminders don't
 * shift for existing data that has nothing better to offer.
 */
export const DEFAULT_EXERCISE_MINUTES = 30;

/**
 * What a session with no exercises at all is assumed to take - also
 * `ics.ts`'s historical default (a placeholder calendar entry still needs
 * a length), and asserted by `fatigueReminder.test.ts`.
 */
export const DEFAULT_SESSION_MINUTES = 60;

/**
 * Derives an exercise's length in minutes.
 *
 * An explicit `duration` always wins - it is the user's own answer and
 * nothing here should second-guess it. Failing that, the work is
 * reconstructed from the set/rep structure, all in seconds:
 *
 *     per set  = reps * timeOn + (reps - 1) * restBetweenReps
 *     total    = sum(per set) + (sets - 1) * restBetweenSets
 *
 * The trailing rest is dropped at both levels on purpose: the session isn't
 * still running during the rest that follows its last set, and counting it
 * would inflate every hangboard/campus estimate by a full inter-set rest.
 *
 * Returns `undefined` rather than a default when there is nothing to go on,
 * so callers can tell "no information" from "30 minutes" - the session-level
 * estimate needs that distinction to decide what to fall back to.
 */
export function estimateExerciseDuration(values: ExerciseValues): number | undefined {
  const explicit = positive(values.duration);
  if (explicit !== undefined) return explicit;

  const timeOn = nonNegative(values.timeOn) ?? 0;
  const { betweenReps, betweenSets } = restSeconds(values);
  const perSet = repsPerSet(values);

  const workSeconds = perSet.reduce(
    (total, reps) => total + reps * timeOn + Math.max(0, reps - 1) * betweenReps,
    0,
  );
  const totalSeconds = workSeconds + Math.max(0, perSet.length - 1) * betweenSets;
  if (totalSeconds <= 0) return undefined;

  // Round up: a 30-second exercise is a minute of session time, not zero.
  return Math.max(1, Math.ceil(totalSeconds / 60));
}

/** Seconds one counted rep is taken to last, for an exercise that only counts reps. */
export const REP_SECONDS = 4;
/** The rest between sets of counted reps when the exercise names none. */
export const COUNTED_SET_REST_SECONDS = 60;
/** Getting set up for an exercise and moving on: a drill of ten reps is still a couple of minutes of a session. */
export const SETUP_SECONDS = 60;

/**
 * How long counted reps take - an exercise with reps but no time per rep (pull-ups, a prehab drill): each rep
 * `REP_SECONDS`, the rests between sets (its own, else `COUNTED_SET_REST_SECONDS`), and `SETUP_SECONDS`. Undefined
 * without reps. For time only: load keeps reading `estimateExerciseDuration` (see `lib/analytics/load.ts`).
 */
export function countedRepsMinutes(values: ExerciseValues): number | undefined {
  // Reps it actually names: `repsPerSet` reads a missing count as one rep a set.
  if (values.reps === undefined || values.reps === null || (Array.isArray(values.reps) && values.reps.length === 0)) return undefined;
  const perSet = repsPerSet(values);
  const reps = perSet.reduce((a, b) => a + b, 0);
  if (!(reps > 0)) return undefined;
  const ownRest = nonNegative(values.timeBetweenSets) ?? nonNegative(values.timeOff);
  const rest = ownRest !== undefined && ownRest > 0 ? ownRest : COUNTED_SET_REST_SECONDS;
  const seconds = reps * REP_SECONDS + Math.max(0, perSet.length - 1) * rest + SETUP_SECONDS;
  return Math.max(1, Math.ceil(seconds / 60));
}

/**
 * How long an exercise in a session takes, in minutes: the duration it names; for one that was done, the time its
 * clock measured in the live session (`minutesSpent`); else its timed structure (`estimateExerciseDuration`), how
 * long it has taken you before (`learnedDurations`), its counted reps (`countedRepsMinutes`). Undefined when there
 * is nothing to go on. Reads plan or log per `slotValues` unless `values` are given (the plan's own values never
 * read the measured time).
 */
export function estimateSlotDuration(slot: ExerciseSlot, learned: LearnedDurations, values: ExerciseValues = slotValues(slot)): number | undefined {
  const named = positive(values.duration);
  if (named !== undefined) return named;
  const measured = values === slot.logged && !slot.skipped ? positive(slot.minutesSpent) : undefined;
  if (measured !== undefined) return measured;
  return estimateExerciseDuration(values) ?? learned.get(slot.typeId) ?? countedRepsMinutes(values);
}

/**
 * How long the session is expected to take, in minutes.
 *
 * `plannedDuration` wins when set - it is the scheduled wall-clock length,
 * and it can legitimately exceed the sum of the exercises (warm-up,
 * travel, faffing). Otherwise the exercises are summed, each falling back
 * to `DEFAULT_EXERCISE_MINUTES` only when it offers nothing at all.
 */
export function estimateSessionDuration(workout: Pick<Workout, "plannedDuration" | "exercises" | "groups" | "warmup" | "changeover" | "plannedBreaks">, learned: LearnedDurations): number {
  const planned = positive(workout.plannedDuration);
  if (planned !== undefined) return planned;

  const exercises = workout.exercises ?? [];
  if (exercises.length === 0) return DEFAULT_SESSION_MINUTES;

  // What the session itself plans beside its exercises: a warm-up, its own changeover between items, planned breaks.
  // (The default changeover is a live-session setting, not part of the plan, so a session without these estimates as before.)
  const gaps = Math.max(0, workoutItems(workout).length - 1);
  const extra = (positive(workout.warmup?.minutes) ?? 0)
    + (typeof workout.changeover === "number" && workout.changeover > 0 ? workout.changeover * gaps : 0)
    + (workout.plannedBreaks ?? []).reduce((t, b) => t + (positive(b.minutes) ?? 0), 0);
  return sumExercises(workout, "estimate", (slot) => estimateSlotDuration(slot, learned) ?? DEFAULT_EXERCISE_MINUTES) + extra;
}

/**
 * How long the session actually took, in minutes - what load factor and
 * History should report.
 *
 * `actualDuration` is the live session's recorded running time and is
 * authoritative when present. Without it (a session logged by hand, or any
 * session from before live sessions existed) the logged exercises are
 * summed; a session with no logged durations at all falls back to the
 * estimate, which is the best available answer rather than zero.
 */
export function sessionDuration(workout: Workout, learned: LearnedDurations): number {
  const actual = positive(workout.actualDuration);
  if (actual !== undefined) return actual;

  const logged = sumExercises(workout, "actual", (slot) => (slot.skipped ? 0 : estimateSlotDuration(slot, learned) ?? 0));

  return logged > 0 ? logged : estimateSessionDuration(workout, learned);
}

/**
 * Adds up a workout's exercises: ungrouped ones through `perSlot`, each
 * circuit/superset once as a whole (see `lib/exercise/groups.ts`) - its
 * rests counted once, not once per member - rounded up to a whole minute.
 */
function sumExercises(
  workout: Pick<Workout, "exercises" | "groups">,
  mode: GroupMode,
  perSlot: (slot: ExerciseSlot) => number,
): number {
  const groups = groupMinutes(workout, mode);
  let total = 0;
  for (const item of workoutItems(workout)) {
    if (item.kind === "slot") total += perSlot(item.slot);
    else total += Math.ceil(groups.get(item.group.id) ?? 0);
  }
  return total;
}

/** A finite number strictly greater than zero, or `undefined` - guards against `null`, `NaN`, `""` and negatives alike. */
function positive(value: number | undefined): number | undefined {
  const n = Number(value);
  return value !== undefined && value !== null && Number.isFinite(n) && n > 0 ? n : undefined;
}

/** Same, but zero is a meaningful answer (a rest of 0 seconds is "no rest", not "unknown"). */
function nonNegative(value: number | undefined): number | undefined {
  const n = Number(value);
  return value !== undefined && value !== null && Number.isFinite(n) && n >= 0 ? n : undefined;
}
