import type { ExerciseValues, Workout } from "../types";
import { slotMinutes } from "./slotMinutes";
import { isBoulderKind, type BoulderKind } from "../exercise/boulderKind";
import { type LearnedDurations } from "../planning/sessionDuration";

export interface BoulderKindMinutes {
  /** Minutes per kind, done sessions only. */
  minutes: Record<BoulderKind, number>;
  /** Minutes of blocks that track a kind (they have a climbing style) but carry none. */
  unset: number;
}

/**
 * Done minutes per bouldering kind across `workouts`: each exercise's share of its session's real length
 * (`slotMinutes`), skipped ones left out. Only exercises with a climbing style count toward `unset`, so a hangboard
 * block is not "a bouldering block without a kind".
 */
export function boulderKindMinutes(workouts: readonly Workout[], learned: LearnedDurations): BoulderKindMinutes {
  const minutes: Record<BoulderKind, number> = { limit: 0, flash: 0, volume: 0, social: 0 };
  let unset = 0;
  for (const w of workouts) {
    if (w.status !== "completed") continue;
    const share = slotMinutes(w, learned);
    for (const slot of w.exercises ?? []) {
      if (slot.skipped) continue;
      const v: ExerciseValues | undefined = slot.logged ?? slot.prescribed;
      const m = share.get(slot.id) ?? 0;
      if (m <= 0 || !v) continue;
      if (isBoulderKind(v.boulderKind)) minutes[v.boulderKind] += m;
      else if (Array.isArray(v.climbingStyle) && v.climbingStyle.length > 0) unset += m;
    }
  }
  return { minutes, unset };
}
