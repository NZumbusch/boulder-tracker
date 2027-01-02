import { formatDay } from "../format";
import { goalCountdown } from "../goals/goals";
import type { GoalEvent } from "../types";

/**
 * The one line each summary row on Home says: its key number, or plainly that there is none. Pure - the component
 * hands in facts the metrics layer and the stores already have.
 */
const join = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(" · ");

/** Last week: "2 of 9 done · load 3875". */
export function recapLine(f: { done: number; total: number; load: number; sends: number }): string {
  if (f.total === 0 && f.sends === 0) return "nothing logged";
  return join(f.total > 0 && `${f.done} of ${f.total} done`, f.load > 0 && `load ${Math.round(f.load)}`, f.total === 0 && `${f.sends} send${f.sends === 1 ? "" : "s"}`);
}

const inDays = (n: number) => (n <= 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`);

/** "Strength · week 1 of 4"; between phases the next one: "Deload in 5 days". */
export function phaseLine(now: { name: string; week?: { week: number; of: number } } | undefined, next: { name: string; days: number } | undefined): string {
  if (now) return join(now.name, now.week && `week ${now.week.week} of ${now.week.of}`);
  return next ? `${next.name} ${inDays(next.days)}` : "none planned";
}

/** "Fontainebleau · in 28 days". */
export function goalLine(goal: GoalEvent | undefined, todayIso: string): string {
  return goal ? `${goal.name} · ${goalCountdown(goal, todayIso)}` : "none planned";
}

/** "11 of 19 done in 4 weeks"; with nothing planned lately, the streak or the last send. */
export function progressLine(f: { done: number; due: number; weeks: number; streak: number; lastSend?: string }): string {
  if (f.due > 0) return `${f.done} of ${f.due} done in ${f.weeks} weeks`;
  if (f.streak > 1) return `${f.streak} weeks in a row`;
  return f.lastSend ? `last send ${f.lastSend}` : "nothing yet";
}

/** "Wed, Dec 30 · Dynamic Moves" - the newest session or send, its day first because a long name is cut off; `dayIso` is the day it happened (`sessionDay`). */
export function recentLine(latest: { name: string; dayIso?: string } | undefined): string {
  return latest ? join(latest.dayIso && formatDay(latest.dayIso, { weekday: "short", year: false }), latest.name) : "nothing yet";
}

export interface PlaceWeather {
  name: string;
  /** "12°" */
  temp?: string;
  /** "Prime" */
  friction?: string;
  offline: boolean;
}

/** Home's weather ("12° · Good"), or without a home place the first crag with a forecast, by name. */
export function weatherLine(home: PlaceWeather | undefined, crags: PlaceWeather[]): string {
  const places = [...(home ? [home] : []), ...crags];
  if (places.length === 0) return "no place set";
  const shown = places.find((p) => p.temp !== undefined);
  if (shown) return shown === home ? join(shown.temp, shown.friction) : `${shown.name} ${join(shown.temp, shown.friction)}`;
  return places.every((p) => p.offline) ? "offline" : "loading…";
}
