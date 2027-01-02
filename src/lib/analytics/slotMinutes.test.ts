import { describe, it, expect } from "vitest";
import { slotMinutes } from "./slotMinutes";
import type { ExerciseSlot, Workout } from "../types";
import { NO_LEARNED } from "../planning/sessionDuration";

const slot = (id: string, values: ExerciseSlot["prescribed"], extra: Partial<ExerciseSlot> = {}): ExerciseSlot => ({ id, typeId: `t-${id}`, prescribed: values, ...extra });
const workout = (exercises: ExerciseSlot[], extra: Partial<Workout> = {}): Workout => ({ id: "w", status: "planned", date: null, weekId: "2026-W10", loadFactor: 0, exercises, ...extra });
const sum = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0);

describe("slotMinutes", () => {
  it("a done session's exercises add up to how long it took, in the proportions of their estimates", () => {
    // Bouldering 60, two drills with nothing to go on (30 each by default): 120 estimated, 90 real.
    const w = workout([slot("b", { duration: 60 }), slot("d1", { minGrade: "6A" }), slot("d2", { minGrade: "6A" })], { status: "completed", actualDuration: 90 });
    const m = slotMinutes(w, NO_LEARNED);
    expect(sum(m)).toBeCloseTo(90);
    expect(m.get("b")).toBeCloseTo(45);
    expect(m.get("d1")).toBeCloseTo(22.5);
  });

  it("leaves out what was skipped in a done session", () => {
    const w = workout([slot("a", { duration: 30 }), slot("s", { duration: 30 }, { skipped: true })], { status: "completed", actualDuration: 40 });
    const m = slotMinutes(w, NO_LEARNED);
    expect(m.has("s")).toBe(false);
    expect(m.get("a")).toBeCloseTo(40);
  });

  it("a planned session adds up to its planned length", () => {
    const w = workout([slot("a", { duration: 20 }), slot("b", { duration: 20 })], { plannedDuration: 60 });
    expect(sum(slotMinutes(w, NO_LEARNED))).toBeCloseTo(60);
    expect(slotMinutes(w, NO_LEARNED).get("a")).toBeCloseTo(30);
  });

  it("without a planned length it is the estimates themselves", () => {
    const w = workout([slot("a", { duration: 20 }), slot("b", { duration: 10 })]);
    expect(slotMinutes(w, NO_LEARNED).get("a")).toBeCloseTo(20);
    expect(slotMinutes(w, NO_LEARNED).get("b")).toBeCloseTo(10);
  });

  it("an empty session shares out nothing", () => {
    expect(slotMinutes(workout([], { status: "completed", actualDuration: 60 }), NO_LEARNED).size).toBe(0);
  });
});
