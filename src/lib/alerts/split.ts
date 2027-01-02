import type { HomeAlert } from "./alerts";

/**
 * Housekeeping (a backup to make, data gone quiet, an import to refresh) is not about training or health: it lives in
 * Settings → Data & connections → Sync & backup, and Home shows it as one row (§2.9 of docs/ux-overhaul-plan.md).
 * A session to rate stays on Home: it is about training.
 */
export function isHousekeeping(alert: Pick<HomeAlert, "id">): boolean {
  return alert.id === "backup" || alert.id.startsWith("wearable-") || alert.id.startsWith("gap-");
}

export function splitAlerts<A extends Pick<HomeAlert, "id">>(alerts: readonly A[]): { signals: A[]; housekeeping: A[] } {
  return { signals: alerts.filter((a) => !isHousekeeping(a)), housekeeping: alerts.filter(isHousekeeping) };
}

/** Home's Alerts count: the rows it shows - each signal, and one row for all the housekeeping. */
export function shownAlertCount(split: { signals: readonly unknown[]; housekeeping: readonly unknown[] }): number {
  return split.signals.length + (split.housekeeping.length > 0 ? 1 : 0);
}
