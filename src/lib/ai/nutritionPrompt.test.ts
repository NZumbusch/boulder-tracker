import { describe, it, expect } from "vitest";
import { buildNutritionPrompt, NUTRITION_PRESETS, type NutritionPromptSource } from "./nutritionPrompt";
import { validateChangeSet } from "./changeSet";
import { withPromptEnd } from "./promptDelivery";

const TODAY = "2026-11-30";
function src(extra: Partial<NutritionPromptSource> = {}): NutritionPromptSource {
  return {
    habitDefs: [{ id: "cr", name: "Creatine", kind: "check", order: 0 }],
    habitEntries: [{ id: "cr:2026-11-29", habitId: "cr", date: "2026-11-29", value: 1 }],
    goalSets: [], mealPlans: [], foodNotes: [{ id: "2026-11-29", date: "2026-11-29", text: "oats" }],
    dailyMetrics: [],
    phaseDefs: [{ id: "hyp", name: "Hypertrophy" }, { id: "perf", name: "Performance" }, { id: "x", name: "Old", archived: true }],
    trainingBlocks: [
      { id: "a", name: "H", phaseId: "hyp", startDate: "2026-11-02", endDate: "2026-12-13", notes: "Build muscle\nmore" },
      { id: "b", name: "P", phaseId: "perf", startDate: "2026-12-14", endDate: "2027-01-10" },
      { id: "c", name: "far", phaseId: "perf", startDate: "2027-06-01", endDate: "2027-06-30" },
      { id: "d", name: "past", phaseId: "perf", startDate: "2026-09-01", endDate: "2026-10-01" },
    ],
    workouts: [
      { id: "w1", status: "completed", date: "2026-11-20T18:00", weekId: "2026-W47", actualDuration: 90, exercises: [] } as any,
      { id: "w2", status: "completed", date: "2026-11-27T18:00", weekId: "2026-W48", plannedDuration: 60, exercises: [] } as any,
      { id: "w3", status: "planned", weekId: "2026-W49", dayOfWeek: "Tuesday", exercises: [] } as any,
      { id: "w4", status: "completed", date: "2026-09-01T18:00", weekId: "2026-W36", actualDuration: 90, exercises: [] } as any,
    ],
    athleteProfile: [{ id: "me", heightCm: 178, longTermGoals: "8A outdoors", injuries: "left A2" }],
    ...extra,
  };
}

describe("buildNutritionPrompt", () => {
  const p = buildNutritionPrompt(src(), "", TODAY);

  it("asks only for the nutrition sections, with the contract and the rules", () => {
    expect(p).toContain('"habits": [ ...daily habit changes... ]');
    expect(p).toContain('"mealPlans"');
    expect(p).not.toContain('"weeks"');
    expect(p).not.toContain('"exerciseTypes"');
    expect(p).toContain("strength-to-weight");
    expect(p).toContain("not medical advice");
    expect(p).toContain("What I want: look at my habits");
  });

  it("names the phase types (not archived ones) and the phases now and ahead", () => {
    expect(p).toContain("PHASE TYPES (for \"phase\" in bodyGoals and mealPlans): Hypertrophy, Performance");
    expect(p).toContain("- Hypertrophy: 2026-11-02 to 2026-12-13 (running now) - Build muscle");
    expect(p).toContain("- Performance: 2026-12-14 to 2027-01-10");
    expect(p).not.toContain("2027-06-01");
    expect(p).not.toContain("2026-09-01 to");
  });

  it("says how much I train, and who I am - without the injuries", () => {
    expect(p).toContain("HOW MUCH I TRAIN: 2 sessions done in the last 4 weeks (about 3 hours), 1 planned in the next 2 weeks.");
    expect(p).toContain("ABOUT ME: height 178 cm; long-term goals: 8A outdoors");
    expect(p).not.toContain("A2");
  });

  it("carries habits and food, or says it isn't shared", () => {
    expect(p).toContain("- Creatine: yes/no");
    expect(p).toContain("- 2026-11-29: oats");
    const off = buildNutritionPrompt(src(), "x", TODAY, { nutrition: false, about: false });
    expect(off).toContain("(My habits, goals and food are not shared.)");
    expect(off).not.toContain("oats");
    expect(off).not.toContain("ABOUT ME");
    const empty = buildNutritionPrompt(src({ habitDefs: [], habitEntries: [], foodNotes: [] }), "x", TODAY);
    expect(empty).toContain("I have no habits, goals, meal plans or food notes in the app yet.");
  });

  it("puts the request in, and every preset is a real request", () => {
    expect(buildNutritionPrompt(src(), "  gain 3 kg  ", TODAY)).toContain("What I want: gain 3 kg\n");
    for (const preset of NUTRITION_PRESETS) expect(preset.text.length).toBeGreaterThan(20);
  });

  it("a reply in that shape validates", () => {
    const reply = { summary: "x", habits: [{ action: "add", name: "Protein", kind: "amount", unit: "g", target: 150 }], bodyGoals: [{ phase: "Hypertrophy", weight: { kind: "rate", kgPerWeek: 0.3 }, habitTargets: { Protein: 160 } }], mealPlans: [{ dayType: "rest", meals: [{ name: "Lunch", text: "Lentils" }] }] };
    expect(validateChangeSet(reply).valid).toBe(true);
    expect(withPromptEnd(p).length).toBeGreaterThan(p.length);
  });
});
