import { toUtcDayIndex } from "../dateUtils";

/**
 * Bodyweight trend: daily weigh-ins swing by a kilo or two with water and
 * food, so long-term direction is read from a smoothed trend, not the raw
 * points. Exponential smoothing (alpha 0.1 per day, as weight apps use):
 * a gap between weigh-ins is filled day by day with the straight line between
 * them, so sparse logging smooths the same as daily logging.
 *
 * Pure and total; values in kg.
 */

export const TREND_ALPHA = 0.1;

export interface WeighIn {
  date: string;
  /** kg */
  value: number;
}

export interface TrendPoint {
  date: string;
  day: number;
  /** The weigh-in, kg */
  raw: number;
  /** The smoothed trend on that day, kg */
  trend: number;
}

/** One point per weigh-in day (two on a day are averaged), oldest first, with the smoothed trend. */
export function weightTrend(weighIns: readonly WeighIn[], alpha = TREND_ALPHA): TrendPoint[] {
  const byDay = new Map<number, { date: string; sum: number; n: number }>();
  for (const w of weighIns) {
    if (!Number.isFinite(w.value) || w.value <= 0) continue;
    const day = toUtcDayIndex(w.date);
    const s = byDay.get(day);
    if (s) { s.sum += w.value; s.n += 1; } else byDay.set(day, { date: w.date, sum: w.value, n: 1 });
  }
  const days = [...byDay.entries()].sort((a, b) => a[0] - b[0]);
  const out: TrendPoint[] = [];
  let trend = 0;
  let prevDay = 0;
  let prevRaw = 0;
  for (const [day, s] of days) {
    const raw = s.sum / s.n;
    if (out.length === 0) {
      trend = raw;
    } else {
      const gap = day - prevDay;
      for (let d = 1; d <= gap; d++) {
        const filled = prevRaw + ((raw - prevRaw) * d) / gap;
        trend += alpha * (filled - trend);
      }
    }
    out.push({ date: s.date, day, raw, trend });
    prevDay = day;
    prevRaw = raw;
  }
  return out;
}

/** The points within the last `days` days up to `asOfDay` (inclusive); `days` undefined = all. */
export function pointsInWindow(points: readonly TrendPoint[], asOfDay: number, days?: number): TrendPoint[] {
  return points.filter((p) => p.day <= asOfDay && (days === undefined || asOfDay - p.day < days));
}

export const MIN_RATE_POINTS = 4;
export const MIN_RATE_SPAN_DAYS = 14;

export type WeightRate =
  | { ok: true; kgPerWeek: number; spanDays: number; points: number }
  | { ok: false; reason: "points" | "span"; points: number; spanDays: number };

/**
 * How fast the trend moves over these points, kg per week: the least-squares
 * slope of the trend, so one heavy day can't flip it. Needs a few weigh-ins
 * over at least two weeks; otherwise says which is missing.
 */
export function weightRate(points: readonly TrendPoint[]): WeightRate {
  const n = points.length;
  const spanDays = n > 0 ? points[n - 1].day - points[0].day : 0;
  if (n < MIN_RATE_POINTS) return { ok: false, reason: "points", points: n, spanDays };
  if (spanDays < MIN_RATE_SPAN_DAYS) return { ok: false, reason: "span", points: n, spanDays };
  const mx = points.reduce((a, p) => a + p.day, 0) / n;
  const my = points.reduce((a, p) => a + p.trend, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of points) {
    num += (p.day - mx) * (p.trend - my);
    den += (p.day - mx) ** 2;
  }
  return { ok: true, kgPerWeek: den === 0 ? 0 : (num / den) * 7, spanDays, points: n };
}
