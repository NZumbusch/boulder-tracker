import type { Workout } from "../types";
import { sessionOutcome } from "../analytics/adherence";
import { isSkippedWorkout, workoutDay } from "./weekStatus";
import { formatClockText } from "../timeFormat";

/**
 * A session done in place of another one: a catch-up on Sunday for Friday's session, two days folded into one.
 * The one it replaced was left planned and counted as missed. After a session is saved, the missed sessions of its
 * week are offered ("Did this also cover ...?"); one picked is marked as skipped, with a note saying where it was
 * done - skipped sessions don't count against you, and the plan keeps what it was.
 */

/** The sessions `done` could have covered: its week's planned sessions whose day is over and were neither done nor skipped. */
export function coverCandidates(weekWorkouts: readonly Workout[], done: Workout, today: number, doneByImport: ReadonlySet<string>): Workout[] {
  return weekWorkouts.filter(
    (w) => w.id !== done.id && w.weekId === done.weekId && w.status === "planned" && !isSkippedWorkout(w) && w.exercises.length > 0 && sessionOutcome(w, { today, doneByImport }) === "missed",
  );
}

/** `missed` marked as done within `by`: every exercise skipped, and a note saying where. */
export function markCovered(missed: Workout, by: Workout): Workout {
  const where = `Done in "${by.notes?.trim() || "another session"}"${workoutDay(by) ? ` on ${workoutDay(by)}` : ""}.`;
  return {
    ...missed,
    exercises: missed.exercises.map((slot) => ({ ...slot, skipped: true as const })),
    logNotes: missed.logNotes?.trim() ? `${missed.logNotes.trim()}\n${where}` : where,
  };
}

/** Whether a skipped session was marked as done within another one (`markCovered`). */
export function isCovered(w: Workout): boolean {
  return w.status === "planned" && isSkippedWorkout(w) && /^Done in ".*"( on \w+)?\.$/m.test(w.logNotes ?? "");
}

/** "Friday 13:00", "Friday" or "" - for telling the offered sessions apart. */
export function coverLabel(w: Workout, clock12 = false): string {
  return [w.dayOfWeek, w.startTime ? formatClockText(w.startTime, clock12) : ""].filter(Boolean).join(" ");
}
