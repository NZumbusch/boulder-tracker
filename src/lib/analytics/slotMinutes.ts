import type { ExerciseSlot, Workout } from "../types";
import { DEFAULT_EXERCISE_MINUTES, estimateSessionDuration, estimateSlotDuration, sessionDuration, type LearnedDurations } from "../planning/sessionDuration";

/**
 * Each exercise's share of its session's length, in minutes - for anything that splits a session's time by exercise
 * or category (the Training mix, the AI's weekly history).
 *
 * The exercises' own estimates only set the proportions; together they add up to the session's real length (a done
 * session: how long it took, `sessionDuration`; a planned one: its planned length, `estimateSessionDuration`).
 * Summing raw estimates instead counted every exercise without a time as `DEFAULT_EXERCISE_MINUTES`, so a 3-hour
 * session with ten short prehab drills read as six hours, most of it prehab.
 *
 * A done session leaves out the exercises that were skipped (they took no time). An empty result means nothing
 * to share out.
 */
export function slotMinutes(workout: Workout, learned: LearnedDurations): Map<string, number> {
  const done = workout.status === "completed";
  const slots: ExerciseSlot[] = (workout.exercises ?? []).filter((s) => !(done && s.skipped));
  const weights = slots.map((s) => estimateSlotDuration(s, learned) ?? DEFAULT_EXERCISE_MINUTES);
  const sum = weights.reduce((a, b) => a + b, 0);
  const out = new Map<string, number>();
  if (sum <= 0) return out;
  const total = done ? sessionDuration(workout, learned) : estimateSessionDuration(workout, learned);
  const scale = total > 0 ? total / sum : 0;
  slots.forEach((s, i) => out.set(s.id, weights[i] * scale));
  return out;
}
