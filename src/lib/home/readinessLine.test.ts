import { describe, it, expect } from "vitest";
import { readinessLine } from "./readinessLine";
import { computeReadiness, type ReadinessInputs } from "../analytics/readiness";

const acwr = { ratio: 1, acuteLoad: 100, chronicLoad: 100, sufficient: true } as ReadinessInputs["acwr"];
const line = (over: Partial<ReadinessInputs>) => readinessLine(computeReadiness({ fatigue: { fingers: 4, arms: 4, core: 4, systemic: 4 }, acwr, sleep: 90, hrv: 60, hrvBaseline: 60, ...over }), "2027-03-20");

describe("readinessLine", () => {
  it("gives the word and the score, then what cost the most", () => {
    const l = line({ fatigue: { fingers: 8, arms: 3, core: 2, systemic: 3 } });
    expect(l.lead).toMatch(/^(Ready|Take care|Rest) \d+$/);
    expect(l.rest).toBe("fingers tired");
  });
  it("names two tired areas in one go", () => {
    expect(line({ fatigue: { fingers: 8, arms: 7.5, core: 2, systemic: 3 } }).rest).toBe("fingers and arms tired");
  });
  it("leads with the same thing as the advice", () => {
    const r = computeReadiness({ fatigue: { fingers: 1, systemic: 1, core: 1 }, acwr, sleepHours: 4, hrv: 60, hrvBaseline: 60 });
    expect(r.advice).toMatch(/^Sleep was short/);
    expect(readinessLine(r, "2027-03-20").rest).toBe("short sleep");
  });
  it("says since when a reading stopped, but not that one never existed", () => {
    const stopped = line({ sleep: undefined, hrv: undefined, hrvBaseline: undefined, lastSeen: { sleep: "2027-03-14", hrv: "2027-03-14" }, fatigue: { fingers: 2, systemic: 2 } });
    expect(stopped.rest).toMatch(/^fresh · no sleep or HRV since .*14/);
    expect(line({ sleep: undefined, hrv: undefined, hrvBaseline: undefined, fatigue: { fingers: 2, systemic: 2 } }).rest).toBe("fresh");
  });
  it("leaves the year out for a recent day and gives it for an old one", () => {
    const at = (day: string) => line({ sleep: undefined, lastSeen: { sleep: day } }).rest;
    expect(at("2026-12-28")).toMatch(/no sleep since \S.*28/);
    expect(at("2026-12-28")).not.toContain("2026");
    expect(at("2026-03-01")).toContain("2026");
  });
  it("adds nothing when nothing stands out", () => {
    const r = line({ fatigue: { fingers: 3.1, systemic: 3.1, core: 3.1 } });
    expect(r.rest).not.toMatch(/undefined|·\s*$/);
  });
  it("says so without a score", () => {
    expect(line({ fatigue: {}, acwr: { ...acwr, sufficient: false, ratio: undefined }, sleep: undefined, hrv: undefined, hrvBaseline: undefined })).toEqual({ lead: "Readiness", rest: "not enough data yet" });
  });
});
