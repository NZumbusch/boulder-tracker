import type { ExerciseGroup, ExerciseSlot, ExerciseValues, Workout } from "../types";
import { groupMemberMinutes } from "../exercise/groups";
import { estimateExerciseDuration, countedRepsMinutes } from "../planning/sessionDuration";

/**
 * The load formulas: a completed session's load from its training minutes
 * and its session RPE (`sessionLoad`), and planned / actual load from an
 * exercise's minutes and intensity - both rating x minutes, one scale. Everything that charts, sums or compares load goes through
 * these.
 */

/**
 * The Borg CR-10 scale as Foster et al. (2001) adapted it for session RPE:
 * "How hard was this session, overall?", one number 0-10 for the whole
 * session. Values without their own word sit between the words around them.
 */
export const CR10_ANCHORS: Record<number, string> = {
  0: "Rest",
  1: "Very, very easy",
  2: "Easy",
  3: "Moderate",
  4: "Somewhat hard",
  5: "Hard",
  7: "Very hard",
  // 8 reads "Very hard +"; 9 gets its own word so no two buttons read the same (§2.3 of docs/ux-overhaul-plan.md).
  9: "Very, very hard",
  10: "Maximal",
};

/** The word for a CR-10 value: its own, or "Hard +" style for the unnamed ones (6 -> "Hard +"). */
export function cr10Label(value: number): string {
  const v = Math.max(0, Math.min(10, Math.round(value)));
  if (CR10_ANCHORS[v]) return CR10_ANCHORS[v];
  let below = v;
  while (below > 0 && !CR10_ANCHORS[below]) below--;
  return `${CR10_ANCHORS[below]} +`;
}

/**
 * A completed session's load by the session-RPE method (Foster et al. 2001):
 * the whole session's CR-10 rating times its training minutes (breaks never
 * count - `Workout.actualDuration` is training time). Linear on purpose:
 * CR-10 already grows faster towards its top, and this is the form the
 * validity research tested (Haddad et al. 2017, review of 36 studies).
 */
export function sessionLoad(minutes: number | undefined, sessionRpe: number): number {
  const m = Number(minutes);
  const rpe = Number(sessionRpe);
  if (!Number.isFinite(m) || m <= 0 || !Number.isFinite(rpe)) return 0;
  return Math.round(m * Math.max(0, Math.min(10, rpe)));
}

/**
 * **Legacy.** How sessions rated before session RPE got their load: minutes
 * times a weighted mix of the per-area ratings, to the power 1.2. Kept only so
 * those sessions keep their numbers when re-timed (Nathan's choice, 2027-01-02:
 * past loads stay as they were) - never used for a new rating. It counted a
 * session's length twice (the area ratings already say how much the session
 * added) and its weights had no source; see `docs/load-model-plan.md`.
 */
export function calculateLoadFactor(
  duration: number | undefined, // in minutes
  fingers: number,
  core: number,
  systemic: number,
): number {
  const weightedFatigue = fingers * 0.45 + systemic * 0.45 + core * 0.1;
  const intensityScale = Math.pow(weightedFatigue || 5, 1.2);
  const d = duration !== undefined ? Number(duration) : 60;
  return Math.round(d * intensityScale);
}

/**
 * A finished session's load after its length is changed in the editor: recalculated the way it was rated - session
 * RPE times minutes, or the legacy formula for a session rated before that. An unrated session (load 0) stays unrated.
 */
export function retimedLoad(workout: Pick<Workout, "loadFactor" | "fingers" | "core" | "systemic" | "sessionRpe">, minutes: number): number {
  if (typeof workout.sessionRpe === "number") return sessionLoad(minutes, workout.sessionRpe);
  if (!(workout.loadFactor > 0) || workout.fingers === undefined) return workout.loadFactor || 0;
  return calculateLoadFactor(minutes, workout.fingers, workout.core ?? 5, workout.systemic ?? 5);
}

/**
 * Calculates the planned load for an exercise: its minutes times its planned intensity (1-10, read as a CR-10 target).
 *
 * Takes the exercise itself (not two positional numbers) because every real
 * call site already called it that way (`calculatePlannedLoad(exercise)`) -
 * the previous two-arg signature didn't match, so `duration` silently
 * received the whole exercise object and `Number(duration)` produced NaN.
 */
export function calculatePlannedLoad(exercise: {
  duration?: number;
  plannedLoad?: number;
}): number {
  // Ensure we have numbers. "0" || 5 in JS is "0", which is a common bug source.
  const d = exercise.duration !== undefined ? Number(exercise.duration) : 60;
  const i = exercise.plannedLoad !== undefined ? Number(exercise.plannedLoad) : 5;
  // Intensity (a CR-10 target) times minutes, linear - the same scale as a done session's
  // `sessionLoad`, so plan and done compare like with like.
  return Math.round(d * i);
}

/**
 * A slot's contribution to its workout's *planned* load.
 *
 * A slot with no `prescribed` block contributes **nothing**: it was never
 * planned. This is the distinction `calculatePlannedLoad(e.prescribed ?? {})`
 * silently destroyed at every aggregation site - `{}` falls through to that
 * function's own 60-minute/intensity-5 defaults, so an unplanned slot
 * contributed ~414 phantom planned load, and a spontaneous session (every
 * slot unplanned) reported a large plan it never had. Exercises added
 * mid-session are the common case for this now: unless the "added exercises
 * inherit what was done" preference is on, they carry no `prescribed` at all
 * and must land as extra load on top of the plan, not as plan.
 */
export function slotPlannedLoad(slot: ExerciseSlot, minutes?: number): number {
  return slot.prescribed ? calculatePlannedLoad(withMinutes(slot.prescribed, minutes)) : 0;
}

/**
 * A slot's contribution to its workout's *actual* load - what was logged,
 * falling back to the plan for a slot that was reached but never explicitly
 * logged. A skipped slot contributes nothing, and neither does one that is
 * neither planned nor logged.
 */
export function slotActualLoad(slot: ExerciseSlot, minutes?: number): number {
  if (slot.skipped) return 0;
  const values = slot.logged ?? slot.prescribed;
  if (!values) return 0;
  const load = calculatePlannedLoad(withMinutes(values, minutes));
  return Math.round(load * weightFactor(slot));
}

/** How far a heavy or light day moves an exercise's load: at most this much either way. */
export const WEIGHT_FACTOR_LIMITS = { min: 0.7, max: 1.4 } as const;

/**
 * Added weight done against added weight planned: lifting 12.5 kg where
 * 10 kg was planned makes the exercise count 25 % more, 8 kg 20 % less -
 * within `WEIGHT_FACTOR_LIMITS`. Needs both a planned and a logged weight above
 * zero (the mean of the sets when they differ); anything else is 1, so exercises
 * without weights, and everything logged before this, are exactly as they were.
 */
export function weightFactor(slot: ExerciseSlot): number {
  const planned = slot.prescribed?.weight;
  const done = slot.logged?.weight;
  if (typeof planned !== "number" || typeof done !== "number" || !(planned > 0) || !(done > 0)) return 1;
  return Math.min(WEIGHT_FACTOR_LIMITS.max, Math.max(WEIGHT_FACTOR_LIMITS.min, done / planned));
}

/**
 * Sums `slotPlannedLoad` across a workout's slots - the one definition of a
 * workout's planned load. A circuit/superset member is timed by its share
 * of the group (`groupMemberMinutes`), not by a duration of its own: it
 * rarely has one, and the 60-minute default would count a five-exercise
 * core circuit as five hours.
 */
export function workoutPlannedLoad(exercises: ExerciseSlot[], groups?: ExerciseGroup[]): number {
  const minutes = groupMemberMinutes({ exercises: exercises ?? [], groups }, "planned");
  return (exercises ?? []).reduce((sum, slot) => sum + slotPlannedLoad(slot, minutes.get(slot.id)), 0);
}

/** Sums `slotActualLoad` across a workout's slots, grouped members timed as in `workoutPlannedLoad`. */
export function workoutActualLoad(exercises: ExerciseSlot[], groups?: ExerciseGroup[]): number {
  const minutes = groupMemberMinutes({ exercises: exercises ?? [], groups }, "actual");
  return (exercises ?? []).reduce((sum, slot) => sum + slotActualLoad(slot, minutes.get(slot.id)), 0);
}

/** Each slot's actual load by id, grouped members timed by their share of the group - for per-exercise breakdowns. */
export function slotActualLoads(exercises: ExerciseSlot[], groups?: ExerciseGroup[]): Map<string, number> {
  const minutes = groupMemberMinutes({ exercises: exercises ?? [], groups }, "actual");
  return new Map((exercises ?? []).map((slot) => [slot.id, slotActualLoad(slot, minutes.get(slot.id))]));
}

/**
 * The values load is read from: a group's share when the slot is in a
 * circuit, otherwise the exercise's own duration - estimated from its
 * sets/reps/rest when it has none, so 4x6 pull-ups
 * count as the minutes they take rather than `calculatePlannedLoad`'s
 * 60-minute default. Counted reps with no time per rep (a prehab drill of
 * 12 reps) count as the minutes they take too (`countedRepsMinutes`) -
 * they were 60 minutes each, which made a session of drills read as a
 * heavy one. Only an exercise with nothing to go on still gets that default.
 */
function withMinutes<T extends ExerciseValues>(values: T, minutes: number | undefined): T {
  if (minutes !== undefined) return { ...values, duration: minutes };
  if (values.duration !== undefined && values.duration !== null) return values;
  const estimate = estimateExerciseDuration(values) ?? countedRepsMinutes(values);
  return estimate === undefined ? values : { ...values, duration: estimate };
}
