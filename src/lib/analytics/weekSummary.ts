import { sessionWeek } from "../planning/sessionDay";
import type { AnalyticsCategory, ExerciseTypeDef, Workout } from "../types";
import { sessionDuration, type LearnedDurations } from "../planning/sessionDuration";
import { slotMinutes } from "./slotMinutes";
import { RATING_AXES } from "../constants";
import { isSkippedWorkout } from "../planning/weekStatus";

/**
 * What a week of training added up to - shared by the AI prompt's weekly
 * history and Home's week recap.
 */

export interface WeekHistorySummary {
  week: string;
  /** The week's phase, when training blocks are shared. */
  phase?: string;
  sessions: number;
  /** The rest is left out for a week with no sessions. */
  minutes?: number;
  /** Sum of the sessions' load scores. */
  load?: number;
  /** Logged exercise minutes per analytics category. */
  minutesByCategory?: Record<string, number>;
  /** Average of the post-session ratings (1-10) that were given, per axis. */
  avgRatings?: Partial<Record<"fingers" | "arms" | "core" | "systemic", number>>;
  /** Planned sessions that were neither done nor skipped, by name - only when asked for (`missed`). */
  missed?: string[];
}

export interface WeeklyHistoryOptions {
  /** How long each exercise type takes you (`trainingState.learnedDurations`), for sessions logged without a length. */
  learned: LearnedDurations;
  /**
   * Add the planned sessions that were left undone, by name. `doneByImport`: the ones an imported activity took the
   * place of (`trainingState.doneByImportIds`), which were not left undone.
   */
  missed?: { doneByImport: ReadonlySet<string> };
}

/** The names of the planned sessions in `week` that were left undone; skipped ones too, marked (D4: skipped is not done). */
function missedSessions(workouts: Workout[], week: string, doneByImport: ReadonlySet<string>): string[] {
  return workouts
    .filter((w) => w.status === "planned" && w.weekId === week && !doneByImport.has(w.id))
    .map((w) => `${w.notes?.trim() || "Session"}${isSkippedWorkout(w) ? " (skipped)" : ""}`);
}

/**
 * One line per week for older history: what a week of training added up to,
 * without the session-by-session detail. A week with nothing logged still
 * gets a line - a rest or sick week is information too.
 */
export function buildWeeklyHistory(
  workouts: Workout[],
  exerciseTypes: ExerciseTypeDef[],
  analyticsCategories: AnalyticsCategory[],
  weekIds: string[],
  phaseOf: ((weekId: string) => string | undefined) | undefined,
  options: WeeklyHistoryOptions,
): WeekHistorySummary[] {
  const categoryName = (idOrName: string | undefined) =>
    analyticsCategories.find((c) => c.id === idOrName)?.name ?? idOrName ?? "Other";
  return weekIds.map((week) => {
    const done = workouts.filter((w) => w.status === "completed" && sessionWeek(w) === week);
    const minutesByCategory: Record<string, number> = {};
    for (const w of done) {
      // Each exercise's share of the session's real length (lib/analytics/slotMinutes), only what was logged.
      const share = slotMinutes(w, options.learned);
      for (const slot of w.exercises) {
        if (!slot.logged) continue;
        const mins = share.get(slot.id);
        if (!mins) continue;
        const cat = categoryName(slot.categoryId ?? exerciseTypes.find((t) => t.id === slot.typeId)?.category);
        minutesByCategory[cat] = (minutesByCategory[cat] ?? 0) + Math.round(mins);
      }
    }
    const avgRatings: WeekHistorySummary["avgRatings"] = {};
    for (const { key: axis } of RATING_AXES) {
      const given = done.map((w) => w[axis]).filter((v): v is number => typeof v === "number");
      if (given.length) avgRatings[axis] = Math.round((given.reduce((a, b) => a + b, 0) / given.length) * 10) / 10;
    }
    const phase = phaseOf?.(week);
    const missed = options.missed ? missedSessions(workouts, week, options.missed.doneByImport) : [];
    // An empty week is one short line - its zeros say nothing the count doesn't.
    if (done.length === 0) return { week, ...(phase ? { phase } : {}), sessions: 0, ...(missed.length ? { missed } : {}) };
    const summary: WeekHistorySummary = {
      week,
      sessions: done.length,
      minutes: Math.round(done.reduce((sum, w) => sum + sessionDuration(w, options.learned), 0)),
      load: Math.round(done.reduce((sum, w) => sum + (w.loadFactor || 0), 0)),
      minutesByCategory,
    };
    if (phase) summary.phase = phase;
    if (Object.keys(avgRatings).length) summary.avgRatings = avgRatings;
    if (missed.length) summary.missed = missed;
    return summary;
  });
}
