/**
 * The one way to write dates on screen. Every helper follows the device's locale (order, month names, 12/24 h):
 * nothing here forces `en-GB` or `en-US`. Text written for a model (AI prompts) keeps its own fixed English
 * (`weekDatesText` in `dateUtils`), because a model reads it, not a person.
 *
 * Inputs are a bare "YYYY-MM-DD" (a day with no time - read as local noon, so it never shows as the day before
 * west of Greenwich), a full timestamp string, epoch milliseconds or a Date. `locale` and `now` are for tests.
 */
import { parseDay } from '../dateUtils';

export type DayInput = string | number | Date;

export interface DayOpts {
  /** "Thu, Oct 15". */
  weekday?: 'short' | 'long';
  /** "Oct" (default) or "October". */
  month?: 'short' | 'long';
  /** `auto` (default): the year only when it is not this year. */
  year?: 'auto' | boolean;
  now?: Date;
  locale?: string;
}

function toDate(value: DayInput): Date {
  return typeof value === 'number' ? new Date(value) : parseDay(value);
}

function valid(d: Date): boolean {
  return !Number.isNaN(d.getTime());
}

function showYear(d: Date, year: DayOpts['year'], now: Date | undefined): boolean {
  if (year === true) return true;
  if (year === false) return false;
  return d.getFullYear() !== (now ?? new Date()).getFullYear();
}

/**
 * A day: "Oct 15", "Thu, Oct 15", with the year only when it is not this year (or always, with `year: true`).
 * An unreadable value comes back as it was (a string) or empty.
 */
export function formatDay(value: DayInput, opts: DayOpts = {}): string {
  const d = toDate(value);
  if (!valid(d)) return typeof value === 'string' ? value : '';
  return d.toLocaleDateString(opts.locale, {
    ...(opts.weekday ? { weekday: opts.weekday } : {}),
    month: opts.month ?? 'short',
    day: 'numeric',
    ...(showYear(d, opts.year, opts.now) ? { year: 'numeric' } : {}),
  });
}

/**
 * Two days as a range: "Mar 7 – Mar 13" (both days written out, so a range reads the same everywhere). The year
 * goes on the end only when both days share one that is not this year, and on both when they differ
 * ("Dec 28, 2026 – Jan 3, 2027"); `year: true` puts it on the end always. The same day twice is one day.
 */
export function formatDayRange(start: DayInput, end: DayInput, opts: Omit<DayOpts, 'year'> & { year?: 'auto' | boolean } = {}): string {
  const a = toDate(start);
  const b = toDate(end);
  if (!valid(a) || !valid(b)) return [formatDay(start, opts), formatDay(end, opts)].filter(Boolean).join(' – ');
  const sameDay = a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const differentYears = a.getFullYear() !== b.getFullYear();
  const endYear = opts.year === true || differentYears || (opts.year !== false && showYear(b, 'auto', opts.now));
  if (sameDay) return formatDay(a, { ...opts, year: endYear });
  const startYear = opts.year !== false && differentYears;
  return `${formatDay(a, { ...opts, year: startYear })} – ${formatDay(b, { ...opts, year: endYear })}`;
}

/** A month: "January 2027" (default), "Jan", "Jan 2027"; `year: 'auto'` shows it only when it is not this year. */
export function formatMonth(
  value: DayInput,
  opts: { month?: 'short' | 'long'; year?: 'auto' | boolean; now?: Date; locale?: string } = {},
): string {
  const d = toDate(value);
  if (!valid(d)) return typeof value === 'string' ? value : '';
  const year = showYear(d, opts.year ?? true, opts.now);
  return d.toLocaleDateString(opts.locale, { month: opts.month ?? 'long', ...(year ? { year: 'numeric' } : {}) });
}

/** The weekday of a day: "Thu" (default) or "Thursday". */
export function formatWeekday(value: DayInput, style: 'short' | 'long' = 'short', locale?: string): string {
  const d = toDate(value);
  if (!valid(d)) return typeof value === 'string' ? value : '';
  return d.toLocaleDateString(locale, { weekday: style });
}

/**
 * A moment with its time: "Oct 15, 14:30" (or "2:30 PM", as the device writes times), the year only when it is not
 * this year. For "last synced", "last checked" and the like.
 */
export function formatDateTime(value: DayInput, opts: { year?: 'auto' | boolean; now?: Date; locale?: string } = {}): string {
  const d = toDate(value);
  if (!valid(d)) return typeof value === 'string' ? value : '';
  return d.toLocaleString(opts.locale, {
    month: 'short',
    day: 'numeric',
    ...(showYear(d, opts.year, opts.now) ? { year: 'numeric' } : {}),
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** The calendar day of a UTC-midnight Date (the week helpers' dates) as "YYYY-MM-DD", for the helpers above. */
export function utcDayIso(d: Date): string {
  return d.toISOString().slice(0, 10);
}
