import { describe, it, expect } from "vitest";
import type { Workout, DailyMetricEntry } from "../types";
import {
  MAX_PAIN_PENALTY,
  computeFatigueDecay,
  fatigueReading,
  computeHrvBaseline,
  hrvBaselineAt,
  hrvReadings,
  computeReadiness,
  READINESS_GOOD_THRESHOLD,
  READINESS_CAUTION_THRESHOLD,
  MAX_FATIGUE_PENALTY,
  MAX_ACWR_PENALTY,
  MAX_SLEEP_PENALTY,
  MAX_HRV_PENALTY,
  SLEEP_SCORE_LOW_THRESHOLD,
  DEFAULT_READINESS_CONFIG,
  lastSeenReadings,
} from "./readiness";
import { ACWR_HIGH_RISK_RATIO, type RollingAcwrResult } from "./loadAnalytics";
import { formatDay } from "../format";

function makeWorkout(overrides: Partial<Workout>): Workout {
  return {
    id: "w",
    status: "planned",
    date: null,
    weekId: "2026-W01",
    loadFactor: 0,
    exercises: [],
    ...overrides,
  };
}

const asOf = new Date(Date.UTC(2026, 2, 28)); // 2026-03-28

describe("computeFatigueDecay", () => {
  it("no workouts -> every axis undefined, zero coverage", () => {
    const r = computeFatigueDecay([], asOf);
    expect(r).toEqual({
      fingers: undefined,
      arms: undefined,
      core: undefined,
      systemic: undefined,
      coverage: { total: 0, fingers: 0, arms: 0, core: 0, systemic: 0 },
    });
  });

  it("ignores planned workouts", () => {
    const r = computeFatigueDecay([makeWorkout({ status: "planned", date: "2026-03-28", fingers: 9 })], asOf);
    expect(r.fingers).toBeUndefined();
    expect(r.coverage.total).toBe(0);
  });

  it("a single completed workout today carries full weight - axis value equals its raw value", () => {
    const r = computeFatigueDecay(
      [makeWorkout({ status: "completed", date: "2026-03-28", fingers: 8, core: 4 })],
      asOf,
    );
    expect(r.fingers).toBeCloseTo(8, 10);
    expect(r.core).toBeCloseTo(4, 10);
    expect(r.arms).toBeUndefined();
    expect(r.systemic).toBeUndefined();
    expect(r.coverage).toEqual({ total: 1, fingers: 1, arms: 0, core: 1, systemic: 0 });
  });

  it("sessions add up, each faded by the half-life (3 days by default)", () => {
    // 2 today + 8 three days ago (one half-life -> 4) = 6.
    const workouts = [
      makeWorkout({ status: "completed", date: "2026-03-28", systemic: 2 }),
      makeWorkout({ status: "completed", date: "2026-03-25", systemic: 8 }),
    ];
    const r = computeFatigueDecay(workouts, asOf, { stacking: "sum" });
    expect(r.systemic).toBeCloseTo(2 + 4, 10);
  });

  it("rest brings it down: one session rated 8 halves after one half-life and is near zero after ten days", () => {
    const one = [makeWorkout({ status: "completed", date: "2026-03-25", systemic: 8 })];
    expect(computeFatigueDecay(one, asOf).systemic).toBeCloseTo(4, 10);
    const old = [makeWorkout({ status: "completed", date: "2026-03-18", systemic: 8 })];
    expect(computeFatigueDecay(old, asOf).systemic!).toBeLessThan(1);
  });

  it("fingers fade by their own, longer half-life (4 days by default); a plain number sets one half-life for all", () => {
    const w = [makeWorkout({ status: "completed", date: "2026-03-24", fingers: 8, arms: 8 })];
    const r = computeFatigueDecay(w, asOf);
    expect(r.fingers).toBeCloseTo(4, 10);
    expect(r.arms).toBeCloseTo(8 * Math.pow(0.5, 4 / 3), 10);
    expect(computeFatigueDecay(w, asOf, { fingerHalfLifeDays: 2 }).fingers).toBeCloseTo(2, 10);
    expect(computeFatigueDecay(w, asOf, 4).arms).toBeCloseTo(4, 10);
  });

  it("an axis missing on some workouts adds nothing to it, and isn't imputed", () => {
    const workouts = [
      makeWorkout({ status: "completed", date: "2026-03-28", fingers: 3, arms: 3 }),
      // No `arms` - e.g. a pre-arms-slider historical workout.
      makeWorkout({ status: "completed", date: "2026-03-28", fingers: 2 }),
    ];
    const r = computeFatigueDecay(workouts, asOf, { stacking: "sum" });
    expect(r.arms).toBeCloseTo(3, 10);
    expect(r.fingers).toBeCloseTo(5, 10);
    expect(r.coverage).toEqual({ total: 2, fingers: 2, arms: 1, core: 0, systemic: 0 });
  });

  it("respects a custom half-life (a plain number is the half-life)", () => {
    const workouts = [makeWorkout({ status: "completed", date: "2026-03-27", fingers: 4 })];
    expect(computeFatigueDecay(workouts, asOf, 1).fingers).toBeCloseTo(2, 10);
    expect(computeFatigueDecay(workouts, asOf, { halfLifeDays: 1, fingerHalfLifeDays: 1 }).fingers).toBeCloseTo(2, 10);
  });

  it("clamps a workout dated after asOf to full weight rather than a >1 weight", () => {
    const workouts = [makeWorkout({ status: "completed", date: "2026-04-05", fingers: 6 })];
    const r = computeFatigueDecay(workouts, asOf);
    expect(r.fingers).toBeCloseTo(6, 10);
  });

  it("adding plainly without softening, stacked sessions are capped at 10", () => {
    const workouts = ["2026-03-26", "2026-03-27", "2026-03-28"].map((date) => makeWorkout({ status: "completed", date, fingers: 7 }));
    expect(computeFatigueDecay(workouts, asOf, { stacking: "sum" }).fingers).toBe(10);
  });

  it("by default two medium sessions on one day read 7.5, not 10, and a lone session reads its rating", () => {
    const day = (n: number) => Array.from({ length: n }, () => makeWorkout({ status: "completed", date: "2026-03-28", fingers: 5 }));
    expect(computeFatigueDecay(day(1), asOf).fingers).toBeCloseTo(5, 10);
    expect(computeFatigueDecay(day(2), asOf).fingers).toBeCloseTo(7.5, 10);
    expect(computeFatigueDecay(day(3), asOf).fingers!).toBeLessThan(10);
  });

  it("the capacity combination is never below the highest single session and never reaches 10", () => {
    const w = [makeWorkout({ status: "completed", date: "2026-03-28", fingers: 9 }), makeWorkout({ status: "completed", date: "2026-03-28", fingers: 9 })];
    const v = computeFatigueDecay(w, asOf).fingers!;
    expect(v).toBeGreaterThan(9);
    expect(v).toBeLessThan(10);
  });

  it("with softening, stacked sessions approach 10 without reaching it, and more fatigue still reads higher", () => {
    const days = (n: number) => Array.from({ length: n }, (_, i) => makeWorkout({ status: "completed", date: `2026-03-${28 - i}`, fingers: 7 }));
    const two = computeFatigueDecay(days(2), asOf, { soften: true, stacking: "sum" }).fingers!;
    const three = computeFatigueDecay(days(3), asOf, { soften: true, stacking: "sum" }).fingers!;
    expect(two).toBeLessThan(10);
    expect(three).toBeLessThan(10);
    expect(three).toBeGreaterThan(two);
  });
});

describe("fatigueReading", () => {
  it("leaves readings up to the knee exactly as they are", () => {
    expect(fatigueReading(5, { soften: true, softKnee: 6 })).toBe(5);
    expect(fatigueReading(6, { soften: true, softKnee: 6 })).toBe(6);
  });

  it("bends smoothly above the knee: continuous, rising, and below 10", () => {
    const m = { soften: true, softKnee: 6 };
    expect(fatigueReading(6.0001, m)).toBeCloseTo(6, 3);
    expect(fatigueReading(8, m)).toBeGreaterThan(7);
    expect(fatigueReading(8, m)).toBeLessThan(8);
    expect(fatigueReading(30, m)).toBeLessThan(10);
    expect(fatigueReading(30, m)).toBeGreaterThan(fatigueReading(15, m));
  });

  it("never goes below zero", () => {
    expect(fatigueReading(0)).toBe(0);
    expect(fatigueReading(-3)).toBe(0);
  });
});

describe("computeHrvBaseline", () => {
  it("no hrv entries -> undefined", () => {
    expect(computeHrvBaseline([], asOf)).toBeUndefined();
  });

  it("averages hrv entries within the trailing 14-day window (default)", () => {
    const entries: DailyMetricEntry[] = [
      { id: "1", metricId: "hrv", date: "2026-03-28", value: 60 },
      { id: "2", metricId: "hrv", date: "2026-03-20", value: 40 },
    ];
    expect(computeHrvBaseline(entries, asOf)).toBeCloseTo(50, 10);
  });

  it("excludes entries older than the window and entries for other metrics", () => {
    const entries: DailyMetricEntry[] = [
      { id: "1", metricId: "hrv", date: "2026-03-28", value: 60 },
      { id: "1b", metricId: "hrv", date: "2026-03-26", value: 60 },
      { id: "1c", metricId: "hrv", date: "2026-03-24", value: 60 },
      { id: "2", metricId: "hrv", date: "2026-03-01", value: 999 }, // >14 days back
      { id: "3", metricId: "sleep-score", date: "2026-03-28", value: 1 },
    ];
    expect(computeHrvBaseline(entries, asOf)).toBeCloseTo(60, 10);
  });

  it("after a break, uses the last readings before it rather than today's alone", () => {
    const before = Array.from({ length: 20 }, (_, i) => ({ id: `b${i}`, metricId: "hrv", date: `2026-01-${String(i + 1).padStart(2, "0")}`, value: 70 }));
    const back: DailyMetricEntry = { id: "t", metricId: "hrv", date: "2026-03-28", value: 56 };
    // The last 14 readings: 13 old at 70, today at 56.
    expect(computeHrvBaseline([...before, back], asOf)).toBeCloseTo((13 * 70 + 56) / 14, 6);
  });

  it("ignores zero entries (a dead tracker, not an HRV of 0)", () => {
    const entries: DailyMetricEntry[] = [
      { id: "1", metricId: "hrv", date: "2026-03-28", value: 0 },
      { id: "2", metricId: "hrv", date: "2026-03-27", value: 0 },
      { id: "3", metricId: "hrv", date: "2026-03-20", value: 60 },
    ];
    expect(computeHrvBaseline(entries, asOf)).toBeCloseTo(60, 10);
  });

  it("is undefined when every entry in the window is zero", () => {
    const entries: DailyMetricEntry[] = [{ id: "1", metricId: "hrv", date: "2026-03-28", value: 0 }];
    expect(computeHrvBaseline(entries, asOf)).toBeUndefined();
  });

  it("respects a custom window", () => {
    const entries: DailyMetricEntry[] = [
      { id: "1", metricId: "hrv", date: "2026-03-28", value: 60 }, // today (offset 0)
      { id: "2", metricId: "hrv", date: "2026-03-27", value: 40 }, // yesterday (offset 1)
    ];
    expect(computeHrvBaseline(entries, asOf, 2)).toBeCloseTo(50, 10); // both offsets < 2
    expect(computeHrvBaseline(entries, asOf, 1)).toBeCloseTo(60, 10); // only offset 0 < 1
  });
});

describe("computeReadiness", () => {
  const sufficientAcwr = (ratio: number | undefined): RollingAcwrResult => ({
    acuteLoad: 0,
    chronicLoad: 0,
    ratio,
    daysCovered: 28,
    sufficient: true,
    activeWeeks: 4,
  });
  const insufficientAcwr = (ratio: number | undefined): RollingAcwrResult => ({
    acuteLoad: 0,
    chronicLoad: 0,
    ratio,
    daysCovered: 5,
    sufficient: false,
    activeWeeks: 0,
  });

  it("no inputs at all -> undefined score, neutral status, nothing marked as used", () => {
    const r = computeReadiness({ fatigue: {}, acwr: insufficientAcwr(undefined) });
    expect(r.score).toBeUndefined();
    expect(r.status).toBe("neutral");
    expect(r.inputsUsed).toEqual({ fatigue: false, acwr: false, sleep: false, hrv: false, pain: false });
  });

  it("fatigue-only, low fatigue -> near-max score, good status, only fatigue marked used", () => {
    const r = computeReadiness({
      fatigue: { fingers: 1, core: 1, systemic: 1 },
      acwr: insufficientAcwr(undefined),
    });
    expect(r.score).toBeCloseTo(100, 10); // (1-1)/9 * penalty = 0
    expect(r.status).toBe("good");
    expect(r.inputsUsed).toEqual({ fatigue: true, acwr: false, sleep: false, hrv: false, pain: false });
  });

  it("fatigue-only, max fatigue -> score reduced by exactly MAX_FATIGUE_PENALTY", () => {
    const r = computeReadiness({
      fatigue: { fingers: 10, core: 10, systemic: 10 },
      acwr: insufficientAcwr(undefined),
    });
    expect(r.score).toBeCloseTo(100 - MAX_FATIGUE_PENALTY, 10);
  });

  it("an insufficient ACWR window is never used, even when a ratio value is present", () => {
    const r = computeReadiness({ fatigue: {}, acwr: insufficientAcwr(5) });
    expect(r.inputsUsed.acwr).toBe(false);
    expect(r.score).toBeUndefined(); // no input was usable at all
  });

  it("a sufficient, high ACWR ratio costs up to MAX_ACWR_PENALTY, capped at the high-risk ratio", () => {
    const atThreshold = computeReadiness({ fatigue: {}, acwr: sufficientAcwr(ACWR_HIGH_RISK_RATIO) });
    expect(atThreshold.score).toBeCloseTo(100 - MAX_ACWR_PENALTY, 10);

    const wellAbove = computeReadiness({ fatigue: {}, acwr: sufficientAcwr(ACWR_HIGH_RISK_RATIO * 3) });
    expect(wellAbove.score).toBeCloseTo(100 - MAX_ACWR_PENALTY, 10); // still capped, not worse
  });

  it("a sufficient ACWR ratio at or below 1 costs nothing", () => {
    const r = computeReadiness({ fatigue: {}, acwr: sufficientAcwr(0.7) });
    expect(r.score).toBeCloseTo(100, 10);
  });

  it("sleep below the low threshold costs points proportionally; at/above it costs nothing", () => {
    const low = computeReadiness({ fatigue: {}, acwr: insufficientAcwr(undefined), sleep: 0 });
    expect(low.score).toBeCloseTo(100 - MAX_SLEEP_PENALTY, 10);

    const atThreshold = computeReadiness({ fatigue: {}, acwr: insufficientAcwr(undefined), sleep: SLEEP_SCORE_LOW_THRESHOLD });
    expect(atThreshold.score).toBeCloseTo(100, 10);

    const high = computeReadiness({ fatigue: {}, acwr: insufficientAcwr(undefined), sleep: 95 });
    expect(high.score).toBeCloseTo(100, 10);
    expect(high.inputsUsed.sleep).toBe(true);
  });

  it("an HRV dip below the 14-day baseline costs points, scaling to the full penalty at a 100% dip; HRV at/above baseline costs nothing", () => {
    const fullDip = computeReadiness({ fatigue: {}, acwr: insufficientAcwr(undefined), hrv: 0, hrvBaseline: 60 }); // 100% dip
    expect(fullDip.score).toBeCloseTo(100 - MAX_HRV_PENALTY, 10);

    // 50% dip: clamp((0.5 - 0.1) / (1 - 0.1), 0, 1) * MAX_HRV_PENALTY = (0.4/0.9) * MAX_HRV_PENALTY.
    const partialDip = computeReadiness({ fatigue: {}, acwr: insufficientAcwr(undefined), hrv: 30, hrvBaseline: 60 });
    expect(partialDip.score).toBeCloseTo(100 - (0.4 / 0.9) * MAX_HRV_PENALTY, 10);

    const atBaseline = computeReadiness({ fatigue: {}, acwr: insufficientAcwr(undefined), hrv: 60, hrvBaseline: 60 });
    expect(atBaseline.score).toBeCloseTo(100, 10);

    const aboveBaseline = computeReadiness({ fatigue: {}, acwr: insufficientAcwr(undefined), hrv: 70, hrvBaseline: 60 });
    expect(aboveBaseline.score).toBeCloseTo(100, 10);
  });

  it("hrv without a baseline (not enough history) is not used", () => {
    const r = computeReadiness({ fatigue: {}, acwr: insufficientAcwr(undefined), hrv: 30 });
    expect(r.inputsUsed.hrv).toBe(false);
  });

  it("never scores below 0 or above 100 even when every penalty stacks", () => {
    const worst = computeReadiness({
      fatigue: { fingers: 10, core: 10, systemic: 10 },
      acwr: sufficientAcwr(10),
      sleep: 0,
      hrv: 1,
      hrvBaseline: 100,
    });
    expect(worst.score).toBeGreaterThanOrEqual(0);
    expect(worst.score).toBeLessThanOrEqual(100);
  });

  it("status buckets follow the score thresholds", () => {
    expect(computeReadiness({ fatigue: { fingers: 1, core: 1, systemic: 1 }, acwr: insufficientAcwr(undefined) }).status).toBe("good");

    const cautionScore = 100 - (READINESS_GOOD_THRESHOLD - READINESS_CAUTION_THRESHOLD - 1);
    // Sanity: thresholds are ordered sensibly.
    expect(READINESS_GOOD_THRESHOLD).toBeGreaterThan(READINESS_CAUTION_THRESHOLD);
    expect(cautionScore).toBeGreaterThan(0);
  });

  it("confidence names what's missing when only fatigue is available", () => {
    const r = computeReadiness({ fatigue: { fingers: 3, core: 3, systemic: 3 }, acwr: insufficientAcwr(undefined) });
    expect(r.confidence.toLowerCase()).toContain("fatigue");
    expect(r.confidence.toLowerCase()).toContain("hrv");
  });

  it("advice describes state, not an instruction - never issues a directive like 'rest' or 'avoid'", () => {
    const r = computeReadiness({
      fatigue: { fingers: 10, core: 10, systemic: 10 },
      acwr: sufficientAcwr(3),
    });
    expect(r.advice.toLowerCase()).not.toMatch(/\b(avoid|do not|don't|must|should|rest today)\b/);
  });

  it("advice falls back to a steady-state message when nothing stands out", () => {
    const r = computeReadiness({ fatigue: { fingers: 3, core: 3, systemic: 3 }, acwr: sufficientAcwr(1) });
    expect(r.advice.length).toBeGreaterThan(0);
  });
});

describe("computeReadiness penalties (the breakdown behind the score)", () => {
  const acwr = (ratio: number): RollingAcwrResult => ({ acuteLoad: 0, chronicLoad: 0, ratio, daysCovered: 28, sufficient: true, activeWeeks: 4 });

  it("reports what each input took off, and they add up to 100 - score", () => {
    const r = computeReadiness({
      fatigue: { fingers: 7, core: 3, systemic: 6 },
      acwr: acwr(1.25),
      sleep: 45,
      hrv: 45,
      hrvBaseline: 60,
    });
    const { fatigue, acwr: load, sleep, hrv } = r.penalties;
    expect(fatigue).toBeGreaterThan(0);
    expect(load).toBeGreaterThan(0);
    expect(sleep).toBeGreaterThan(0);
    expect(hrv).toBeGreaterThan(0);
    expect(100 - (fatigue + load + sleep + hrv)).toBeCloseTo(r.score!, 10);
  });

  it("is zero for inputs that were missing or cost nothing", () => {
    const r = computeReadiness({ fatigue: {}, acwr: acwr(0.9), sleep: 85 });
    expect(r.penalties).toEqual({ fatigue: 0, acwr: 0, sleep: 0, hrv: 0, pain: 0, area: 0 });
  });
});

describe("computeReadiness with a custom config", () => {
  const acwr = (ratio: number): RollingAcwrResult => ({ acuteLoad: 0, chronicLoad: 0, ratio, daysCovered: 28, sufficient: true, activeWeeks: 4 });
  const base = { fatigue: { fingers: 6, core: 4, systemic: 6 }, acwr: acwr(1.3), sleep: 55, hrv: 50, hrvBaseline: 60 };

  it("leaves out inputs that are switched off", () => {
    const r = computeReadiness(base, { ...DEFAULT_READINESS_CONFIG, use: { fatigue: true, acwr: false, sleep: false, hrv: false, pain: false } });
    expect(r.inputsUsed).toEqual({ fatigue: true, acwr: false, sleep: false, hrv: false, pain: false });
    expect(r.penalties.acwr + r.penalties.sleep + r.penalties.hrv).toBe(0);
  });

  it("uses the configured low-sleep score and HRV dip", () => {
    const strict = computeReadiness(base, { ...DEFAULT_READINESS_CONFIG, sleepLow: 50, hrvDip: 0.2 });
    expect(strict.penalties.sleep).toBe(0); // 55 is above a low of 50
    expect(strict.penalties.hrv).toBe(0); // a 17% dip is inside a 20% allowance
    expect(computeReadiness(base).penalties.sleep).toBeGreaterThan(0);
  });

  it("scales the load penalty to the configured high-risk ratio", () => {
    const lenient = computeReadiness(base, { ...DEFAULT_READINESS_CONFIG, acwrHighRisk: 2 });
    expect(lenient.penalties.acwr).toBeLessThan(computeReadiness(base).penalties.acwr);
  });
});

describe("sleep duration (Health Connect) when there's no sleep score", () => {
  const acwr = { acuteLoad: 0, chronicLoad: 0, ratio: undefined, sufficient: false, activeWeeks: 0 } as never;

  it("costs nothing at or above the short-sleep line, the full sleep penalty three hours under it", () => {
    expect(computeReadiness({ fatigue: {}, acwr, sleepHours: 7.5 }).penalties.sleep).toBe(0);
    expect(computeReadiness({ fatigue: {}, acwr, sleepHours: 5.5 }).penalties.sleep).toBeCloseTo(MAX_SLEEP_PENALTY / 2);
    expect(computeReadiness({ fatigue: {}, acwr, sleepHours: 3 }).penalties.sleep).toBe(MAX_SLEEP_PENALTY);
  });

  it("counts as the sleep input and says the night was short", () => {
    const r = computeReadiness({ fatigue: {}, acwr, sleepHours: 5.5 });
    expect(r.inputsUsed.sleep).toBe(true);
    expect(r.advice.toLowerCase()).toContain("sleep was short (5.5 h)");
  });

  it("a sleep score, when there is one, is used instead", () => {
    const r = computeReadiness({ fatigue: {}, acwr, sleep: 80, sleepHours: 4 });
    expect(r.penalties.sleep).toBe(0);
  });
});

describe("naps boost sleep duration", () => {
  const acwr = { acuteLoad: 0, chronicLoad: 0, ratio: undefined, sufficient: false, activeWeeks: 0 } as never;

  it("add to the night's hours", () => {
    const night = computeReadiness({ fatigue: {}, acwr, sleepHours: 5.5 });
    const napped = computeReadiness({ fatigue: {}, acwr, sleepHours: 5.5, napHours: 1 });
    expect(napped.penalties.sleep).toBeCloseTo(MAX_SLEEP_PENALTY / 6);
    expect(napped.penalties.sleep).toBeLessThan(night.penalties.sleep);
    expect(napped.advice.toLowerCase()).toContain("sleep was short (6.5 h with naps)");
  });

  it("don't count without a night to add to, or when there's a sleep score", () => {
    expect(computeReadiness({ fatigue: {}, acwr, napHours: 1 }).inputsUsed.sleep).toBe(false);
    expect(computeReadiness({ fatigue: {}, acwr, sleep: 50, napHours: 3 }).penalties.sleep)
      .toBe(computeReadiness({ fatigue: {}, acwr, sleep: 50 }).penalties.sleep);
  });
});

describe("computeReadiness - open pain", () => {
  const acwr = { ratio: 1, sufficient: true } as unknown as RollingAcwrResult;
  it("costs nothing at 1/10 and the maximum at 10/10, and names it in the advice", () => {
    expect(computeReadiness({ fatigue: {}, acwr, pain: { level: 1, label: "Left elbow" } }).penalties.pain).toBe(0);
    const bad = computeReadiness({ fatigue: {}, acwr, pain: { level: 10, label: "Left elbow" } });
    expect(bad.penalties.pain).toBe(MAX_PAIN_PENALTY);
    expect(bad.inputsUsed.pain).toBe(true);
    expect(bad.advice).toContain("left elbow is still at 10/10");
  });
  it("is left out with nothing open, and when switched off", () => {
    expect(computeReadiness({ fatigue: {}, acwr }).inputsUsed.pain).toBe(false);
    const off = computeReadiness({ fatigue: {}, acwr, pain: { level: 8, label: "Knee" } }, { ...DEFAULT_READINESS_CONFIG, use: { ...DEFAULT_READINESS_CONFIG.use, pain: false } });
    expect(off.penalties.pain).toBe(0);
  });
});

describe("the advice names only the fatigue that is rated", () => {
  it("says whole-body, not fingers, when only systemic fatigue exists (imported activities)", () => {
    const high = computeReadiness({ fatigue: { systemic: 8 }, acwr: { acuteLoad: 0, chronicLoad: 0, ratio: undefined, daysCovered: 0, sufficient: false, activeWeeks: 0 } });
    expect(high.advice).toMatch(/whole-body fatigue is elevated/i);
    expect(high.advice).not.toContain("fingers");
    const full = computeReadiness({ fatigue: { fingers: 8, core: 8, systemic: 8 }, acwr: { acuteLoad: 0, chronicLoad: 0, ratio: undefined, daysCovered: 0, sufficient: false, activeWeeks: 0 } });
    expect(full.advice).toMatch(/finger and whole-body fatigue are elevated/i);
  });
});

describe("hrvBaselineAt (the indexed baseline the recovery chart uses)", () => {
  it("gives exactly what computeHrvBaseline gives, for every day, with gaps and a break", () => {
    const base = Date.UTC(2026, 0, 1);
    const iso = (d: number) => new Date(base + d * 86400000).toISOString().slice(0, 10);
    const entries: DailyMetricEntry[] = [];
    for (let d = 0; d < 200; d++) {
      // A gap from day 60 to 120 (a break), scattered missing days elsewhere, and a zero that is not a reading.
      if (d >= 60 && d < 120) continue;
      if (d % 7 === 3) continue;
      entries.push({ id: `h${d}`, metricId: "hrv", date: iso(d), value: d === 10 ? 0 : 60 + ((d * 7) % 25) });
      entries.push({ id: `r${d}`, metricId: "rhr", date: iso(d), value: 50 });
    }
    const readings = hrvReadings(entries);
    for (let d = 0; d < 220; d++) {
      const asOf = new Date(base + d * 86400000 + 12 * 3600000);
      expect(hrvBaselineAt(readings, Math.floor((base + d * 86400000) / 86400000)), `day ${d}`).toBe(computeHrvBaseline(entries, asOf));
    }
  });
});

describe("computeFatigueDecay coverage", () => {
  it("counts only your own sessions in the coverage note, while imported activities still add fatigue", async () => {
    const { computeFatigueDecay } = await import("./readiness");
    const asOf = new Date("2026-03-10T12:00:00.000Z");
    const w = (id: string, extra: object) => ({ id, status: "completed", date: "2026-03-09T10:00:00.000Z", weekId: "2026-W11", loadFactor: 100, exercises: [], ...extra }) as never;
    const r = computeFatigueDecay([w("a", { arms: 6, systemic: 5 }), w("b", { systemic: 4 }), w("ext:1", { systemic: 3 }), w("ext:2", { systemic: 3 })], asOf);
    expect(r.coverage.total).toBe(2);
    expect(r.coverage.arms).toBe(1);
    expect(r.coverage.systemic).toBe(2);
    const onlyImported = computeFatigueDecay([w("ext:1", { systemic: 3 })], asOf);
    expect(onlyImported.systemic).toBeGreaterThan(0);
    expect(onlyImported.coverage.total).toBe(0);
  });
});

describe("one tired area", () => {
  const base = { acwr: { acuteLoad: 0, chronicLoad: 0, ratio: undefined, daysCovered: 0, sufficient: false, activeWeeks: 0 } };
  it("is named in the advice while the score stays, by default", async () => {
    const { computeReadiness, DEFAULT_READINESS_CONFIG } = await import("./readiness");
    const calm = computeReadiness({ ...base, fatigue: { fingers: 4.9, arms: 5, core: 3.8, systemic: 5.8 } }, DEFAULT_READINESS_CONFIG);
    const tired = computeReadiness({ ...base, fatigue: { fingers: 4.9, arms: 7.1, core: 3.8, systemic: 5.8 } }, DEFAULT_READINESS_CONFIG);
    expect(tired.advice).toBe("Arms (7.1) are still tired: go easy on pulling.");
    expect(computeReadiness({ ...base, fatigue: { core: 8 } }, DEFAULT_READINESS_CONFIG).advice).toMatch(/^Core \(8\.0\) is still tired/);
    expect(tired.score).toBe(calm.score);
    expect(tired.penalties.area).toBe(0);
  });

  it("names several, most tired first", async () => {
    const { computeReadiness, DEFAULT_READINESS_CONFIG } = await import("./readiness");
    const r = computeReadiness({ ...base, fatigue: { fingers: 7.5, arms: 8.2, core: 1, systemic: 2 } }, DEFAULT_READINESS_CONFIG);
    expect(r.advice).toMatch(/^Arms \(8\.2\) and fingers \(7\.5\) are still tired: go easy on pulling, go easy on hangs and crimps/);
  });

  it("lowers the score too when the setting is on", async () => {
    const { computeReadiness, DEFAULT_READINESS_CONFIG, MAX_AREA_PENALTY } = await import("./readiness");
    const fatigue = { fingers: 4.9, arms: 7.1, core: 3.8, systemic: 5.8 };
    const off = computeReadiness({ ...base, fatigue }, DEFAULT_READINESS_CONFIG);
    const on = computeReadiness({ ...base, fatigue }, { ...DEFAULT_READINESS_CONFIG, tiredArea: true });
    expect(on.penalties.area).toBeCloseTo(((7.1 - 5) / 5) * MAX_AREA_PENALTY);
    expect(on.score!).toBeCloseTo(off.score! - on.penalties.area);
    const maxed = computeReadiness({ ...base, fatigue: { ...fatigue, arms: 10 } }, { ...DEFAULT_READINESS_CONFIG, tiredArea: true });
    expect(maxed.penalties.area).toBe(MAX_AREA_PENALTY);
  });
});

describe("readiness copy (stage 1.5)", () => {
  const fatigue = { fingers: 5, core: 5, systemic: 5 };
  const sufficientAcwr = (ratio: number): RollingAcwrResult => ({ acuteLoad: 0, chronicLoad: 0, ratio, daysCovered: 28, sufficient: true, activeWeeks: 4 });

  it("says since when a reading is missing, apart from one it never had", () => {
    const stale = computeReadiness({ fatigue, acwr: sufficientAcwr(1), lastSeen: { sleep: "2026-12-28", hrv: "2026-12-28" } });
    expect(stale.confidence).toBe(`Fatigue, load ratio only - no sleep or HRV since ${formatDay("2026-12-28", { weekday: "short" })}.`);
    const never = computeReadiness({ fatigue, acwr: sufficientAcwr(1) });
    expect(never.confidence).toBe("Fatigue, load ratio only - no sleep, HRV yet.");
    const both = computeReadiness({ fatigue, acwr: sufficientAcwr(1), lastSeen: { hrv: "2026-12-30" } });
    expect(both.confidence).toBe(`Fatigue, load ratio only - no HRV since ${formatDay("2026-12-30", { weekday: "short" })}; no sleep yet.`);
  });

  it("calls a reading today without 14 days behind it no baseline yet", () => {
    const r = computeReadiness({ fatigue, acwr: sufficientAcwr(1), hrv: 60, lastSeen: { hrv: "2027-01-02" } });
    expect(r.confidence).toContain("no sleep, HRV baseline yet");
  });

  it("leads with what cost the most: moderate fatigue before a load that cost nothing", () => {
    const r = computeReadiness({ fatigue, acwr: sufficientAcwr(0.5) });
    expect(r.penalties.fatigue).toBeGreaterThan(10);
    expect(r.penalties.acwr).toBe(0);
    expect(r.advice).toMatch(/^Fatigue from recent sessions is moderate \(5\.0\/10\); the last week was well below your usual load\.$/);
  });

  it("finds the last sleep and HRV day on or before today", () => {
    const m = (metricId: string, date: string, value = 70) => ({ id: metricId + date, metricId, date, value }) as DailyMetricEntry;
    const seen = lastSeenReadings([m("sleep-score", "2026-12-20"), m("sleep-duration", "2026-12-28", 7.5), m("hrv", "2026-12-27"), m("hrv", "2027-01-05"), m("sleep-score", "2026-12-30", 0)], "2027-01-02");
    expect(seen).toEqual({ sleep: "2026-12-28", hrv: "2026-12-27" });
  });
});
