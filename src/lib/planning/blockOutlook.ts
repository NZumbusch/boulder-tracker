import type { TrainingBlock } from "../types";
import type { WeekFacts } from "../metrics";
import { toUtcDayIndex } from "../dateUtils";
import { sortBlocks } from "./blockPaging";

/** The first block starting after `todayIso` - what the plan moves into next. */
export function nextBlock(blocks: TrainingBlock[], todayIso: string): TrainingBlock | undefined {
  return sortBlocks(blocks).find((b) => b.startDate > todayIso);
}

/** Whole days from `todayIso` to `isoDate` (0 if it has already come). */
export function daysUntilDate(isoDate: string, todayIso: string): number {
  return Math.max(0, toUtcDayIndex(isoDate) - toUtcDayIndex(todayIso));
}

/** How close to an event the taper hint starts appearing. */
export const TAPER_WINDOW_DAYS = 14;

/** Phase names that already mean "easing into an event" - the hint stays quiet during these. */
const TAPER_LIKE = /taper|peak|performance|deload|rest/i;

/**
 * A nudge when an event is within `TAPER_WINDOW_DAYS` but the current
 * phase isn't a taper-like one - or undefined when there's nothing to say.
 * Worded as an observation, not an instruction, like readiness advice.
 */
export function taperHint(daysUntilEvent: number | undefined, currentPhaseName: string | undefined): string | undefined {
  if (daysUntilEvent === undefined || daysUntilEvent < 0 || daysUntilEvent > TAPER_WINDOW_DAYS) return undefined;
  if (currentPhaseName && TAPER_LIKE.test(currentPhaseName)) return undefined;
  const phase = currentPhaseName ? `the current phase is ${currentPhaseName}` : "no phase covers this week";
  return `Taper window - ${phase}, not a taper or peak phase.`;
}

export interface WeekLoadBar {
  weekId: string;
  /** Planned load of every session in the week, done or not (planned intensity x minutes). */
  planned: number;
  /** Rated load of the sessions done (0 for a week still to come): the same number This week and History show. */
  actual: number;
  /** Some of the week's done load is an old-formula number (rated before 2 Jan 2027). */
  legacy: boolean;
}

/**
 * Planned vs done load for each of a phase's weeks, for the Phase card's trend bars, from the metrics layer (D2):
 * done is the rated load, planned the planned load on the same scale. `factsFor` is `trainingState.weekFacts`, which
 * reads the week's effective sessions (projected ones included), so a week that still follows its phase shows its plan.
 */
export function blockLoadTrend(weekIds: string[], factsFor: (weekId: string) => Pick<WeekFacts, "load">): WeekLoadBar[] {
  return weekIds.map((weekId) => {
    const { load } = factsFor(weekId);
    return { weekId, planned: Math.round(load.planned), actual: Math.round(load.done), legacy: load.legacy };
  });
}
