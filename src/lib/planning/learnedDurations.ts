import type { Workout } from "../types";

/**
 * How long each exercise really takes you, learned from your live sessions: the median of the minutes the session's
 * per-exercise clock put on it (`ExerciseSlot.minutesSpent`, written when a live session is saved), by exercise type,
 * from the latest `SAMPLE` times, once there are at least `MIN_SAMPLES`.
 *
 * `estimateSlotDuration` reads it for an exercise with no time of its own and no timed structure - a set of counted
 * reps, a drill - before guessing from the reps. It is an input wherever a time is estimated: the app's is
 * `trainingState.learnedDurations`, derived from the workouts, so estimates follow new sessions.
 */
const SAMPLE = 8;
const MIN_SAMPLES = 2;

/** Times per type, newest session first, so the latest `SAMPLE` count. */
export function learnedDurationsFrom(workouts: readonly Workout[]): Map<string, number> {
  const byType = new Map<string, number[]>();
  const done = workouts.filter((w) => w.status === "completed").sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  for (const w of done) {
    for (const slot of w.exercises ?? []) {
      const m = slot.minutesSpent;
      if (typeof m !== "number" || !(m > 0) || slot.skipped || slot.groupId) continue;
      const list = byType.get(slot.typeId) ?? [];
      if (list.length < SAMPLE) list.push(m);
      byType.set(slot.typeId, list);
    }
  }
  const out = new Map<string, number>();
  for (const [typeId, list] of byType) {
    if (list.length < MIN_SAMPLES) continue;
    const sorted = [...list].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    out.set(typeId, Math.max(1, Math.round(median)));
  }
  return out;
}
