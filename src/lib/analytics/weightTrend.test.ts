import { describe, it, expect } from "vitest";
import { weightTrend, weightRate, pointsInWindow, TREND_ALPHA } from "./weightTrend";
import { toUtcDayIndex } from "../dateUtils";

const iso = (day: number) => new Date(Date.UTC(2026, 0, 1 + day)).toISOString().slice(0, 10);

describe("weightTrend", () => {
  it("is empty for no weigh-ins and skips non-readings", () => {
    expect(weightTrend([])).toEqual([]);
    expect(weightTrend([{ date: iso(0), value: 0 }, { date: iso(1), value: NaN }])).toEqual([]);
  });

  it("starts at the first weigh-in and smooths towards later ones", () => {
    const t = weightTrend([{ date: iso(0), value: 70 }, { date: iso(1), value: 72 }]);
    expect(t[0].trend).toBe(70);
    expect(t[1].trend).toBeCloseTo(70 + TREND_ALPHA * 2);
    expect(t[1].raw).toBe(72);
  });

  it("averages two weigh-ins on one day and sorts by day", () => {
    const t = weightTrend([{ date: iso(2), value: 71 }, { date: iso(0), value: 70 }, { date: iso(0), value: 72 }]);
    expect(t.map((p) => p.date)).toEqual([iso(0), iso(2)]);
    expect(t[0].raw).toBe(71);
  });

  it("fills a gap day by day, so sparse and daily logging of the same line agree", () => {
    const daily = weightTrend(Array.from({ length: 11 }, (_, d) => ({ date: iso(d), value: 70 + d * 0.1 })));
    const sparse = weightTrend([{ date: iso(0), value: 70 }, { date: iso(10), value: 71 }]);
    expect(sparse[1].trend).toBeCloseTo(daily[10].trend, 6);
  });

  it("damps a single heavy day", () => {
    const t = weightTrend([...Array.from({ length: 10 }, (_, d) => ({ date: iso(d), value: 70 })), { date: iso(10), value: 72 }]);
    expect(t[10].trend).toBeLessThan(70.3);
  });
});

describe("weightRate", () => {
  it("needs enough weigh-ins and enough span", () => {
    const few = weightTrend([0, 20, 40].map((d) => ({ date: iso(d), value: 70 })));
    expect(weightRate(few)).toMatchObject({ ok: false, reason: "points" });
    const short = weightTrend([0, 1, 2, 3, 4].map((d) => ({ date: iso(d), value: 70 })));
    expect(weightRate(short)).toMatchObject({ ok: false, reason: "span" });
  });

  it("reads a steady gain as kg per week, despite daily noise", () => {
    // +0.25 kg/week underneath, +-0.8 kg alternating noise, 120 days of daily weigh-ins.
    const pts = weightTrend(Array.from({ length: 120 }, (_, d) => ({ date: iso(d), value: 70 + (0.25 / 7) * d + (d % 2 ? 0.8 : -0.8) })));
    const last = pts[pts.length - 1].day;
    const r = weightRate(pointsInWindow(pts, last, 28));
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.kgPerWeek).toBeCloseTo(0.25, 1);
  });

  it("is flat for a flat weight", () => {
    const pts = weightTrend(Array.from({ length: 30 }, (_, d) => ({ date: iso(d), value: 70 })));
    const r = weightRate(pts);
    expect(r.ok && r.kgPerWeek).toBe(0);
  });
});

describe("pointsInWindow", () => {
  it("keeps the last n days up to the given day, or all", () => {
    const pts = weightTrend([0, 10, 20, 30].map((d) => ({ date: iso(d), value: 70 })));
    const asOf = toUtcDayIndex(iso(30));
    expect(pointsInWindow(pts, asOf, 21).map((p) => p.date)).toEqual([iso(10), iso(20), iso(30)]);
    expect(pointsInWindow(pts, asOf).length).toBe(4);
    expect(pointsInWindow(pts, toUtcDayIndex(iso(15))).length).toBe(2);
  });
});
