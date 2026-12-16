import type { Workout } from "../types";
import { sessionIsoDay } from "../activity/overlap";

/**
 * Whether a planned session offers its Start button in the lists (the week
 * list, Home, the session preview), and as what:
 * - "start" on its day or later (or with no day);
 * - "catchUp" for `catchUpDays` days after its day - doing it late;
 * - null after that (it shows as missed), and never for the side of a Plan B
 *   that was not chosen.
 * Opening the session still lets you start it from its own view: this only
 * decides the quick button.
 */
export type StartKind = "start" | "catchUp" | null;

const dayIndex = (iso: string) => Math.round(Date.parse(`${iso}T00:00:00Z`) / 86_400_000);

export function startKind(w: Pick<Workout, "status" | "planB" | "date" | "weekId" | "dayOfWeek">, todayIso: string, catchUpDays: number): StartKind {
  if (w.status !== "planned") return null;
  if (w.planB?.decided && !w.planB.active) return null;
  const day = sessionIsoDay(w as Workout);
  if (!day || day >= todayIso) return "start";
  return dayIndex(todayIso) - dayIndex(day) <= Math.max(0, catchUpDays) ? "catchUp" : null;
}

export const START_LABEL: Record<Exclude<StartKind, null>, string> = { start: "Start", catchUp: "Catch up" };
