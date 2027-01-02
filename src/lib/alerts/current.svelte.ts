import { Capacitor } from "@capacitor/core";
import { trainingState } from "../state.svelte";
import { buildAlerts, type HomeAlert } from "./alerts";

/**
 * The alerts as of a day, from the app's state: what Home's Alerts card and Settings → Sync & backup (housekeeping)
 * both show. `tripConflicts` come from Home's data (sessions planned on a trip's days).
 */
export function currentAlerts(asOf: Date, tripConflicts: { tripName: string; dates: string; count: number }[] = []): HomeAlert[] {
  return buildAlerts({
    asOf,
    workouts: trainingState.workouts,
    dailyMetrics: trainingState.dailyMetrics,
    painLogs: trainingState.painLogs,
    painIssues: trainingState.painIssues,
    lastBackupAt: trainingState.lastBackupAt,
    wearableDataEndsOn: trainingState.dailyMetrics.filter((m) => m.source === "garmin").reduce<string | undefined>((latest, m) => (!latest || m.date > latest ? m.date : latest), undefined),
    wearableActivitiesEndOn: trainingState.externalActivities.filter((a) => a.source === "garmin").reduce<string | undefined>((latest, a) => (!latest || a.date > latest ? a.date.slice(0, 10) : latest), undefined),
    noAutoBackup: !Capacitor.isNativePlatform(),
    enabled: {
      recovery: trainingState.homeDetails["alerts.recovery"],
      pain: trainingState.homeDetails["alerts.pain"],
      missingData: trainingState.homeDetails["alerts.missingData"],
      // Example data must never be exported as a backup.
      backup: trainingState.homeDetails["alerts.backup"] && !trainingState.demoActive,
      tripConflict: trainingState.homeDetails["alerts.tripConflict"],
      wearableImport: trainingState.homeDetails["alerts.wearableImport"] && !trainingState.demoActive,
    },
    tripConflicts,
    config: {
      restDays: trainingState.tunable("alerts.restDays"),
      backupDays: trainingState.tunable("alerts.backupDays"),
      wearableDays: trainingState.tunable("alerts.wearableDays"),
      acwrHighRisk: trainingState.acwrZones.highRisk,
    },
  });
}
