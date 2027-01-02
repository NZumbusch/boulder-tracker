import { formatWeekday } from '../format';

/** The weekday of a forecast day ("2026-10-15"); `locale` is for tests (the app gets the device's). */
export function weekdayName(date: string, locale?: string, style: 'short' | 'long' = 'short'): string {
  return formatWeekday(date, style, locale);
}

/** A forecast strip's column label: "Today" for today, else the weekday. */
export function forecastDayLabel(date: string, todayIso: string, locale?: string): string {
  return date === todayIso ? 'Today' : weekdayName(date, locale);
}
