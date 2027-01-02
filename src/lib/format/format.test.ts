import { describe, it, expect } from 'vitest';
import { formatDay, formatDayRange, formatMonth, formatWeekday, formatDateTime, utcDayIso } from './date';
import { formatMinutes, formatAgo } from './duration';
import { formatWeek, formatIsoWeek, formatWeekRange, formatWeekLabel, formatWeekWithDates } from './week';

const now = new Date(2027, 0, 2, 10);

describe('formatDay', () => {
  it('writes the day in the given locale, the year only when it is not this year', () => {
    expect(formatDay('2027-03-07', { now, locale: 'en-US' })).toBe('Mar 7');
    expect(formatDay('2027-03-07', { now, locale: 'en-GB' })).toBe('7 Mar');
    expect(formatDay('2027-03-07', { now, locale: 'de-DE' })).toBe('7. März');
    expect(formatDay('2026-12-28', { now, locale: 'en-US' })).toBe('Dec 28, 2026');
    expect(formatDay('2027-03-07', { now, locale: 'en-US', year: true })).toBe('Mar 7, 2027');
    expect(formatDay('2026-12-28', { now, locale: 'en-US', year: false })).toBe('Dec 28');
  });

  it('adds the weekday and the long month on request', () => {
    expect(formatDay('2027-03-07', { now, locale: 'en-US', weekday: 'short' })).toBe('Sun, Mar 7');
    expect(formatDay('2027-03-07', { now, locale: 'en-GB', weekday: 'long', month: 'long' })).toBe('Sunday 7 March');
  });

  it('reads a bare day as local noon, a timestamp as its moment, epoch ms and Dates as they are', () => {
    expect(formatDay('2027-03-07', { now, locale: 'en-US' })).toBe('Mar 7');
    expect(formatDay(new Date(2027, 2, 7, 23, 30).getTime(), { now, locale: 'en-US' })).toBe('Mar 7');
    expect(formatDay(new Date(2027, 2, 7), { now, locale: 'en-US' })).toBe('Mar 7');
  });

  it('returns an unreadable string as it was', () => {
    expect(formatDay('garbage')).toBe('garbage');
    expect(formatDay(Number.NaN)).toBe('');
  });
});

describe('formatDayRange', () => {
  it('writes both days, with an en dash', () => {
    expect(formatDayRange('2027-03-07', '2027-03-13', { now, locale: 'en-US' })).toBe('Mar 7 – Mar 13');
    expect(formatDayRange('2027-03-07', '2027-03-13', { now, locale: 'en-GB' })).toBe('7 Mar – 13 Mar');
  });

  it('puts the year on both ends when they differ, on the end when it is not this year', () => {
    expect(formatDayRange('2026-12-28', '2027-01-03', { now, locale: 'en-US' })).toBe('Dec 28, 2026 – Jan 3, 2027');
    expect(formatDayRange('2026-03-07', '2026-03-13', { now, locale: 'en-US' })).toBe('Mar 7 – Mar 13, 2026');
    expect(formatDayRange('2027-03-07', '2027-03-13', { now, locale: 'en-US', year: true })).toBe('Mar 7 – Mar 13, 2027');
  });

  it('is one day when both are the same', () => {
    expect(formatDayRange('2027-03-07', '2027-03-07', { now, locale: 'en-US' })).toBe('Mar 7');
  });
});

describe('formatMonth / formatWeekday / formatDateTime', () => {
  it('writes months', () => {
    expect(formatMonth('2027-01-15', { locale: 'en-US' })).toBe('January 2027');
    expect(formatMonth('2027-01-15', { locale: 'en-US', month: 'short', year: false })).toBe('Jan');
    expect(formatMonth('2027-01-15', { locale: 'en-US', month: 'short', year: 'auto', now })).toBe('Jan');
    expect(formatMonth('2026-11-15', { locale: 'en-US', month: 'short', year: 'auto', now })).toBe('Nov 2026');
  });

  it('writes weekdays', () => {
    expect(formatWeekday('2027-03-07', 'short', 'en-US')).toBe('Sun');
    expect(formatWeekday('2027-03-07', 'long', 'de-DE')).toBe('Sonntag');
  });

  it('writes a moment with its time as the locale does', () => {
    const t = new Date(2027, 2, 7, 14, 30).getTime();
    expect(formatDateTime(t, { now, locale: 'en-GB' })).toBe('7 Mar, 14:30');
    expect(formatDateTime(t, { now, locale: 'en-US' })).toMatch(/^Mar 7, 0?2:30\sPM$/);
  });

  it('turns a UTC-midnight Date into its calendar day', () => {
    expect(utcDayIso(new Date(Date.UTC(2027, 2, 7)))).toBe('2027-03-07');
  });
});

describe('formatMinutes', () => {
  it('writes minutes, hours and both', () => {
    expect(formatMinutes(0)).toBe('0m');
    expect(formatMinutes(45)).toBe('45m');
    expect(formatMinutes(60)).toBe('1h');
    expect(formatMinutes(221)).toBe('3h 41m');
    expect(formatMinutes(44.6)).toBe('45m');
    expect(formatMinutes(-3)).toBe('0m');
  });
});

describe('formatAgo', () => {
  const at = new Date(2027, 0, 2, 10).getTime();
  it('says how long ago, then the day', () => {
    expect(formatAgo(at, at + 10_000)).toBe('just now');
    expect(formatAgo(at, at + 5 * 60_000)).toBe('5m ago');
    expect(formatAgo(at, at + 3 * 3_600_000)).toBe('3h ago');
    expect(formatAgo(at, at + 3 * 86_400_000, 'en-US')).toBe('Jan 2');
  });
});

describe('weeks', () => {
  it('writes the week number short and long, never the raw id', () => {
    expect(formatWeek('2026-W42')).toBe('Week 42');
    expect(formatWeek('2026-W07', 'short')).toBe('W7');
    expect(formatWeek('not a week')).toBe('not a week');
    // The ISO week-year: 2026-W53 ends on Sun 3 Jan 2027 and is still 2026's week.
    expect(formatIsoWeek('2026-W53')).toBe('2026 · week 53');
    expect(formatIsoWeek('x')).toBe('x');
  });

  it("writes a week's Monday to Sunday", () => {
    expect(formatWeekRange('2027-W10', { now, locale: 'en-US' })).toBe('Mar 8 – Mar 14');
    expect(formatWeekRange('2026-W53', { now, locale: 'en-US' })).toBe('Dec 28, 2026 – Jan 3, 2027');
    expect(formatWeekRange('')).toBe('');
    expect(formatWeekRange('garbage')).toBe('');
  });

  it('labels a week with its dates, its phase week and, on request, the ISO week (D22)', () => {
    expect(formatWeekLabel('2027-W10', { now, locale: 'en-US' })).toBe('Mar 8 – Mar 14');
    expect(formatWeekLabel('2027-W10', { now, locale: 'en-US', phase: { name: 'Power', week: 2, of: 4 } })).toBe('Mar 8 – Mar 14 · Power wk 2/4');
    expect(formatWeekLabel('2027-W10', { now, locale: 'en-US', iso: true })).toBe('Mar 8 – Mar 14 · W10');
    expect(formatWeekLabel('garbage')).toBe('garbage');
  });

  it('puts a week in a sentence with its dates', () => {
    expect(formatWeekWithDates('2026-W42')).toMatch(/^Week 42 \(.+ – .+\)$/);
    expect(formatWeekWithDates('not-a-week')).toBe('not-a-week');
  });
});
