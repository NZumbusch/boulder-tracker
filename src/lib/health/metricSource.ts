import type { DailyMetricEntry } from "../types";
import { loggedMetrics } from "../analytics/metricValues";

/**
 * Where a daily metric comes from (2.13 of docs/ux-overhaul-plan.md): the import that brought its newest reading, when
 * one did. A metric with a source is not asked for by hand ("+ Log today"): Home says where it comes from and when it
 * was last read, and offers the import; a stale one is one alert per source, not one per metric.
 */
export type MetricSource = NonNullable<DailyMetricEntry["source"]>;

export const SOURCE_NAME: Record<MetricSource, string> = { garmin: "Garmin", "health-connect": "Health Connect" };

/** The source of a metric's newest reading on or before `asOfIso` (YYYY-MM-DD) and that reading's day; none when typed by hand. */
export function metricSourceOf(entries: readonly DailyMetricEntry[], metricId: string, asOfIso: string): { source: MetricSource; last: string } | undefined {
  let newest: DailyMetricEntry | undefined;
  for (const e of loggedMetrics(entries as DailyMetricEntry[])) {
    if (e.metricId !== metricId || e.date > asOfIso) continue;
    if (!newest || e.date > newest.date) newest = e;
  }
  return newest?.source ? { source: newest.source, last: newest.date } : undefined;
}
