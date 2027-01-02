import type { AnalyticsCategory, ExerciseSlot, ExerciseTypeDef, Workout } from "../types";
import { DEFAULT_EXERCISE_MINUTES, estimateSlotDuration, type LearnedDurations } from "./sessionDuration";
import { groupMemberMinutes } from "../exercise/groups";
import { slotTypeName } from "../exerciseSlot";

/*
 * What a session is made of, for the calendar: each exercise as a segment of
 * the session as long as it takes, in the colour of its analytics category,
 * and the session's own colour - the category that takes most of it.
 */

export interface ExerciseSegment {
  slotId: string;
  name: string;
  minutes: number;
  /** The category's Tailwind background class; undefined when the exercise has no known category. */
  color?: string;
}

function categoryOf(slot: ExerciseSlot, types: ExerciseTypeDef[], categories: AnalyticsCategory[]): AnalyticsCategory | undefined {
  const ref = (slot as { categoryId?: string }).categoryId ?? types.find((t) => t.id === slot.typeId)?.category;
  return categories.find((c) => c.id === ref || c.name === ref);
}

/** The exercises of a session, in order, each with its length and colour. Skipped ones are left out. */
export function exerciseSegments(workout: Workout, types: ExerciseTypeDef[], categories: AnalyticsCategory[], learned: LearnedDurations): ExerciseSegment[] {
  const inGroup = groupMemberMinutes(workout, workout.status === "completed" ? "actual" : "planned");
  return workout.exercises
    .filter((slot) => !slot.skipped)
    .map((slot) => ({
      slotId: slot.id,
      name: slotTypeName(slot, types),
      minutes: inGroup.get(slot.id) ?? estimateSlotDuration(slot, learned) ?? DEFAULT_EXERCISE_MINUTES,
      color: categoryOf(slot, types, categories)?.color,
    }));
}

/** The colour of the category that takes most of the session; undefined when none of its exercises has a known category. */
export function sessionColor(workout: Workout, types: ExerciseTypeDef[], categories: AnalyticsCategory[], learned: LearnedDurations): string | undefined {
  const minutes = new Map<string, number>();
  for (const seg of exerciseSegments(workout, types, categories, learned)) if (seg.color) minutes.set(seg.color, (minutes.get(seg.color) ?? 0) + seg.minutes);
  let best: string | undefined;
  for (const [color, m] of minutes) if (best === undefined || m > (minutes.get(best) ?? 0)) best = color;
  return best;
}

/** The colour of a done session on the calendar (Tailwind class); `SESSION_HEX` in `calendar/eventColor.ts` is the same colour. */
export const SESSION_CLASS = "bg-emerald-500";

export type SessionStatus = "done" | "planned" | "missed";

/** What the calendar colours a session by: done (green), still to do (blue) or planned for a day that has passed without being done (red). */
export const STATUS_CLASS: Record<SessionStatus, string> = { done: SESSION_CLASS, planned: "bg-blue-500", missed: "bg-red-500" };

/** `day` and `today` are day indexes (`calendarEvents.ts`). */
export function sessionStatus(session: { done: boolean; day: number }, today: number): SessionStatus {
  if (session.done) return "done";
  return session.day < today ? "missed" : "planned";
}

/**
 * A session's fill on the calendar: its status colour (done, to do, missed), or - with `byCategory` - the category
 * that takes most of it (the status colour still when it has none).
 */
export function calendarSessionColor(workout: Workout, types: ExerciseTypeDef[], categories: AnalyticsCategory[], learned: LearnedDurations, byCategory: boolean, status: SessionStatus = "done"): string {
  return (byCategory ? sessionColor(workout, types, categories, learned) : undefined) ?? STATUS_CLASS[status];
}
