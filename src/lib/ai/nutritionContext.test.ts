import { describe, it, expect } from "vitest";
import { buildNutritionContext, type NutritionSource } from "./nutritionContext";
import { buildCoachPromptFor, nutritionFor } from "./coachPrompt";
import { defaultPreferences } from "../preferences/migrate";

const day = (n: number) => new Date(Date.UTC(2026, 10, 30 - n)).toISOString().slice(0, 10);
const TODAY = day(0);

function source(extra: Partial<NutritionSource> = {}): NutritionSource {
  return {
    habitDefs: [
      { id: "cr", name: "Creatine", kind: "check", group: "Supplements", order: 0 },
      { id: "pr", name: "Protein", kind: "amount", unit: "g", target: 140, order: 1 },
      { id: "en", name: "Energy", kind: "scale", order: 2 },
      { id: "ar", name: "Old", kind: "check", order: 3, archived: true },
    ],
    habitEntries: [
      ...Array.from({ length: 10 }, (_, i) => ({ id: `cr:${day(i)}`, habitId: "cr", date: day(i), value: 1 })),
      { id: `pr:${day(0)}`, habitId: "pr", date: day(0), value: 150 },
      { id: `pr:${day(1)}`, habitId: "pr", date: day(1), value: 100 },
      { id: `en:${day(0)}`, habitId: "en", date: day(0), value: 4 },
      { id: `en:${day(2)}`, habitId: "en", date: day(2), value: 3 },
    ],
    goalSets: [
      { id: "phase:hyp", phaseId: "hyp", weight: { kind: "rate", kgPerWeek: 0.4 }, habitTargets: { pr: 160 } },
      { id: "global", weight: { kind: "rate", kgPerWeek: 0 }, note: "maintain" },
    ],
    mealPlans: [{ id: "global:training", dayType: "training", meals: [{ name: "Breakfast", text: "Oats" }], note: "carbs" }],
    foodNotes: [{ id: day(1), date: day(1), text: "pasta" }, { id: day(40), date: day(40), text: "too old" }],
    dailyMetrics: Array.from({ length: 40 }, (_, i) => ({ id: `bw${i}`, metricId: "bodyweight", date: day(i), value: 72 - i * 0.03 })),
    phaseDefs: [{ id: "hyp", name: "Hypertrophy" }],
    trainingBlocks: [{ id: "b", name: "H", phaseId: "hyp", startDate: day(20), endDate: day(-10) }],
    ...extra,
  };
}

describe("buildNutritionContext", () => {
  const text = buildNutritionContext(source(), TODAY);

  it("lists active habits with how they were kept, never archived ones", () => {
    expect(text).toContain("- Creatine: yes/no; Supplements - kept 10/10 days");
    // Protein: the phase's target (160) applies now, so 150 is not kept.
    expect(text).toContain("- Protein: amount; target 140 g - kept 0/2 days, average logged 125 g");
    expect(text).toContain("- Energy: 1-5 - average 3.5 on 2 days");
    expect(text).not.toContain("Old");
  });

  it("lists the goals, Always first, by habit and phase name, and what holds now", () => {
    const lines = text.split("\n");
    const always = lines.findIndex((l) => l.startsWith("- Always: "));
    const hyp = lines.findIndex((l) => l.startsWith("- Hypertrophy: "));
    expect(always).toBeGreaterThan(-1);
    expect(always).toBeLessThan(hyp);
    expect(lines[always]).toBe('- Always: weight: keep the weight; note: "maintain"');
    expect(lines[hyp]).toBe("- Hypertrophy: weight: +0.4 kg/week; Protein: 160");
    expect(text).toContain("- Now (in a Hypertrophy phase): weight +0.4 kg/week (the phase's own goals apply)");
  });

  it("gives the weight trend and its rates", () => {
    expect(text).toMatch(/BODYWEIGHT .*: 7\d\.\d kg on 2026-11-30; last 4 weeks \+0\.[12]\d kg\/week; last 3 months \+0\.[12]\d kg\/week; 28 weigh-ins in the last 4 weeks/);
  });

  it("gives meal plans and only recent food notes", () => {
    expect(text).toContain("- Always · Training day: Breakfast: Oats (note: carbs)");
    expect(text).toContain(`- ${day(1)}: pasta`);
    expect(text).not.toContain("too old");
  });

  it("is empty with nothing to tell", () => {
    expect(buildNutritionContext(source({ habitDefs: [], habitEntries: [], goalSets: [], mealPlans: [], foodNotes: [], dailyMetrics: [] }), TODAY)).toBe("");
  });
});

describe("in the coach prompt", () => {
  it("follows the sharing switch", () => {
    const on = { ...source(), aiSharing: defaultPreferences().aiSharing };
    expect(nutritionFor(on, new Date(`${TODAY}T12:00:00`))).toContain("MY HABITS");
    expect(nutritionFor({ ...on, aiSharing: { ...on.aiSharing, nutrition: false } }, new Date())).toBe("");
  });

  it("appears in a context prompt as its own section", () => {
    const src: any = {
      ...source(),
      aiSharing: defaultPreferences().aiSharing,
      workouts: [], benchmarks: [], exerciseTypes: [], analyticsCategories: [], templates: {}, dismissedSessions: [], weekNotes: [], benchmarkTypes: [], valueDefs: [], goals: [], painLogs: [], painIssues: [], outdoorAscents: [], externalActivities: [], places: [],
    };
    const p = buildCoachPromptFor(src, { mode: "context", targetWeekIds: [], goal: "", history: { fullWeeks: 2, summaryWeeks: 0 }, asOf: new Date(`${TODAY}T12:00:00`) });
    expect(p).toContain("- My Habits, Goals and Food:\nMY HABITS");
  });
});
