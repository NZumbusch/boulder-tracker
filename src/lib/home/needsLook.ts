import type { HomeAlert } from "../alerts/alerts";
import { splitAlerts } from "../alerts/split";

/** Home shows at most this many; the rest wait behind "N more". */
export const NEEDS_LOOK_MAX = 3;

export type LookItem =
  | { kind: "alert"; id: string; alert: HomeAlert }
  /** The weekly check-in with the AI coach is due (`lib/home/checkin`). */
  | { kind: "review"; id: "review" }
  /** All the housekeeping as one row; it lives in Settings → Sync & backup. */
  | { kind: "housekeeping"; id: "housekeeping"; text: string };

/**
 * What Home's Needs a look shows, most pressing first: warnings and cautions, then the weekly review when it is due,
 * then plain notes, and the housekeeping last.
 */
export function needsLook(alerts: readonly HomeAlert[], reviewDue: boolean): { shown: LookItem[]; all: LookItem[]; more: number } {
  const { signals, housekeeping } = splitAlerts(alerts);
  const row = (alert: HomeAlert): LookItem => ({ kind: "alert", id: alert.id, alert });
  const all: LookItem[] = [
    ...signals.filter((a) => a.severity !== "info").map(row),
    ...(reviewDue ? [{ kind: "review", id: "review" } as const] : []),
    ...signals.filter((a) => a.severity === "info").map(row),
    ...(housekeeping.length ? [{ kind: "housekeeping", id: "housekeeping", text: housekeeping.length === 1 ? housekeeping[0].text : `${housekeeping.length} things` } as const] : []),
  ];
  const shown = all.slice(0, NEEDS_LOOK_MAX);
  return { shown, all, more: all.length - shown.length };
}
