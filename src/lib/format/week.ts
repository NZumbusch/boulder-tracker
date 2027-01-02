/**
 * The one way to write a week (D22 of the UX overhaul plan): for people, its dates and, inside a phase, the phase
 * week - "Mar 7 – Mar 13 · Power wk 2/4". The ISO week number is a small label only ("W42", in Plan and for the
 * AI), never the raw id ("2026-W42").
 */
import { getWeekDates } from '../dateUtils';
import { formatDayRange, utcDayIso, type DayOpts } from './date';

/** "W42" (short: a chip, a calendar corner) or "Week 42" (long). Anything that is not a week id comes back as it was. */
export function formatWeek(weekId: string, style: 'short' | 'long' = 'long'): string {
  const m = /^\d{4}-W(\d{2})$/.exec(weekId);
  if (!m) return weekId;
  const n = Number(m[1]);
  return style === 'short' ? `W${n}` : `Week ${n}`;
}

/**
 * The ISO week with its own year, for the Plan calendar's header: "2026 · week 53". The year is the week's (2026-W53
 * runs into January 2027), not the calendar year of the day in focus.
 */
export function formatIsoWeek(weekId: string): string {
  const m = /^(\d{4})-W(\d{2})$/.exec(weekId);
  return m ? `${m[1]} · week ${Number(m[2])}` : weekId;
}

/** A week's Monday to Sunday: "Mar 7 – Mar 13" (with the year when it is not this year); '' for a bad id. */
export function formatWeekRange(weekId: string, opts: Omit<DayOpts, 'weekday'> = {}): string {
  const dates = weekId ? getWeekDates(weekId) : null;
  if (!dates) return '';
  return formatDayRange(utcDayIso(dates.start), utcDayIso(dates.end), opts);
}

/** Where a week sits in its phase, for the label: the phase's name, this week's number in it and how many it has. */
export interface PhaseWeek {
  name: string;
  week: number;
  of: number;
}

/**
 * A week for people: "Mar 7 – Mar 13", and inside a phase "Mar 7 – Mar 13 · Power wk 2/4". `iso: true` adds the
 * ISO week as a trailing small label ("· W10") for Plan and AI prompts.
 */
export function formatWeekLabel(weekId: string, opts: { phase?: PhaseWeek | null; iso?: boolean } & Omit<DayOpts, 'weekday'> = {}): string {
  const range = formatWeekRange(weekId, opts);
  if (!range) return weekId;
  const parts = [range];
  if (opts.phase) parts.push(`${opts.phase.name} wk ${opts.phase.week}/${opts.phase.of}`);
  if (opts.iso) parts.push(formatWeek(weekId, 'short'));
  return parts.join(' · ');
}

/** "Week 42 (Mar 7 – Mar 13)": a week in a sentence, with the dates that place it. */
export function formatWeekWithDates(weekId: string): string {
  const range = formatWeekRange(weekId);
  return range ? `${formatWeek(weekId)} (${range})` : formatWeek(weekId);
}
