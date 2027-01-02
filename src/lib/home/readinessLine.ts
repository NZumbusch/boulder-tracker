import type { ReadinessResult } from "../analytics/readiness";
import { formatDay } from "../format";
import { daysBetween } from "../pain/issues";
import { READINESS_WORD } from "./readinessWords";

/** Readiness as the one line in Home's Today card: "Ready 78" (coloured by `status`) and what to know about it. */
export interface ReadinessLine {
  /** "Ready 78" - or what is missing, when there is no score. */
  lead: string;
  /** "fingers tired · no sleep since Mon, Mar 14"; empty when there is nothing to add. */
  rest: string;
}

export function readinessLine(r: Pick<ReadinessResult, "score" | "status" | "cause" | "stale">, todayIso: string): ReadinessLine {
  if (r.score === undefined) return { lead: "Readiness", rest: "not enough data yet" };
  // The line is short: a day in the last months needs no year, even across New Year.
  const since = (r.stale ?? []).map((g) => `no ${g.names} since ${formatDay(g.day, daysBetween(g.day, todayIso) < 180 ? { weekday: "short", year: false } : { year: true })}`);
  return { lead: `${READINESS_WORD[r.status]} ${Math.round(r.score)}`, rest: [r.cause, ...since].filter(Boolean).join(" · ") };
}
