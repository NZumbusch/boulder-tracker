import { describe, it, expect } from "vitest";
import type { DailyMetricEntry, PainLog, Workout } from "../types";
import { buildAlerts, type AlertInputs } from "./alerts";

const asOf = new Date("2026-09-23T12:00:00Z");
const all = { recovery: true, pain: true, missingData: true, backup: true };
const done = (date: string, extra: Partial<Workout> = {}) =>
  ({ id: date, status: "completed", date, weekId: "2026-W39", loadFactor: 100, exercises: [], fingers: 5, systemic: 5, ...extra }) as Workout;
const input = (over: Partial<AlertInputs>): AlertInputs => ({ asOf, workouts: [], dailyMetrics: [], painLogs: [], lastBackupAt: "2026-09-20T00:00:00Z", enabled: all, ...over });

describe("buildAlerts", () => {
  it("is empty when nothing is wrong", () => {
    expect(buildAlerts(input({}))).toEqual([]);
  });

  it("flags an ongoing run of training days without rest", () => {
    const run = ["2026-09-17", "2026-09-18", "2026-09-19", "2026-09-20", "2026-09-21", "2026-09-22"].map((d) => done(d));
    const alerts = buildAlerts(input({ workouts: run }));
    expect(alerts[0]).toMatchObject({ severity: "risk", text: "6 consecutive training days without a rest day" });
  });

  it("says which week a load spike belongs to", () => {
    // W37 light, W38 doubled with worse sleep; asOf is in W39, so the spike is last week's.
    const workouts = [done("2026-09-08", { weekId: "2026-W37", loadFactor: 10 }), done("2026-09-15", { weekId: "2026-W38", loadFactor: 20 })];
    const dailyMetrics: DailyMetricEntry[] = [
      { id: "m1", metricId: "sleep-score", date: "2026-09-08", value: 80 },
      { id: "m2", metricId: "sleep-score", date: "2026-09-15", value: 60 },
    ];
    const spike = buildAlerts(input({ workouts, dailyMetrics })).find((a) => a.id === "recovery-2026-W38");
    expect(spike?.text).toMatch(/^Last week \(.+\): load spiked 100% on the week before while readiness declined/);
    expect(spike?.text).not.toMatch(/week-over-week/);
  });

  it("ignores an old streak", () => {
    const run = ["2026-08-01", "2026-08-02", "2026-08-03", "2026-08-04", "2026-08-05", "2026-08-06"].map((d) => done(d));
    expect(buildAlerts(input({ workouts: run }))).toEqual([]);
  });

  it("lists open pain issues that still matter, worst first, until they're closed", () => {
    const pain: PainLog[] = [
      { id: "p1", date: "2026-09-21", weekId: "2026-W38", bodyPart: "Left ring finger", severity: 4, issueId: "a" },
      { id: "p2", date: "2026-09-23", weekId: "2026-W39", bodyPart: "Elbow", severity: 7, issueId: "b" },
      { id: "p3", date: "2026-09-01", weekId: "2026-W36", bodyPart: "Shoulder", severity: 8, issueId: "c" },
      { id: "p4", date: "2026-09-22", weekId: "2026-W39", bodyPart: "Knee", severity: 2, issueId: "d" },
    ];
    const issues = [
      { id: "a", bodyPart: "Left ring finger", startDate: "2026-09-21" },
      { id: "b", bodyPart: "Elbow", startDate: "2026-09-23" },
      { id: "c", bodyPart: "Shoulder", startDate: "2026-09-01", endDate: "2026-09-10" },
      { id: "d", bodyPart: "Knee", startDate: "2026-09-22" },
    ];
    const alerts = buildAlerts(input({ painLogs: pain, painIssues: issues }));
    expect(alerts.map((a) => a.text)).toEqual(["Elbow 7/10, new (checked today)", "Left ring finger 4/10, new (checked 2 days ago)"]);
    expect(alerts[0]).toMatchObject({ severity: "risk", painIssueId: "b" });
  });

  it("keeps a worsening issue even at low severity", () => {
    const pain: PainLog[] = [
      { id: "p1", date: "2026-09-20", weekId: "w", bodyPart: "Knee", severity: 1, issueId: "d" },
      { id: "p2", date: "2026-09-22", weekId: "w", bodyPart: "Knee", severity: 2, issueId: "d", trend: "worse" },
    ];
    const alerts = buildAlerts(input({ painLogs: pain, painIssues: [{ id: "d", bodyPart: "Knee", startDate: "2026-09-20" }] }));
    expect(alerts[0]).toMatchObject({ severity: "risk", text: "Knee 2/10, getting worse (checked yesterday)" });
  });

  it("flags a tracked metric gone quiet, but not one never tracked", () => {
    const metrics: DailyMetricEntry[] = [
      { id: "m1", metricId: "hrv", date: "2026-09-15", value: 60 },
      { id: "m2", metricId: "hrv", date: "2026-09-20", value: 0 }, // not a reading
    ];
    expect(buildAlerts(input({ dailyMetrics: metrics })).map((a) => a.text)).toEqual(["No HRV logged in 8 days"]);
  });

  it("flags metrics an import brings once per source, not once per metric (2.13)", () => {
    const metrics: DailyMetricEntry[] = [
      { id: "m1", metricId: "hrv", date: "2026-09-15", value: 60, source: "garmin" },
      { id: "m2", metricId: "rhr", date: "2026-09-17", value: 50, source: "garmin" },
      { id: "m3", metricId: "sleep-score", date: "2026-09-16", value: 80, source: "garmin" },
    ];
    const alerts = buildAlerts(input({ dailyMetrics: metrics }));
    expect(alerts).toEqual([{ id: "gap-source-garmin", severity: "info", text: "Garmin data is 6 days old", openImport: true }]);
  });

  it("keeps the alert per metric for one typed by hand beside an imported one", () => {
    const metrics: DailyMetricEntry[] = [
      { id: "m1", metricId: "hrv", date: "2026-09-15", value: 60, source: "health-connect" },
      { id: "m2", metricId: "rhr", date: "2026-09-14", value: 50 },
    ];
    expect(buildAlerts(input({ dailyMetrics: metrics })).map((a) => a.text)).toEqual(["No resting heart rate logged in 9 days", "Health Connect data is 8 days old"]);
  });

  it("nudges to rate a recent session without fatigue ratings", () => {
    const alerts = buildAlerts(input({ workouts: [done("2026-09-22", { id: "w1", notes: "Board", fingers: undefined, systemic: undefined })] }));
    expect(alerts).toEqual([{ id: "unrated-w1", severity: "info", text: 'Rate how "Board" felt', rateWorkoutId: "w1" }]);
  });

  it("flags an old backup, and a missing one only once there's data to lose", () => {
    expect(buildAlerts(input({ lastBackupAt: "2026-09-01T00:00:00Z" }))[0].text).toBe("Last backup 22 days ago");
    expect(buildAlerts(input({ lastBackupAt: undefined }))).toEqual([]);
    const many = Array.from({ length: 10 }, (_, i) => done(`2026-07-${String(i + 10).padStart(2, "0")}`));
    expect(buildAlerts(input({ lastBackupAt: undefined, workouts: many })).map((a) => a.id)).toContain("backup");
  });

  describe("on a device with no automatic backup (web, iPhone)", () => {
    const some = (n: number) => Array.from({ length: n }, (_, i) => done(`2026-07-${String(i + 10).padStart(2, "0")}`));
    const web = { noAutoBackup: true };

    it("asks sooner, after 3 sessions, and offers to save one", () => {
      expect(buildAlerts(input({ ...web, lastBackupAt: undefined, workouts: some(2) }))).toEqual([]);
      const [alert] = buildAlerts(input({ ...web, lastBackupAt: undefined, workouts: some(3) }));
      expect(alert).toMatchObject({ id: "backup", exportBackup: true });
      expect(alert.text).toMatch(/erase/);
    });

    it("keeps the usual interval for an old backup, but tappable", () => {
      const [alert] = buildAlerts(input({ ...web, lastBackupAt: "2026-09-01T00:00:00Z" }));
      expect(alert).toMatchObject({ id: "backup", exportBackup: true });
      expect(alert.text).toMatch(/22 days ago/);
    });

    it("leaves the Android wording and threshold as they were", () => {
      expect(buildAlerts(input({ lastBackupAt: undefined, workouts: some(3) }))).toEqual([]);
      expect(buildAlerts(input({ lastBackupAt: "2026-09-01T00:00:00Z" }))[0]).not.toHaveProperty("exportBackup");
    });
  });

  it("flags sessions still planned during a trip", () => {
    const alerts = buildAlerts(input({ tripConflicts: [{ tripName: "Font", dates: "Oct 5 – 12", count: 2 }, { tripName: "Day", dates: "Oct 20", count: 0 }], enabled: { ...all, tripConflict: true } }));
    expect(alerts).toEqual([{ id: "trip-Font", severity: "caution", text: "2 sessions still planned during Font (Oct 5 – 12)" }]);
  });

  it("uses the configured rest-day count and backup interval, where 0 turns the reminder off", () => {
    const five = ["2026-09-18", "2026-09-19", "2026-09-20", "2026-09-21", "2026-09-22"].map((d) => done(d));
    expect(buildAlerts(input({ workouts: five }))).toEqual([]);
    expect(buildAlerts(input({ workouts: five, config: { restDays: 5 } }))[0].text).toBe("5 consecutive training days without a rest day");
    expect(buildAlerts(input({ lastBackupAt: "2026-09-01T00:00:00Z", config: { backupDays: 30 } }))).toEqual([]);
    expect(buildAlerts(input({ lastBackupAt: "2026-01-01T00:00:00Z", config: { backupDays: 0 } }))).toEqual([]);
  });

  it("respects each toggle", () => {
    const off = { recovery: false, pain: false, missingData: false, backup: false };
    expect(buildAlerts(input({ enabled: off, lastBackupAt: "2026-01-01T00:00:00Z" }))).toEqual([]);
  });
});

describe("Garmin import reminder", () => {
  const asOf = new Date(2026, 9, 24, 12);
  const base = { asOf, workouts: [], dailyMetrics: [], painLogs: [], enabled: { recovery: false, pain: false, missingData: false, backup: false, wearableImport: true } };

  it("says when the newest Garmin value is older than the limit, and offers the import", () => {
    const a = buildAlerts({ ...base, wearableDataEndsOn: "2026-08-01" }).find((x) => x.id === "wearable-import");
    expect(a?.text).toMatch(/ends 84 days ago/);
    expect(a?.openImport).toBe(true);
  });
  it("stays quiet when recent, without Garmin data, switched off, or with 0 days", () => {
    expect(buildAlerts({ ...base, wearableDataEndsOn: "2026-10-20" })).toEqual([]);
    expect(buildAlerts({ ...base })).toEqual([]);
    expect(buildAlerts({ ...base, wearableDataEndsOn: "2026-01-01", enabled: { ...base.enabled, wearableImport: false } })).toEqual([]);
    expect(buildAlerts({ ...base, wearableDataEndsOn: "2026-01-01", config: { wearableDays: 0 } })).toEqual([]);
  });
  it("says when Garmin activities stop weeks before the rest of the Garmin data, and offers the import", () => {
    const a = buildAlerts({ ...base, wearableDataEndsOn: "2026-10-20", wearableActivitiesEndOn: "2026-08-31" }).find((x) => x.id === "wearable-activities");
    expect(a?.text).toMatch(/stop on Aug 31(, \d{4})?, your other Garmin data runs to Oct 20/);
    expect(a?.openImport).toBe(true);
  });
  it("stays quiet about activities within two weeks of the rest, without either date, or switched off", () => {
    expect(buildAlerts({ ...base, wearableDataEndsOn: "2026-10-20", wearableActivitiesEndOn: "2026-10-07" })).toEqual([]);
    expect(buildAlerts({ ...base, wearableDataEndsOn: "2026-10-20" })).toEqual([]);
    expect(buildAlerts({ ...base, wearableDataEndsOn: "2026-10-20", wearableActivitiesEndOn: "2026-06-01", enabled: { ...base.enabled, wearableImport: false } })).toEqual([]);
  });
});
