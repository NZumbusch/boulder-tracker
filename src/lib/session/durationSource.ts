import type { Workout } from "../types";
import { formatMinutes } from "../format";

/**
 * Where the rating sheet's first training time comes from (2.9 of docs/ux-overhaul-plan.md): a live session's clock
 * (it recorded stretches of time), a time the session already has (saved before, or from a live session older than
 * the recorded stretches), or an estimate from its exercises. "On the clock" is said only when a clock ran.
 */
export type DurationSource = "clock" | "saved" | "estimate";

export function durationSource(w: Pick<Workout, "segments" | "actualDuration">): DurationSource {
  if ((w.segments?.length ?? 0) > 0) return "clock";
  return typeof w.actualDuration === "number" && w.actualDuration > 0 ? "saved" : "estimate";
}

/** The note beside the training time: what the first number was ("1h 5m on the clock"). */
export function durationNote(source: DurationSource, minutes: number): string {
  const m = formatMinutes(minutes);
  return source === "clock" ? `${m} on the clock` : source === "saved" ? `${m} saved` : `${m} estimated`;
}

/** The button that puts the first number back after it was changed ("clock said 1h 5m - reset"). */
export function durationReset(source: DurationSource, minutes: number): string {
  const m = formatMinutes(minutes);
  return source === "clock" ? `clock said ${m} — reset` : source === "saved" ? `was ${m} — reset` : `estimate was ${m} — reset`;
}
