import { describe, it, expect } from "vitest";
import type { HabitDef, HabitEntry } from "../types";
import { activeHabits, groupHabits, isDone, progress, dayScore, valueText, tapValue, adherence, cleanHabit, valuesOnDay, habitGroups, OTHER_GROUP } from "./habits";

const h = (over: Partial<HabitDef> & { id: string }): HabitDef => ({ name: over.id, kind: "check", order: 0, ...over });
const e = (habitId: string, date: string, value: number): HabitEntry => ({ id: `${habitId}:${date}`, habitId, date, value });

describe("activeHabits / groupHabits", () => {
  const defs = [
    h({ id: "water", kind: "count", order: 3 }),
    h({ id: "creatine", order: 1, group: "Supplements" }),
    h({ id: "old", order: 0, archived: true, group: "Supplements" }),
    h({ id: "protein", kind: "amount", order: 2, group: "Food" }),
    h({ id: "vitd", order: 4, group: "supplements " }),
  ];
  it("drops archived habits and sorts by order", () => {
    expect(activeHabits(defs).map((d) => d.id)).toEqual(["creatine", "protein", "water", "vitd"]);
  });
  it("groups case-insensitively in order of first habit, with ungrouped last as Other", () => {
    const g = groupHabits(defs);
    expect(g.map((x) => x.group)).toEqual(["Supplements", "Food", OTHER_GROUP]);
    expect(g[0].habits.map((d) => d.id)).toEqual(["creatine", "vitd"]);
  });
  it("lists used groups", () => {
    expect(habitGroups(defs)).toEqual(["Supplements", "Food", "supplements"]);
  });
});

describe("isDone / progress", () => {
  it("check: 1 is done", () => {
    const d = h({ id: "c" });
    expect(isDone(d, undefined)).toBe(false);
    expect(isDone(d, 1)).toBe(true);
    expect(progress(d, 1)).toBe(1);
  });
  it("count/amount: reaches the target", () => {
    const d = h({ id: "w", kind: "count", target: 8 });
    expect(isDone(d, 7)).toBe(false);
    expect(isDone(d, 8)).toBe(true);
    expect(progress(d, 4)).toBe(0.5);
    expect(progress(d, 12)).toBe(1);
    expect(isDone(d, 7, 6)).toBe(true);
  });
  it("without a target, anything logged is done", () => {
    const d = h({ id: "p", kind: "amount" });
    expect(isDone(d, undefined)).toBe(false);
    expect(isDone(d, 50)).toBe(true);
  });
  it("a cap is kept until exceeded; nothing logged is 0", () => {
    const d = h({ id: "beer", kind: "count", target: 1, direction: "atMost" });
    expect(isDone(d, undefined)).toBe(true);
    expect(isDone(d, 1)).toBe(true);
    expect(isDone(d, 2)).toBe(false);
    expect(progress(d, 2)).toBe(0);
  });
  it("a scale has no done", () => {
    const d = h({ id: "energy", kind: "scale" });
    expect(isDone(d, 4)).toBeUndefined();
    expect(progress(d, 4)).toBeCloseTo(0.8);
  });
});

describe("dayScore", () => {
  it("counts active non-scale habits, using the day's target", () => {
    const defs = [h({ id: "a" }), h({ id: "w", kind: "count", target: 8 }), h({ id: "s", kind: "scale" }), h({ id: "x", archived: true })];
    const vals = valuesOnDay([e("a", "2026-11-30", 1), e("w", "2026-11-30", 6), e("a", "2026-11-29", 1)], "2026-11-30");
    expect(dayScore(defs, vals)).toEqual({ done: 1, total: 2 });
    expect(dayScore(defs, vals, (d) => (d.id === "w" ? 6 : d.target))).toEqual({ done: 2, total: 2 });
  });
});

describe("valueText / tapValue", () => {
  it("words", () => {
    expect(valueText(h({ id: "c" }), 1)).toBe("Done");
    expect(valueText(h({ id: "w", kind: "count", target: 8, unit: "glasses" }), 3)).toBe("3/8 glasses");
    expect(valueText(h({ id: "p", kind: "amount", unit: "g" }), 140.25)).toBe("140.3 g");
    expect(valueText(h({ id: "p", kind: "amount", unit: "g" }), undefined)).toBe("—");
    expect(valueText(h({ id: "s", kind: "scale" }), 4)).toBe("4/5");
    const beer = h({ id: "b", kind: "count", unit: "drinks", target: 1, direction: "atMost" });
    expect(valueText(beer, undefined)).toBe("max 1 drinks");
    expect(valueText(beer, 2)).toBe("2 drinks (max 1)");
  });
  it("taps: check toggles, count adds, scale cycles then clears, amount stays", () => {
    expect(tapValue(h({ id: "c" }), undefined)).toBe(1);
    expect(tapValue(h({ id: "c" }), 1)).toBeUndefined();
    expect(tapValue(h({ id: "w", kind: "count" }), 2)).toBe(3);
    expect(tapValue(h({ id: "s", kind: "scale" }), undefined)).toBe(1);
    expect(tapValue(h({ id: "s", kind: "scale" }), 5)).toBeUndefined();
    expect(tapValue(h({ id: "p", kind: "amount" }), 10)).toBe(10);
  });
});

describe("adherence", () => {
  it("counts from the range start or the first entry, whichever is later", () => {
    const defs = [h({ id: "c" }), h({ id: "w", kind: "count", target: 2 }), h({ id: "s", kind: "scale" }), h({ id: "never" })];
    const entries = [
      e("c", "2026-11-01", 1), e("c", "2026-11-03", 1),
      e("w", "2026-11-02", 2), e("w", "2026-11-03", 1),
      e("s", "2026-11-02", 3), e("s", "2026-11-03", 4),
      e("c", "2026-12-01", 1),
    ];
    const a = adherence(defs, entries, "2026-11-01", "2026-11-04");
    expect(a.find((x) => x.habitId === "c")).toMatchObject({ days: 4, kept: 2 });
    expect(a.find((x) => x.habitId === "w")).toMatchObject({ days: 3, kept: 1, averageValue: 1.5 });
    expect(a.find((x) => x.habitId === "s")).toMatchObject({ days: 3, kept: 0, average: 3.5 });
    expect(a.find((x) => x.habitId === "never")).toMatchObject({ days: 0, kept: 0 });
  });
});

describe("cleanHabit", () => {
  it("needs a name and keeps only what the kind takes", () => {
    expect(cleanHabit({ id: "x", name: "  " }, 0)).toEqual({ error: "A habit needs a name." });
    expect(cleanHabit({ id: "x", name: " Creatine  5g ", kind: "check", unit: "g", target: 5, direction: "atMost" }, 3)).toEqual({ id: "x", name: "Creatine 5g", kind: "check", order: 3 });
    expect(cleanHabit({ id: "y", name: "Water", kind: "count", unit: " glasses ", target: 8, group: " Food " }, 1)).toEqual({ id: "y", name: "Water", kind: "count", unit: "glasses", target: 8, order: 1, group: "Food" });
    expect(cleanHabit({ id: "z", name: "Beer", kind: "count", target: 1, direction: "atMost" }, 0)).toMatchObject({ direction: "atMost" });
  });
  it("refuses a negative target and reads an unknown kind as yes/no", () => {
    expect(cleanHabit({ id: "x", name: "P", kind: "amount", target: -1 }, 0)).toEqual({ error: "The target must be a number, 0 or more." });
    expect(cleanHabit({ id: "x", name: "P", kind: "weird" as any }, 0)).toMatchObject({ kind: "check" });
  });
});
