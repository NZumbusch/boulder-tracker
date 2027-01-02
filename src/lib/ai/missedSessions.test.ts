import { describe, it, expect } from "vitest";
import type { Workout } from "../types";
import { missedSessionsAndPatterns } from "./context";

const w = (over: Partial<Workout>): Workout =>
  ({ id: Math.random().toString(36), notes: "Board", weekId: "2026-W46", dayOfWeek: "Tuesday", exercises: [], status: "planned", date: null, loadFactor: 0, ...over }) as Workout;

describe("single misses", () => {
  const asOf = new Date(2026, 10, 12, 12); // Thursday of 2026-W46

  it("lists planned sessions whose day is over, oldest first, skipped ones marked, leaving out done and upcoming ones", () => {
    const list = [
      w({ notes: "Hangboard", dayOfWeek: "Wednesday" }),
      w({ notes: "Board", dayOfWeek: "Monday" }),
      w({ notes: "Run", dayOfWeek: "Friday" }),
      w({ notes: "Done", status: "completed", date: "2026-11-10T18:00:00.000Z" }),
      w({ notes: "Skipped", exercises: [{ skipped: true } as never] }),
      w({ notes: "Other week", weekId: "2026-W40" }),
    ];
    expect(missedSessionsAndPatterns(list, ["2026-W46"], asOf, new Set()).sessions).toEqual(["2026-W46 Mon: Board", "2026-W46 Tue: Skipped (skipped)", "2026-W46 Wed: Hangboard"]);
  });
});

describe("missedSessionsAndPatterns", () => {
  const at = (week: number, name: string, over: Partial<Workout> = {}): Workout =>
    ({ id: `${name}${week}`, status: "planned", date: null, weekId: `2026-W${week}`, dayOfWeek: "Monday", notes: name, loadFactor: 0, exercises: [], ...over }) as Workout;
  const now = new Date(2026, 10, 15, 12); // the Sunday of W46
  const campus = [41, 42, 43, 44, 45, 46].map((w) => at(w, "Campus"));

  it("tells a session never done as one pattern instead of its single misses", () => {
    expect(missedSessionsAndPatterns([...campus, at(46, "Board")], ["2026-W45", "2026-W46"], now, new Set())).toEqual({
      sessions: ["2026-W46 Mon: Board"],
      patterns: ["Campus: not done the last 6 times it was planned (Mon)"],
    });
  });

  it("only when it was missed in these weeks, and as it was then", () => {
    expect(missedSessionsAndPatterns(campus.slice(0, 4), ["2026-W46"], now, new Set()).patterns).toEqual([]);
    const later = [...campus.slice(0, 4), at(45, "Campus", { status: "completed", date: "2026-11-02" })];
    expect(missedSessionsAndPatterns(later, ["2026-W44"], now, new Set()).patterns).toEqual(["Campus: not done the last 4 times it was planned (Mon)"]);
    expect(missedSessionsAndPatterns(later, ["2026-W44", "2026-W45"], now, new Set()).patterns).toEqual([]);
  });
});
