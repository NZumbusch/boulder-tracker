/**
 * The one place that answers "what happened to this session?" and "how did this week go?" (§3 of
 * docs/ux-overhaul-plan.md). Before it, This week, the Phase card, the week recap, the Plan list, History, the
 * session viewer, Analytics and the AI each derived load, "% of the plan", adherence and durations their own way,
 * and showed different numbers for the same week (review findings A1-A3). Screens format these facts; they do not
 * compute them.
 *
 * The rules (decisions D2-D4 of the plan):
 * - **Outcome**: done (logged, or an imported activity took its place) · skipped (every exercise skipped) · missed
 *   (still planned and its day is over; with no day, its week is over) · upcoming.
 * - **Skipped counts as not done** (D4): it is shown as skipped, and it is in the denominator of every share.
 * - **Load** (D2): a done session's load is its rating (`loadFactor`); a planned session's is its planned load, on
 *   the same scale (planned intensity x minutes, `workoutPlannedLoad`). The logged-values estimate is not a load.
 *   A session rated before session RPE (2 Jan 2027) keeps its old-formula number and is marked `legacy`.
 * - **% of the plan** (D3): training minutes done / minutes planned, over every session of the week.
 * - **Day**: a done session happened on its completion day, which can differ from the day it was planned for (D25).
 * - **Phase**: read from the day (`phaseOnDay`), never from a stored `blockId`.
 *
 * Everything the rules depend on comes in through `MetricsContext`, explicitly: no module-level registry is read.
 * A week's sessions are `trainingState.getWorkoutsForWeek(weekId)` (Plan B and projected sessions already applied).
 */
import type { TrainingBlock, Workout } from "../types";
import { decrementWeekId, toUtcDayIndex } from "../dateUtils";
import { sessionDay } from "../planning/calendarEvents";
import { startTimeOf } from "../planning/sessionStart";
export { startTimeOf } from "../planning/sessionStart";
import { isSkippedWorkout } from "../planning/weekStatus";
import { estimateSessionDuration, sessionDuration, type LearnedDurations } from "../planning/sessionDuration";
import { phaseOnDay } from "../planning/trainingBlocks";
import { workoutPlannedLoad } from "../analytics/load";
import { dayIndexToIso } from "../analytics/recoverySeries";
import { weekStartDay } from "../analytics/range";

export type SessionOutcome = "done" | "skipped" | "missed" | "upcoming";

export interface MetricsContext {
  /** Today, as a day index (`toUtcDayIndex` of the training day). */
  today: number;
  /** Planned sessions an imported activity took the place of (`trainingState.doneByImportIds`): they are done. */
  doneByImport: ReadonlySet<string>;
  /** How long each exercise type takes you (`trainingState.learnedDurations`), for planned minutes. */
  learned: LearnedDurations;
  /** The phases, to read a session's phase from its day. */
  phases: readonly TrainingBlock[];
}

export interface SessionFacts {
  id: string;
  outcome: SessionOutcome;
  /** Done through an imported activity, not a logged session. */
  byImport: boolean;
  /** The day it happened (done: its completion day) or is planned for, "YYYY-MM-DD"; null when it has none. */
  day: string | null;
  /** The day the plan gave it (its week and weekday); null when it has none. */
  plannedDay: string | null;
  /**
   * When it started, "HH:mm": for a live session its first recorded stretch (the real start), otherwise the time it
   * has (planned, or typed when logged). Absent when it has none.
   */
  startTime?: string;
  minutes: {
    /** Training minutes it took; only for a logged session. */
    actual?: number;
    /** What the plan expects it to take: its planned length, or its exercises' estimate. */
    planned: number;
  };
  load: {
    /** Its rating's load; only for a logged session that was rated. */
    rated?: number;
    /** Planned load, the same scale (planned intensity x minutes). */
    planned: number;
    /** Rated before session RPE: the old formula's number, kept as it was. */
    legacy: boolean;
  };
  /** The phase on its day: the kind (`PhaseDef` id) and the block itself (`TrainingBlock` id), never a stored `blockId`. */
  phaseId?: string;
  blockId?: string;
}

const DAY_ORDER = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;

function plannedDayOf(w: Workout): string | null {
  if (!w.dayOfWeek) return null;
  const start = weekStartDay(w.weekId);
  const offset = DAY_ORDER.indexOf(w.dayOfWeek as (typeof DAY_ORDER)[number]);
  return start === undefined || offset < 0 ? null : dayIndexToIso(start + offset);
}

/** What became of a session, as of `ctx.today`. */
export function sessionOutcome(w: Workout, ctx: Pick<MetricsContext, "today" | "doneByImport">): SessionOutcome {
  if (w.status === "completed" || ctx.doneByImport.has(w.id)) return "done";
  if (isSkippedWorkout(w)) return "skipped";
  const day = sessionDay(w);
  if (day !== null) return day < ctx.today ? "missed" : "upcoming";
  const start = weekStartDay(w.weekId);
  return start !== undefined && start + 6 < ctx.today ? "missed" : "upcoming";
}

export function sessionFacts(w: Workout, ctx: MetricsContext): SessionFacts {
  const logged = w.status === "completed";
  const dayIndex = sessionDay(w);
  const day = dayIndex === null ? null : dayIndexToIso(dayIndex);
  const rated = logged && w.loadFactor > 0 ? w.loadFactor : undefined;
  const phase = day ? phaseOnDay(ctx.phases as TrainingBlock[], day) : undefined;
  return {
    id: w.id,
    outcome: sessionOutcome(w, ctx),
    byImport: !logged && ctx.doneByImport.has(w.id),
    day,
    plannedDay: plannedDayOf(w),
    ...(startTimeOf(w) ? { startTime: startTimeOf(w) } : {}),
    minutes: {
      ...(logged ? { actual: Math.round(sessionDuration(w, ctx.learned)) } : {}),
      planned: Math.round(estimateSessionDuration(w, ctx.learned)),
    },
    load: {
      ...(rated !== undefined ? { rated } : {}),
      planned: Math.round(workoutPlannedLoad(w.exercises, w.groups)),
      legacy: isLegacyLoad(w),
    },
    ...(phase ? { phaseId: phase.phaseId, blockId: phase.id } : {}),
  };
}

/**
 * The one load a screen shows for a session (D2): a logged session's rating, otherwise its planned load. Undefined
 * when there is none to show: logged but not rated, or nothing planned.
 */
export function shownLoad(f: Pick<SessionFacts, "minutes" | "load">): number | undefined {
  if (f.minutes.actual !== undefined) return f.load.rated;
  return f.load.planned > 0 ? f.load.planned : undefined;
}

/** When session RPE x minutes became the load (2 Jan 2027). Sessions rated before it keep their old-formula number. */
export const LOAD_FORMULA_CHANGE = "2027-01-02";

/** What a load chart or the load info says when old-formula numbers are in it (§2.14). There is no conversion. */
export const LEGACY_LOAD_NOTE = "Sessions before 2 Jan 2027 use the old load formula.";

/** A logged session whose load is an old-formula number: rated, but before session RPE existed. */
export function isLegacyLoad(w: Pick<Workout, "status" | "loadFactor" | "sessionRpe">): boolean {
  return w.status === "completed" && w.loadFactor > 0 && typeof w.sessionRpe !== "number";
}

/**
 * Whether a load chart over these sessions needs `LEGACY_LOAD_NOTE`: it shows at least one old-formula load. That
 * covers a chart that spans the change, and one wholly before it, whose done bars then sit beside planned load worked
 * out the new way.
 */
export function showsLegacyLoad(workouts: Iterable<Pick<Workout, "status" | "loadFactor" | "sessionRpe">>): boolean {
  for (const w of workouts) if (isLegacyLoad(w)) return true;
  return false;
}

/** The one length a list shows for a session: what it took when logged, else what is planned (A2, A8). */
export function shownMinutes(f: Pick<SessionFacts, "minutes">): number {
  return f.minutes.actual ?? f.minutes.planned;
}

export interface OutcomeCounts {
  done: number;
  skipped: number;
  missed: number;
  upcoming: number;
}

export function countOutcomes(facts: readonly Pick<SessionFacts, "outcome">[]): OutcomeCounts {
  const c: OutcomeCounts = { done: 0, skipped: 0, missed: 0, upcoming: 0 };
  for (const f of facts) c[f.outcome]++;
  return c;
}

/** How many of the sessions that were due got done: done / (done + missed + skipped) (D4); undefined when none was due. */
export function doneShare(c: Pick<OutcomeCounts, "done" | "missed" | "skipped">): number | undefined {
  const due = c.done + c.missed + c.skipped;
  return due > 0 ? c.done / due : undefined;
}

/** How many weeks "recently" means for adherence: the last four full weeks, the same window everywhere it is shown. */
export const ADHERENCE_WEEKS = 4;

export interface Adherence extends OutcomeCounts {
  /** The sessions that were due: done + skipped + missed (D4). */
  due: number;
  /** done / due; undefined when nothing was due. */
  share?: number;
  /** The full weeks it covers, oldest first (`recentAdherence`); empty for a set of sessions given directly. */
  weekIds: string[];
}

/** Adherence over the sessions given (D4: skipped is not done); the caller says which window they are. */
export function adherenceOf(facts: readonly Pick<SessionFacts, "outcome">[], weekIds: string[] = []): Adherence {
  const c = countOutcomes(facts);
  const share = doneShare(c);
  return { ...c, due: c.done + c.skipped + c.missed, ...(share !== undefined ? { share } : {}), weekIds };
}

/**
 * Adherence over the last `weeks` full weeks before `thisWeek` - the one recent figure, shown with its window ("last 4
 * weeks: 9 of 12"). `workoutsFor` is `trainingState.getWorkoutsForWeek`.
 */
export function recentAdherence(workoutsFor: (weekId: string) => readonly Workout[], thisWeek: string, ctx: Pick<MetricsContext, "today" | "doneByImport">, weeks = ADHERENCE_WEEKS): Adherence {
  const weekIds: string[] = [];
  for (let k = 0, w = decrementWeekId(thisWeek); k < weeks; k++, w = decrementWeekId(w)) weekIds.unshift(w);
  return adherenceOf(weekIds.flatMap((id) => workoutsFor(id).map((w) => ({ outcome: sessionOutcome(w, ctx) }))), weekIds);
}

export interface WeekFacts {
  weekId: string;
  sessions: SessionFacts[];
  counts: OutcomeCounts & {
    /** Every session of the week, whatever became of it. */
    total: number;
  };
  minutes: {
    /** Training minutes of the logged sessions. */
    done: number;
    /** Minutes the plan expects, over every session of the week (done ones included, at their planned length). */
    planned: number;
  };
  /** % of the plan (D3): minutes done / planned, 0-1+; a session an import took the place of counts its planned
   *  minutes as done. Undefined when nothing is planned. */
  planShare?: number;
  load: {
    /** Rated load of the logged sessions. */
    done: number;
    /** Planned load of every session of the week. */
    planned: number;
    /** Some of the done load is the old formula's (sessions rated before 2 Jan 2027). */
    legacy: boolean;
  };
}

function shareOf(sessions: readonly Pick<SessionFacts, "minutes" | "byImport">[]): number | undefined {
  const planned = sessions.reduce((t, s) => t + s.minutes.planned, 0);
  if (planned <= 0) return undefined;
  // A session an import took the place of counts its planned minutes as done.
  const done = sessions.reduce((t, s) => t + (s.minutes.actual ?? (s.byImport ? s.minutes.planned : 0)), 0);
  return done / planned;
}

/**
 * % of the plan (D3) over any set of sessions - a week, a window of weeks, one session: training minutes done /
 * minutes planned, 0-1+; undefined when nothing is planned. The same number `weekFacts(...).planShare` gives a week.
 */
export function planShare(workouts: readonly Workout[], ctx: Pick<MetricsContext, "learned" | "doneByImport">): number | undefined {
  return shareOf(
    workouts.map((w) => {
      const logged = w.status === "completed";
      return {
        byImport: !logged && ctx.doneByImport.has(w.id),
        minutes: {
          ...(logged ? { actual: Math.round(sessionDuration(w, ctx.learned)) } : {}),
          planned: Math.round(estimateSessionDuration(w, ctx.learned)),
        },
      };
    }),
  );
}

/** A week's facts from its sessions (`getWorkoutsForWeek(weekId)`). */
export function weekFacts(weekId: string, workouts: readonly Workout[], ctx: MetricsContext): WeekFacts {
  const sessions = workouts.map((w) => sessionFacts(w, ctx));
  const counts = countOutcomes(sessions);
  const done = sessions.reduce((t, s) => t + (s.minutes.actual ?? 0), 0);
  const planned = sessions.reduce((t, s) => t + s.minutes.planned, 0);
  const share = shareOf(sessions);
  return {
    weekId,
    sessions,
    counts: { ...counts, total: sessions.length },
    minutes: { done, planned },
    ...(share !== undefined ? { planShare: share } : {}),
    load: {
      done: sessions.reduce((t, s) => t + (s.load.rated ?? 0), 0),
      planned: sessions.reduce((t, s) => t + s.load.planned, 0),
      legacy: sessions.some((s) => s.load.legacy),
    },
  };
}

/** Today's day index from an ISO day, for building a context. */
export const dayIndexOf = (iso: string): number => toUtcDayIndex(iso);
