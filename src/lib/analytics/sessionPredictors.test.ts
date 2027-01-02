import { describe, expect, it } from "vitest";
import type { DailyMetricEntry, ExerciseSlot, Workout } from "../types";
import { ReadingsModel } from "./daily/readingsModel";
import { correlationP, describeFinding, plainFinding, MIN_SESSIONS, predictBestSessions, sessionPerformances, spearman } from "./sessionPredictors";

const DAY0 = Math.floor(Date.UTC(2026, 0, 5) / 86400000);
const iso = (d: number) => new Date(d * 86400000).toISOString().slice(0, 10);

/** A logged hangboard-style slot with the heaviest set at `kg`. */
const slot = (kg: number): ExerciseSlot => ({ typeId: "hang", logged: { weight: kg, reps: 5, sets: 1 } } as unknown as ExerciseSlot);
const session = (i: number, kg: number): Workout => ({ id: `w${i}`, status: "completed", date: iso(DAY0 + i * 2), weekId: "2026-W01", loadFactor: 0, exercises: [slot(kg)] }) as Workout;

describe("spearman and its p-value", () => {
  it("is +1 for a rising pair, -1 for a falling one, and undefined when a side is flat", () => {
    expect(spearman([1, 2, 3, 4], [10, 20, 30, 40])).toBeCloseTo(1);
    expect(spearman([1, 2, 3, 4], [40, 30, 20, 10])).toBeCloseTo(-1);
    expect(spearman([1, 1, 1, 1], [1, 2, 3, 4])).toBeUndefined();
  });
  it("handles ties by average rank", () => {
    expect(spearman([1, 2, 2, 3], [1, 2, 3, 4])).toBeGreaterThan(0.9);
  });
  it("calls a strong correlation on many pairs unlikely by chance, and a weak one on few not", () => {
    expect(correlationP(0.6, 30)).toBeLessThan(0.01);
    expect(correlationP(0.2, 12)).toBeGreaterThan(0.4);
    expect(correlationP(0.5, 3)).toBe(1);
  });
});

describe("sessionPerformances", () => {
  it("judges a session against the median of the previous ones, from the fifth on", () => {
    const ws = [60, 60, 60, 60, 66, 54].map((kg, i) => session(i, kg));
    const p = sessionPerformances(ws, new Date(iso(DAY0 + 100)));
    expect(p.map((x) => x.workoutId)).toEqual(["w4", "w5"]);
    expect(p[0].perf).toBeCloseTo(0.1);
    expect(p[1].perf).toBeCloseTo(54 / 60 - 1 /* usual of the last six = 60 */, 1);
  });
  it("is empty without enough history", () => {
    expect(sessionPerformances([60, 60, 60].map((kg, i) => session(i, kg)), new Date(iso(DAY0 + 100)))).toEqual([]);
  });
});

describe("predictBestSessions", () => {
  // Thirty sessions; the weight is 5 % up when the night before scored 85+, 5 % down when it scored 50.
  const N = 30;
  const sleepAt = (i: number) => (i % 3 === 0 ? 50 : i % 3 === 1 ? 70 : 88);
  const workouts = Array.from({ length: N }, (_, i) => session(i, 60 * (sleepAt(i) >= 85 ? 1.05 : sleepAt(i) <= 55 ? 0.95 : 1)));
  const metrics = (valueAt: (i: number) => number, metricId = "sleep-score"): DailyMetricEntry[] =>
    Array.from({ length: N }, (_, i) => ({ id: `${metricId}${i}`, metricId, date: iso(DAY0 + i * 2), value: valueAt(i) }));

  it("finds the sleep score that goes with the better sessions, and says how sure it is", () => {
    const r = predictBestSessions(workouts, new ReadingsModel(metrics(sleepAt)), workouts, new Date(iso(DAY0 + 200)));
    expect(r.sessions).toBeGreaterThanOrEqual(MIN_SESSIONS);
    const f = r.findings.find((x) => x.id === "sleep-score")!;
    expect(f).toBeTruthy();
    expect(f.rho).toBeGreaterThan(0.5);
    expect(f.confidence).toBe("clear");
    expect(f.high.perf).toBeGreaterThan(f.low.perf);
    expect(describeFinding(f)).toMatch(/high last night's sleep score/);
    // The card's sentence: plain, no signs (2.17).
    expect(plainFinding(f)).toMatch(/^Sessions went about \d+% better after a good sleep score than after a poor sleep score - \d+ sessions, a fairly clear pattern\.$/);
  });

  it("words the card's sentence plainly: no signs, no −0, the better side first (2.17)", () => {
    const base = { label: "HRV against your baseline", unit: "%", n: 18, p: 0.1, confidence: "hint" as const };
    const low = plainFinding({ ...base, id: "hrv", rho: -0.4, high: { perf: -0.004, typical: 8 }, low: { perf: 0.05, typical: -6 } });
    expect(low).toBe("Sessions went about 5% better after a night of low HRV than after a night of high HRV - 18 sessions, so only a hint.");
    expect(low).not.toMatch(/[−+]/);
    const same = plainFinding({ ...base, id: "steps", rho: 0.3, high: { perf: 0.002, typical: 1 }, low: { perf: -0.001, typical: 0 } });
    expect(same).toBe("Sessions went about the same after a day with many steps as after a day with few steps - 18 sessions, so only a hint.");
    expect(describeFinding({ ...base, id: "hrv", rho: -0.4, high: { perf: -0.004, typical: 8 }, low: { perf: 0.05, typical: -6 } })).not.toMatch(/−0 %/);
  });

  it("reports nothing for a predictor that does not vary with the sessions, and says nothing with too few sessions", () => {
    const flat = predictBestSessions(workouts, new ReadingsModel(metrics(() => 80)), workouts, new Date(iso(DAY0 + 200)));
    expect(flat.findings.find((x) => x.id === "sleep-score")).toBeUndefined();
    const few = predictBestSessions(workouts.slice(0, 8), new ReadingsModel(metrics(sleepAt)), workouts, new Date(iso(DAY0 + 200)));
    expect(few.findings).toEqual([]);
  });
});
