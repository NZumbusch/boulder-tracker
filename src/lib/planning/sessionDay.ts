import type { DayOfWeek, Workout } from "../types";
import { getWeekId, toUtcDayIndex } from "../dateUtils";
import { weekStartDay } from "../analytics/range";
import { WEEK_DAYS } from "../constants";

/*
 * Which day a session is on, and which week it counts in (D25).
 *
 * A done session belongs to the day it happened, wherever the plan had it: every list, calendar and total reads the
 * day and the week from here. `weekId` and `dayOfWeek` stay what the plan gave it, so the planned day can still say
 * where the session went (`movedSession`). Days are whole days since the epoch (`weekStartDay`'s index).
 */

/** The week id of a day index. */
const weekIds = new Map<number, string>();
export function weekIdOfDayIndex(day: number): string {
  const monday = day - ((((day + 3) % 7) + 7) % 7);
  let id = weekIds.get(monday);
  if (id === undefined) {
    const d = new Date(monday * 86_400_000);
    // `getWeekId` reads local date parts; local noon of the same calendar day.
    id = getWeekId(new Date(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 12));
    weekIds.set(monday, id);
  }
  return id;
}

/** The day name of a day index. */
export function dayNameOf(day: number): DayOfWeek {
  return WEEK_DAYS[(((day + 3) % 7) + 7) % 7];
}

/** No session runs longer than this from its first stretch to its end. */
const MAX_SESSION_MS = 12 * 3_600_000;

/**
 * The day a logged session happened; null for any other. A live session is saved with the moment it ended, so one that
 * ran past midnight is on the day its first recorded stretch began.
 */
export function doneDay(w: Pick<Workout, "status" | "date" | "segments">): number | null {
  if (w.status !== "completed" || !w.date) return null;
  const start = w.segments?.[0]?.start;
  const ran = start ? Date.parse(w.date) - Date.parse(start) : NaN;
  // A date changed by hand is no longer near the recorded start: then the date is right.
  return toUtcDayIndex(ran >= 0 && ran < MAX_SESSION_MS ? start! : w.date);
}

/** The day the plan gave a session (its week and weekday); null when it has none. */
export function plannedDay(w: Pick<Workout, "weekId" | "dayOfWeek">): number | null {
  const start = w.dayOfWeek ? weekStartDay(w.weekId) : undefined;
  return start === undefined ? null : start + WEEK_DAYS.indexOf(w.dayOfWeek!);
}

/** Where a session sits: a done one on the day it happened, a planned one on its week and day (its `date` is only when it was created). Null for a planned session with no day. */
export function sessionDay(w: Workout): number | null {
  return doneDay(w) ?? plannedDay(w);
}

/** The week a session counts in: a done one in the week it happened, any other in the week it is planned for. */
export function sessionWeek(w: Workout): string {
  const day = doneDay(w);
  return day === null ? w.weekId : weekIdOfDayIndex(day);
}

/** Done sessions of `weekId` that the plan had in another week (that week's own sessions come from its plan). */
export function doneFromOtherWeeks(workouts: readonly Workout[], weekId: string): Workout[] {
  return workouts.filter((w) => w.status === "completed" && w.weekId !== weekId && sessionWeek(w) === weekId);
}

/** A planned session done on another day: the day it was planned for and the day it was done. */
export interface MovedSession {
  workout: Workout;
  from: number;
  to: number;
}

export function movedSession(w: Workout): MovedSession | null {
  const to = doneDay(w);
  const from = plannedDay(w);
  return to === null || from === null || from === to ? null : { workout: w, from, to };
}

/** The sessions planned for a day between `from` and `to` (both included) that were done on another one, in planned order. */
export function movedSessions(workouts: readonly Workout[], from: number, to: number): MovedSession[] {
  return workouts
    .flatMap((w) => movedSession(w) ?? [])
    .filter((m) => m.from >= from && m.from <= to)
    .sort((a, b) => a.from - b.from || (a.workout.startTime ?? "99").localeCompare(b.workout.startTime ?? "99") || a.workout.id.localeCompare(b.workout.id));
}
