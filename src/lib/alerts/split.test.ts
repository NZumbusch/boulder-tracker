import { describe, expect, it } from "vitest";
import { isHousekeeping, shownAlertCount, splitAlerts } from "./split";

describe("housekeeping alerts (2.15)", () => {
  it("are backups, quiet data and stale imports; rating a session and health signals are not", () => {
    for (const id of ["backup", "wearable-import", "wearable-activities", "gap-hrv", "gap-source-garmin"]) expect(isHousekeeping({ id })).toBe(true);
    for (const id of ["unrated-w1", "pain-a", "recovery", "trip-x"]) expect(isHousekeeping({ id })).toBe(false);
  });
  it("count as one row on Home", () => {
    const split = splitAlerts([{ id: "pain-a" }, { id: "backup" }, { id: "gap-hrv" }, { id: "unrated-w" }]);
    expect(split.signals.map((a) => a.id)).toEqual(["pain-a", "unrated-w"]);
    expect(split.housekeeping.map((a) => a.id)).toEqual(["backup", "gap-hrv"]);
    expect(shownAlertCount(split)).toBe(3);
    expect(shownAlertCount(splitAlerts([{ id: "backup" }]))).toBe(1);
    expect(shownAlertCount(splitAlerts([]))).toBe(0);
  });
});
