import { describe, expect, it } from "vitest";
import { metricSourceOf } from "./metricSource";
import type { DailyMetricEntry } from "../types";

const e = (metricId: string, date: string, value: number, source?: DailyMetricEntry["source"]): DailyMetricEntry => ({ id: `${metricId}-${date}`, metricId, date, value, ...(source ? { source } : {}) });

describe("metricSourceOf (2.13)", () => {
  it("is the import that brought the newest reading", () => {
    const all = [e("hrv", "2026-12-20", 60), e("hrv", "2026-12-28", 62, "garmin")];
    expect(metricSourceOf(all, "hrv", "2027-01-02")).toEqual({ source: "garmin", last: "2026-12-28" });
  });
  it("is none once the newest reading was typed by hand", () => {
    const all = [e("hrv", "2026-12-20", 60, "garmin"), e("hrv", "2026-12-28", 62)];
    expect(metricSourceOf(all, "hrv", "2027-01-02")).toBeUndefined();
  });
  it("skips non-readings, other metrics and days after asOf", () => {
    const all = [e("hrv", "2026-12-20", 60, "health-connect"), e("hrv", "2026-12-29", 0, "garmin"), e("rhr", "2026-12-30", 50, "garmin"), e("hrv", "2027-01-05", 61, "garmin")];
    expect(metricSourceOf(all, "hrv", "2027-01-02")).toEqual({ source: "health-connect", last: "2026-12-20" });
    expect(metricSourceOf([], "hrv", "2027-01-02")).toBeUndefined();
  });
});
