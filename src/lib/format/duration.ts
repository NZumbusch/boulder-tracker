/**
 * The one way to write a length of time on screen: whole minutes as "45m" / "1h 52m" / "2h". A done session, a
 * planned one, a break, a warm-up and a chart tooltip all read the same ("221 min" and "3h 41m" for one session was
 * the bug). A running clock is `formatClock` (session/formatSession), which counts seconds.
 */
import { formatDay } from './date';

/** Whole minutes as `45m` / `1h 52m` / `2h`; never negative. */
export function formatMinutes(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  if (safe < 60) return `${safe}m`;
  const hours = Math.floor(safe / 60);
  const rest = safe % 60;
  return rest === 0 ? `${hours}h` : `${hours}h ${rest}m`;
}

/** How long ago a moment was: "just now", "5m ago", "3h ago", then the day ("Oct 15"). */
export function formatAgo(at: number, now: number = Date.now(), locale?: string): string {
  const s = Math.max(0, Math.round((now - at) / 1000));
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${formatMinutes(m)} ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  return formatDay(at, { now: new Date(now), locale });
}
