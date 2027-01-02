/**
 * Done vs missed: what became of the planned sessions. Every session of the
 * plan stays in the app - a planned one that wasn't done is kept as it was
 * planned (only the phone calendar drops it, `lib/calendarSync`) - so these
 * numbers can be read back for any window.
 *
 * - done: logged (completed), or an imported activity took its place;
 * - skipped: every exercise marked skipped - a decision, so it doesn't count against you
 *   (the same rule as the "% of planned sessions done" finding, `insights.ts`);
 * - missed: still planned and its day is over;
 * - upcoming: still planned, today or later.
 *
 * "% done" is done / (done + missed).
 */
import type { DayOfWeek, Workout } from "../types";
import { sessionDay } from "../planning/calendarEvents";
import { sessionOutcome, type MetricsContext } from "../metrics/facts";

/** The outcome rule is the metrics layer's (`lib/metrics`); re-exported for the callers that count sessions here. */
export { sessionOutcome, type SessionOutcome } from "../metrics/facts";

/** What an outcome depends on: today (a day index) and the sessions an imported activity took the place of. */
export type OutcomeContext = Pick<MetricsContext, "today" | "doneByImport">;

export interface OutcomeCounts {
  done: number;
  skipped: number;
  missed: number;
  upcoming: number;
}

const zero = (): OutcomeCounts => ({ done: 0, skipped: 0, missed: 0, upcoming: 0 });

export function countOutcomes(workouts: Workout[], ctx: OutcomeContext): OutcomeCounts {
  const c = zero();
  for (const w of workouts) c[sessionOutcome(w, ctx)]++;
  return c;
}

/** done / (done + missed), or undefined when nothing was due. */
export function doneShare(c: Pick<OutcomeCounts, "done" | "missed">): number | undefined {
  return c.done + c.missed > 0 ? c.done / (c.done + c.missed) : undefined;
}

export interface AdherenceRow extends OutcomeCounts {
  key: string;
  label: string;
}

const WEEKDAYS: DayOfWeek[] = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

/**
 * Where the misses fall: per weekday (Monday first, every day listed) and per session name (the ones missed most
 * first, then by how often they were planned; at most `maxKinds`, only names that were missed at least once).
 */
export function adherenceBreakdown(workouts: Workout[], ctx: OutcomeContext, maxKinds = 4): { byWeekday: AdherenceRow[]; byKind: AdherenceRow[] } {
  const days = new Map<string, AdherenceRow>(WEEKDAYS.map((d) => [d, { key: d, label: d.slice(0, 3), ...zero() }]));
  const kinds = new Map<string, AdherenceRow>();
  for (const w of workouts) {
    const outcome = sessionOutcome(w, ctx);
    if (outcome === "upcoming") continue;
    const dayIndex = sessionDay(w);
    const dayName = dayIndex === null ? w.dayOfWeek : WEEKDAYS[(((dayIndex + 3) % 7) + 7) % 7];
    if (dayName) days.get(dayName)![outcome]++;
    const name = w.notes?.trim() || "Session";
    const key = name.toLowerCase();
    if (!kinds.has(key)) kinds.set(key, { key, label: name, ...zero() });
    kinds.get(key)![outcome]++;
  }
  const byKind = [...kinds.values()]
    .filter((k) => k.missed > 0)
    .sort((a, b) => b.missed - a.missed || b.done + b.missed - (a.done + a.missed) || a.label.localeCompare(b.label))
    .slice(0, maxKinds);
  return { byWeekday: [...days.values()], byKind };
}
