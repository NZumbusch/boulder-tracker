import type { GoalEvent, Workout } from "../types";
import { sessionIsoDay } from "../activity/overlap";
import { coversDate } from "../goals/goals";
import { mealDayType } from "./standingGoals";
import type { MealDayType } from "../types";

/** A day `n` days from `iso` (YYYY-MM-DD), by the calendar. */
export function shiftIso(iso: string, n: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/** What kind of day `iso` is for eating, from that week's sessions (planned or done) and the trips. */
export function mealDayTypeOn(iso: string, weekWorkouts: readonly Workout[], goals: readonly GoalEvent[]): MealDayType {
  const onTrip = goals.some((g) => g.kind === "trip" && coversDate(g, iso));
  const hasSession = weekWorkouts.some((w) => sessionIsoDay(w) === iso);
  return mealDayType({ onTrip, hasSession });
}
