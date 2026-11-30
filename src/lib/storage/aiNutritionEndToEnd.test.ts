import { describe, it, expect, vi, beforeEach } from "vitest";

const { kv } = vi.hoisted(() => ({ kv: {} as Record<string, unknown> }));
vi.mock("localforage", () => ({
  default: {
    config: vi.fn(),
    setItem: vi.fn(async (k: string, v: unknown) => { kv[k] = structuredClone(v); }),
    getItem: vi.fn(async (k: string) => (k in kv ? structuredClone(kv[k]) : null)),
    removeItem: vi.fn(async (k: string) => { delete kv[k]; }),
  },
}));
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => false } }));

import { storage } from "./index";
import { setDbState, _dbState } from "./persistence";
import { parsePlanImport } from "../ai/planImportEntry";
import { planWithSelection, allItemIds, type PlannerState } from "../ai/changePlanner";

beforeEach(() => {
  for (const k of Object.keys(kv)) delete kv[k];
  setDbState({
    exerciseTypes: [], analyticsCategories: [], phaseDefs: [{ id: "hyp", name: "Hypertrophy", order: 1 }], templates: { hyp: [] },
    trainingBlocks: [], workouts: [], dismissedSessions: [], weekNotes: [],
    habitDefs: [{ id: "cr", name: "Creatine", kind: "check", order: 0 }],
    habitEntries: [{ id: "cr:2026-11-29", habitId: "cr", date: "2026-11-29", value: 1 }],
    goalSets: [], foodNotes: [{ id: "2026-11-29", date: "2026-11-29", text: "oats" }], mealPlans: [],
  });
});

async function plannerState(): Promise<PlannerState> {
  return {
    exerciseTypes: [], analyticsCategories: [], phaseDefs: await storage.getPhaseDefs(), templates: await storage.getTemplates(),
    trainingBlocks: [], workouts: [], dismissedSessions: [], weekNotes: [],
    habitDefs: await storage.getHabitDefs(), goalSets: await storage.getGoalSets(), mealPlans: await storage.getMealPlans(),
    currentWeekId: "2026-W48",
  };
}

describe("a nutrition change set, pasted, applied and undone", () => {
  it("lands in storage as previewed, and undo puts habits, goals and meal plans back - never the day's entries or notes", async () => {
    const reply = "Here you go:\n```json\n" + JSON.stringify({
      summary: "Protein up for the hypertrophy block.",
      habits: [{ action: "add", name: "Protein", kind: "amount", unit: "g", target: 140, group: "Food" }],
      bodyGoals: [{ phase: "Hypertrophy", weight: { kind: "rate", kgPerWeek: 0.3 }, habitTargets: { Protein: 165 } }],
      mealPlans: [{ dayType: "training", meals: [{ name: "Breakfast", text: "Oats, whey" }] }],
    }) + "\n```";
    const state = await plannerState();
    const parsed = parsePlanImport(reply, state);
    expect(parsed.result.valid).toBe(true);
    const plan = planWithSelection(parsed.result.data!, state, allItemIds(parsed.result.data!));
    expect(plan.selected.size).toBe(3);
    await storage.applyPlanWrites(plan.writes, "ai", { lines: plan.items.map((i) => i.title) });

    const habits = await storage.getHabitDefs();
    const protein = habits.find((h) => h.name === "Protein")!;
    expect(protein).toMatchObject({ kind: "amount", unit: "g", target: 140, group: "Food", order: 1 });
    expect(await storage.getGoalSets()).toEqual([{ id: "phase:hyp", phaseId: "hyp", weight: { kind: "rate", kgPerWeek: 0.3 }, habitTargets: { [protein.id]: 165 } }]);
    expect((await storage.getMealPlans()).map((m) => m.id)).toEqual(["global:training"]);

    // A habit is ticked after the change; undo must not take it away.
    await storage.setHabitEntry(protein.id, "2026-11-30", 150);
    await storage.saveFoodNote("2026-11-30", "rice");
    await storage.undoPlanChange();
    expect((await storage.getHabitDefs()).map((h) => h.name)).toEqual(["Creatine"]);
    expect(await storage.getGoalSets()).toEqual([]);
    expect(await storage.getMealPlans()).toEqual([]);
    expect(_dbState.habitEntries).toHaveLength(2);
    expect(_dbState.foodNotes).toHaveLength(2);
  });
});
