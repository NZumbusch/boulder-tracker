import { describe, it, expect } from "vitest";
import type { GoalSet, MealPlan, TrainingBlock } from "../types";
import { resolveGoals, goalsOnDay, targetUnder, weightGoalReading, cleanWeightGoal, mealPlanFor, mealPlanId, mealDayType, phaseGoalsId, GLOBAL_GOALS_ID, weightGoalText } from "./standingGoals";

const sets: GoalSet[] = [
  { id: GLOBAL_GOALS_ID, weight: { kind: "rate", kgPerWeek: 0 }, habitTargets: { protein: 130, water: 8 }, note: "maintain" },
  { id: phaseGoalsId("hyp"), phaseId: "hyp", weight: { kind: "rate", kgPerWeek: 0.4 }, habitTargets: { protein: 160 } },
  { id: phaseGoalsId("deload"), phaseId: "deload", habitTargets: { water: 6 }, note: "" },
];

describe("resolveGoals", () => {
  it("is the global set outside phases", () => {
    expect(resolveGoals(sets, undefined)).toEqual({ weight: { kind: "rate", kgPerWeek: 0 }, weightFrom: "global", habitTargets: { protein: 130, water: 8 }, note: "maintain" });
  });
  it("lays a phase's set over the global one, habit by habit", () => {
    const g = resolveGoals(sets, "hyp");
    expect(g.weight).toEqual({ kind: "rate", kgPerWeek: 0.4 });
    expect(g.weightFrom).toBe("phase");
    expect(g.habitTargets).toEqual({ protein: 160, water: 8 });
    expect(g.phaseId).toBe("hyp");
  });
  it("keeps the global weight goal and note where the phase has none", () => {
    const g = resolveGoals(sets, "deload");
    expect(g.weightFrom).toBe("global");
    expect(g.note).toBe("maintain");
    expect(g.habitTargets.water).toBe(6);
  });
  it("is empty with no sets, and for a phase without one", () => {
    expect(resolveGoals([], "hyp")).toEqual({ habitTargets: {} });
    expect(resolveGoals(sets, "other").phaseId).toBeUndefined();
  });
  it("finds the phase running on a day", () => {
    const blocks: TrainingBlock[] = [{ id: "b", name: "H", phaseId: "hyp", startDate: "2026-11-02", endDate: "2026-11-29" }];
    expect(goalsOnDay(sets, blocks, "2026-11-10").phaseId).toBe("hyp");
    expect(goalsOnDay(sets, blocks, "2026-11-30").phaseId).toBeUndefined();
  });
  it("targets: the goal's, else the habit's own", () => {
    const g = resolveGoals(sets, "hyp");
    expect(targetUnder(g, { id: "protein", name: "P", kind: "amount", order: 0, target: 100 })).toBe(160);
    expect(targetUnder(g, { id: "kcal", name: "K", kind: "amount", order: 0, target: 3000 })).toBe(3000);
  });
});

describe("weightGoalReading", () => {
  const today = "2026-11-30";
  it("rate goals", () => {
    const g = { kind: "rate", kgPerWeek: 0.25 } as const;
    expect(weightGoalReading(g, 0.3, 70, today).status).toBe("onTrack");
    expect(weightGoalReading(g, 0.05, 70, today).status).toBe("slow");
    expect(weightGoalReading(g, 0.6, 70, today).status).toBe("fast");
    expect(weightGoalReading(g, -0.3, 70, today).status).toBe("wrongWay");
    expect(weightGoalReading(g, undefined, 70, today)).toEqual({ status: "unknown", wantedKgPerWeek: 0.25 });
  });
  it("keeping the weight", () => {
    const g = { kind: "rate", kgPerWeek: 0 } as const;
    expect(weightGoalReading(g, 0.05, 70, today).status).toBe("onTrack");
    expect(weightGoalReading(g, 0.3, 70, today).status).toBe("wrongWay");
  });
  it("a target by a day asks for what it takes from here", () => {
    const g = { kind: "target", kg: 72, by: "2027-01-25" } as const; // 8 weeks, 2 kg -> 0.25/week
    const r = weightGoalReading(g, 0.25, 70, today);
    expect(r.wantedKgPerWeek).toBeCloseTo(0.25);
    expect(r.status).toBe("onTrack");
    expect(weightGoalReading(g, 0.25, 71.8, today).status).toBe("reached");
  });
  it("a target without a day: on the way, and how long", () => {
    const g = { kind: "target", kg: 72 } as const;
    expect(weightGoalReading(g, 0.5, 70, today)).toEqual({ status: "onTrack", weeksToGo: 4 });
    expect(weightGoalReading(g, -0.2, 70, today).status).toBe("wrongWay");
    expect(weightGoalReading(g, 0.01, 70, today).status).toBe("slow");
    expect(weightGoalReading(g, 0.5, undefined, today).status).toBe("unknown");
  });
  it("a day already past reads like no day", () => {
    expect(weightGoalReading({ kind: "target", kg: 72, by: "2026-11-01" }, 0.5, 70, today)).toEqual({ status: "onTrack", weeksToGo: 4 });
  });
});

describe("cleanWeightGoal / weightGoalText", () => {
  it("accepts sane goals and rounds", () => {
    expect(cleanWeightGoal({ kind: "rate", kgPerWeek: "0.254" })).toEqual({ kind: "rate", kgPerWeek: 0.25 });
    expect(cleanWeightGoal({ kind: "target", kg: 72.04, by: "2027-03-01" })).toEqual({ kind: "target", kg: 72, by: "2027-03-01" });
    expect(cleanWeightGoal({ kind: "target", kg: 72, by: "March" })).toEqual({ kind: "target", kg: 72 });
  });
  it("refuses the rest", () => {
    expect(cleanWeightGoal({ kind: "rate", kgPerWeek: 3 })).toHaveProperty("error");
    expect(cleanWeightGoal({ kind: "target", kg: 5 })).toHaveProperty("error");
    expect(cleanWeightGoal({ kind: "x" })).toHaveProperty("error");
    expect(cleanWeightGoal(null)).toHaveProperty("error");
  });
  it("words", () => {
    const kg = (v: number) => `${v} kg`;
    const rate = (v: number) => `${v > 0 ? "+" : ""}${v} kg`;
    expect(weightGoalText({ kind: "rate", kgPerWeek: 0.25 }, kg, rate, (d) => d)).toBe("+0.25 kg/week");
    expect(weightGoalText({ kind: "rate", kgPerWeek: 0 }, kg, rate, (d) => d)).toBe("keep the weight");
    expect(weightGoalText({ kind: "target", kg: 72, by: "1 Mar" }, kg, rate, (d) => d)).toBe("72 kg by 1 Mar");
  });
});

describe("meal plans", () => {
  const plans: MealPlan[] = [
    { id: mealPlanId("training"), dayType: "training", meals: [{ name: "Breakfast", text: "oats" }] },
    { id: mealPlanId("rest"), dayType: "rest", meals: [] },
    { id: mealPlanId("training", "hyp"), dayType: "training", phaseId: "hyp", meals: [{ name: "Breakfast", text: "oats + eggs" }] },
  ];
  it("the phase's own, else the global; a trip day falls back to training", () => {
    expect(mealPlanFor(plans, "training", "hyp")?.meals[0].text).toBe("oats + eggs");
    expect(mealPlanFor(plans, "training")?.meals[0].text).toBe("oats");
    expect(mealPlanFor(plans, "rest", "hyp")?.id).toBe("global:rest");
    expect(mealPlanFor(plans, "trip", "hyp")?.meals[0].text).toBe("oats + eggs");
    expect(mealPlanFor([], "rest")).toBeUndefined();
  });
  it("day type", () => {
    expect(mealDayType({ onTrip: true, hasSession: true })).toBe("trip");
    expect(mealDayType({ onTrip: false, hasSession: true })).toBe("training");
    expect(mealDayType({ onTrip: false, hasSession: false })).toBe("rest");
  });
});

import { shiftIso, mealDayTypeOn } from "./days";
describe("days", () => {
  it("shifts by the calendar", () => {
    expect(shiftIso("2026-03-01", -1)).toBe("2026-02-28");
    expect(shiftIso("2026-12-31", 1)).toBe("2027-01-01");
  });
  it("a day's kind for eating: trip, session, else rest", () => {
    const w = { id: "w", weekId: "2026-W49", dayOfWeek: "Tuesday", status: "planned", exercises: [] } as any;
    const trip = { id: "t", kind: "trip", name: "Fontainebleau", date: "2026-12-05", endDate: "2026-12-07" } as any;
    expect(mealDayTypeOn("2026-12-01", [w], [])).toBe("training");
    expect(mealDayTypeOn("2026-12-02", [w], [])).toBe("rest");
    expect(mealDayTypeOn("2026-12-06", [w], [trip])).toBe("trip");
  });
});
