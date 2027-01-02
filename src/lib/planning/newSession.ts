import type { DayOfWeek, Workout } from "../types";

/** An empty session on a day of the plan, for the editor to fill. The phase comes from its day, so none is stored. */
export function blankPlannedSession(id: string, weekId: string, dayOfWeek?: DayOfWeek, startTime?: string): Workout {
  return {
    id,
    status: "planned",
    date: null,
    weekId,
    dayOfWeek,
    ...(startTime ? { startTime } : {}),
    notes: "New Session",
    loadFactor: 0,
    exercises: [],
  };
}
