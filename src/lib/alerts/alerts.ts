import type { DailyMetricEntry, PainIssue, PainLog, Workout } from "../types";
import { groupLogsIntoIssues, issueState, checkInsFor, STATUS_LABELS } from "../pain/issues";
import { decrementWeekId, getWeekId, toUtcDayIndex } from "../dateUtils";
import { calculateAcwrForWeeks, correlatePainWithLoadSpikes, findRecoveryWarnings } from "../analytics/loadAnalytics";
import { loggedMetrics } from "../analytics/metricValues";
import { formatDay, formatWeekRange } from "../format";
import { metricSourceOf, SOURCE_NAME, type MetricSource } from "../health/metricSource";

export type AlertSeverity = "risk" | "caution" | "info";

export interface HomeAlert {
  /** Stable per alert, for keyed rendering. */
  id: string;
  severity: AlertSeverity;
  text: string;
  /** A completed session the alert is about, when tapping it should open that session's fatigue rating. */
  rateWorkoutId?: string;
  /** A pain issue the alert is about - tapping opens it. */
  painIssueId?: string;
  /** Tapping saves a backup file (the web build, which has no automatic backup). */
  exportBackup?: boolean;
  /** Tapping opens the import page (Settings -> Data & connections -> Import activities). */
  openImport?: boolean;
}

export interface AlertInputs {
  asOf: Date;
  workouts: Workout[];
  dailyMetrics: DailyMetricEntry[];
  painLogs: PainLog[];
  /** Pain issues; without them the entries are grouped here. */
  painIssues?: PainIssue[];
  /** ISO timestamp of the last successful backup export, if any. */
  lastBackupAt?: string;
  /** This device never backs up by itself (web, iPhone): remind sooner, and make the reminder do the export. */
  noAutoBackup?: boolean;
  /** The latest day a Garmin import brought values for (`source: "garmin"`), when there are any. */
  wearableDataEndsOn?: string;
  /** The latest day of an activity that same Garmin import brought (`ExternalActivity.source === "garmin"`). */
  wearableActivitiesEndOn?: string;
  /** Upcoming or current trips with sessions still planned on their days (see `sessionsDuringTrip`). */
  tripConflicts?: { tripName: string; dates: string; count: number }[];
  enabled: { recovery: boolean; pain: boolean; missingData: boolean; backup: boolean; tripConflict?: boolean; wearableImport?: boolean };
  /** Settings -> Training model / Layout; each falls back to this module's default. */
  config?: { restDays?: number; backupDays?: number; acwrHighRisk?: number; wearableDays?: number };
}

/** A metric normally logged is flagged once it has gone this many days without a reading. */
export const METRIC_GAP_DAYS = 5;
/** ...but only if it was logged at some point in this many days - otherwise it isn't something tracked. */
const METRIC_TRACKED_WINDOW_DAYS = 30;
/** Completed sessions this recent without fatigue ratings get a nudge. */
const UNRATED_SESSION_DAYS = 3;
/** A Garmin import whose newest value is older than this is flagged (0 = never). */
export const WEARABLE_STALE_DAYS = 60;
/** Garmin activities ending this many days before the rest of the Garmin data are flagged: the export or import missed them. */
export const WEARABLE_ACTIVITY_GAP_DAYS = 14;
/** A backup older than this is flagged. */
export const BACKUP_STALE_DAYS = 14;
/** With no backup at all, stay quiet until there's this much to lose. */
const BACKUP_MIN_SESSIONS = 10;
/** Without automatic backups, or a browser that may erase its data, there's less to lose before it's worth asking. */
const BACKUP_MIN_SESSIONS_NO_AUTO = 3;
/** How many weeks back the load-spike check looks (it needs a previous week to compare against). */
const RECOVERY_LOOKBACK_WEEKS = 6;

const METRIC_NAMES: Record<string, string> = { "sleep-score": "sleep score", hrv: "HRV", rhr: "resting heart rate" };

function daysAgo(isoDate: string, asOf: Date): number {
  return toUtcDayIndex(asOf.toISOString()) - toUtcDayIndex(isoDate);
}

/**
 * The things on Home worth knowing before training today, most serious
 * first. Every source is an existing analysis (`findRecoveryWarnings`,
 * `correlatePainWithLoadSpikes`) narrowed to what's current - an old
 * warning belongs in Analytics, not here. Empty when nothing's wrong.
 */
export function buildAlerts(input: AlertInputs): HomeAlert[] {
  const { asOf, workouts, dailyMetrics, painLogs, enabled } = input;
  const alerts: HomeAlert[] = [];
  const currentWeekId = getWeekId(asOf);
  const weekIds: string[] = [currentWeekId];
  for (let i = 1; i < RECOVERY_LOOKBACK_WEEKS; i++) weekIds.unshift(decrementWeekId(weekIds[0]));
  const previousWeekId = weekIds[weekIds.length - 2];

  if (enabled.recovery) {
    for (const warning of findRecoveryWarnings(workouts, dailyMetrics, weekIds, input.config?.restDays)) {
      const isWeek = /^\d{4}-W\d{2}$/.test(warning.date);
      const current = isWeek ? warning.date === currentWeekId || warning.date === previousWeekId : daysAgo(warning.date, asOf) <= 1;
      if (!current) continue;
      // A week's warning says which week it means: it can sit above a recap of another week ("Down 72%").
      const text = isWeek
        ? `${warning.date === currentWeekId ? "This week" : "Last week"} (${formatWeekRange(warning.date)}): ${warning.reason.charAt(0).toLowerCase()}${warning.reason.slice(1)}`
        : warning.reason;
      alerts.push({ id: `recovery-${warning.date}`, severity: "risk", text });
    }
  }

  // Open pain issues that still matter: at 3/10 or more, or getting worse
  // - the worst first. An issue stays here until it's closed, not just for
  // a week after its last entry.
  if (enabled.pain) {
    const { issues, logs } = input.painIssues ? { issues: input.painIssues, logs: painLogs } : groupLogsIntoIssues(painLogs);
    // The same UTC day `daysAgo` counts from.
    const today = asOf.toISOString().slice(0, 10);
    const open = issues
      .filter((i) => !i.endDate)
      .map((issue) => ({ issue, st: issueState(issue, logs, today), latest: checkInsFor(issue.id, logs).pop() }))
      .filter((x) => x.latest && ((x.st.severity ?? 0) >= 3 || x.st.status === "worse"));
    const nearSpike = new Map(
      correlatePainWithLoadSpikes(open.map((x) => x.latest!), calculateAcwrForWeeks(workouts, weekIds), input.config?.acwrHighRisk).map((c) => [c.painLogId, c.loadSpikeNearby]),
    );
    for (const { issue, st, latest } of open.sort((a, b) => (b.st.severity ?? 0) - (a.st.severity ?? 0))) {
      const ago = daysAgo(latest!.date, asOf);
      const when = ago === 0 ? "checked today" : ago === 1 ? "checked yesterday" : `checked ${ago} days ago`;
      alerts.push({
        id: `pain-${issue.id}`,
        severity: (st.severity ?? 0) >= 6 || st.status === "worse" ? "risk" : "caution",
        text: `${issue.bodyPart} ${st.severity}/10, ${STATUS_LABELS[st.status].toLowerCase()} (${when})${nearSpike.get(latest!.id) ? " - near a load spike" : ""}`,
        painIssueId: issue.id,
      });
    }
  }

  if (enabled.missingData) {
    const readings = loggedMetrics(dailyMetrics);
    // A metric an import brings (its newest reading has a source) goes quiet with its source: one alert per source.
    const sourceGaps = new Map<MetricSource, number>();
    for (const [metricId, name] of Object.entries(METRIC_NAMES)) {
      const days = readings.filter((m) => m.metricId === metricId).map((m) => daysAgo(m.date, asOf)).filter((d) => d >= 0);
      if (days.length === 0) continue;
      const newest = Math.min(...days);
      if (newest >= METRIC_GAP_DAYS && newest <= METRIC_TRACKED_WINDOW_DAYS) {
        const from = metricSourceOf(readings, metricId, asOf.toISOString().slice(0, 10));
        if (from) sourceGaps.set(from.source, Math.min(newest, sourceGaps.get(from.source) ?? Infinity));
        else alerts.push({ id: `gap-${metricId}`, severity: "info", text: `No ${name} logged in ${newest} days` });
      }
    }
    for (const [source, days] of sourceGaps) {
      alerts.push({ id: `gap-source-${source}`, severity: "info", text: `${SOURCE_NAME[source]} data is ${days} days old`, ...(source === "garmin" ? { openImport: true } : {}) });
    }
    for (const w of workouts) {
      if (w.status !== "completed" || !w.date) continue;
      const ago = daysAgo(w.date, asOf);
      if (ago < 0 || ago > UNRATED_SESSION_DAYS) continue;
      if (w.fingers === undefined && w.systemic === undefined) {
        alerts.push({ id: `unrated-${w.id}`, severity: "info", text: `Rate how "${w.notes || "your session"}" felt`, rateWorkoutId: w.id });
      }
    }
  }

  if (enabled.tripConflict) {
    for (const c of input.tripConflicts ?? []) {
      if (c.count === 0) continue;
      alerts.push({
        id: `trip-${c.tripName}`,
        severity: "caution",
        text: `${c.count} session${c.count === 1 ? "" : "s"} still planned during ${c.tripName} (${c.dates})`,
      });
    }
  }

  // Garmin has no live connection, so the data stops where the last export did: say so now and then.
  const wearableDays = input.config?.wearableDays ?? WEARABLE_STALE_DAYS;
  if (enabled.wearableImport && wearableDays > 0 && input.wearableDataEndsOn) {
    const age = daysAgo(input.wearableDataEndsOn, asOf);
    if (age > wearableDays) alerts.push({ id: "wearable-import", severity: "info", text: `Your Garmin data in the app ends ${age} days ago: import a fresh export to bring it up to date`, openImport: true });
  }
  // The same export brings daily values and activities; activities stopping weeks earlier means they were left out
  // (so their load is missing from the load ratio and fatigue), not that nothing was done.
  if (enabled.wearableImport && input.wearableDataEndsOn && input.wearableActivitiesEndOn) {
    const gap = toUtcDayIndex(input.wearableDataEndsOn) - toUtcDayIndex(input.wearableActivitiesEndOn);
    if (gap > WEARABLE_ACTIVITY_GAP_DAYS) {
      const day = (iso: string) => formatDay(iso.slice(0, 10));
      alerts.push({ id: "wearable-activities", severity: "info", text: `Garmin activities stop on ${day(input.wearableActivitiesEndOn)}, your other Garmin data runs to ${day(input.wearableDataEndsOn)}: the export may have left out newer activities, so their load is missing. Import the activities again`, openImport: true });
    }
  }

  const backupDays = input.config?.backupDays ?? BACKUP_STALE_DAYS;
  if (enabled.backup && backupDays > 0) {
    const completedCount = workouts.filter((w) => w.status === "completed").length;
    const manual = input.noAutoBackup ? { exportBackup: true } : {};
    if (!input.lastBackupAt) {
      if (completedCount >= (input.noAutoBackup ? BACKUP_MIN_SESSIONS_NO_AUTO : BACKUP_MIN_SESSIONS)) {
        const text = input.noAutoBackup
          ? "No backup yet. A browser can erase this app's data: save a backup file"
          : "No backup exported from this device yet";
        alerts.push({ id: "backup", severity: "info", text, ...manual });
      }
    } else {
      const age = daysAgo(input.lastBackupAt, asOf);
      if (age > backupDays) alerts.push({ id: "backup", severity: "info", text: `Last backup ${age} days ago${input.noAutoBackup ? ": save a new one" : ""}`, ...manual });
    }
  }

  const rank: Record<AlertSeverity, number> = { risk: 0, caution: 1, info: 2 };
  return alerts.sort((a, b) => rank[a.severity] - rank[b.severity]);
}
