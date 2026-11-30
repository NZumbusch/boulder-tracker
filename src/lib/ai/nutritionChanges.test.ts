import { describe, it, expect } from "vitest";
import type { HabitDef } from "../types";
import { validateChangeSet, isChangeSetShape } from "./changeSet";
import { planChanges, planWithSelection, allItemIds, type PlannerState } from "./changePlanner";
import { AI_CHANGESET_INSTRUCTIONS } from "./changeSetPrompt";
import { AI_NUTRITION_INSTRUCTIONS } from "./nutritionChanges";
import { HABIT_KINDS } from "../habits/habits";
import { MEAL_DAY_TYPES } from "../habits/standingGoals";

let n = 0;
const ids = () => `id${++n}`;

const HABITS: HabitDef[] = [
  { id: "cr", name: "Creatine", kind: "check", group: "Supplements", order: 0 },
  { id: "pr", name: "Protein", kind: "amount", unit: "g", target: 140, group: "Food", order: 1 },
  { id: "en", name: "Energy", kind: "scale", order: 2 },
  { id: "old", name: "Vitamin C", kind: "check", order: 3, archived: true },
];

function state(extra: Partial<PlannerState> = {}): PlannerState {
  return {
    exerciseTypes: [{ id: "hb", name: "Hangboard", category: "Fingers", parameters: ["sets"] }],
    analyticsCategories: [{ id: "c1", name: "Fingers", color: "x" }],
    phaseDefs: [{ id: "p-cap", name: "Capacity", order: 1 }, { id: "p-hyp", name: "Hypertrophy", order: 2 }],
    templates: { "p-cap": [], "p-hyp": [] },
    trainingBlocks: [],
    workouts: [],
    dismissedSessions: [],
    weekNotes: [],
    habitDefs: HABITS,
    goalSets: [{ id: "global", weight: { kind: "rate", kgPerWeek: 0 }, habitTargets: { pr: 130 } }],
    mealPlans: [],
    currentWeekId: "2026-W48",
    ...extra,
  };
}

function validate(doc: unknown) {
  const v = validateChangeSet(doc);
  if (!v.valid) throw new Error(JSON.stringify(v.issues));
  return v;
}
function plan(doc: unknown, s: PlannerState = state()) {
  return planChanges(validate(doc).data!, s, undefined, ids);
}

describe("validating the nutrition sections", () => {
  it("is a change set on its own, with nothing else in it", () => {
    expect(isChangeSetShape({ habits: [] })).toBe(true);
    expect(isChangeSetShape({ mealPlans: [] })).toBe(true);
    expect(validateChangeSet({ bodyGoals: [{ weight: { kind: "rate", kgPerWeek: 0.25 } }] }).valid).toBe(true);
    expect(validateChangeSet({ habits: [] }).valid).toBe(false);
  });

  it("repairs what it can and refuses what it can't", () => {
    const v = validateChangeSet({ habits: [
      { action: "add", name: "Water", kind: "glasses", target: "8" },
      { action: "add", name: "Zinc", target: -3 },
      { action: "edit", name: "Protein" },
      { action: "jump", name: "x" },
      { action: "add" },
    ] });
    expect(v.valid).toBe(false);
    const msgs = [...v.issues, ...(v.repairs ?? [])].map((i) => `${i.path}: ${i.message}`);
    expect(msgs.some((m) => m.startsWith("habits[0].kind") && m.includes('taken as "check"'))).toBe(true);
    expect(msgs.some((m) => m.startsWith("habits[1].target"))).toBe(true);
    expect(msgs.some((m) => m.startsWith("habits[2]") && m.includes("needs something to change"))).toBe(true);
    expect(msgs.some((m) => m.startsWith("habits[3].action"))).toBe(true);
    expect(msgs.some((m) => m.startsWith("habits[4].name"))).toBe(true);
  });

  it("checks a weight goal and a meal plan's shape", () => {
    expect(validateChangeSet({ bodyGoals: [{ weight: { kind: "rate", kgPerWeek: 3 } }] }).valid).toBe(false);
    expect(validateChangeSet({ bodyGoals: [{ phase: "Hypertrophy" }] }).valid).toBe(false);
    expect(validateChangeSet({ mealPlans: [{ dayType: "brunch", meals: [] }] }).valid).toBe(false);
    expect(validateChangeSet({ mealPlans: [{ dayType: "rest" }] }).valid).toBe(false);
    const v = validate({ mealPlans: [{ dayType: "rest", meals: [{ name: "Lunch", text: "Lentil salad" }, { name: "x" }, 5] }] });
    expect(v.data!.mealPlans![0].meals).toEqual([{ name: "Lunch", text: "Lentil salad" }]);
    expect(v.repairs).toHaveLength(2);
  });
});

describe("planning habits", () => {
  it("adds, restores an archived one, edits and archives", () => {
    const r = plan({ habits: [
      { action: "add", name: "Water", kind: "count", unit: "glasses", target: 8, group: "Food" },
      { action: "add", name: "vitamin c" },
      { action: "edit", name: "Protein", target: 160, rename: "Protein (g)" },
      { action: "archive", name: "Energy" },
    ] });
    expect(r.items.map((i) => i.title)).toEqual(["+ Water", "+ vitamin c", "~ Protein", "− Energy"]);
    expect(r.items.every((i) => i.errors.length === 0)).toBe(true);
    expect(r.items[1].details[0]).toContain("restores");
    expect(r.items[2].details).toEqual(["name Protein → Protein (g)", "target 140 → 160 g"]);
    const defs = r.writes.habitDefs!;
    expect(defs.filter((d) => !d.archived).map((d) => d.name)).toEqual(["Creatine", "Protein (g)", "Water", "vitamin c"]);
    expect(defs.find((d) => d.id === "old")!.name).toBe("vitamin c");
    expect(defs.find((d) => d.id === "old")!.archived).toBeUndefined();
    expect(defs.find((d) => d.id === "en")!.archived).toBe(true);
    expect(defs.filter((d) => !d.archived).map((d) => d.order)).toEqual([0, 1, 2, 3]);
  });

  it("refuses a duplicate, an unknown habit and a clashing rename", () => {
    const r = plan({ habits: [
      { action: "add", name: "creatine" },
      { action: "edit", name: "Zinc", target: 1 },
      { action: "edit", name: "Protein", rename: "Creatine" },
    ] });
    expect(r.items.map((i) => i.errors.length)).toEqual([1, 1, 1]);
    expect(r.writes.habitDefs).toBeUndefined();
  });

  it("makes a target a limit, and clears one", () => {
    const r = plan({ habits: [{ action: "edit", name: "Protein", target: null, limit: true }] });
    expect(r.writes.habitDefs!.find((d) => d.id === "pr")).toMatchObject({ direction: "atMost" });
    expect(r.writes.habitDefs!.find((d) => d.id === "pr")!.target).toBeUndefined();
  });
});

describe("planning standing goals", () => {
  it("sets Always and a phase's own goals, by habit name", () => {
    const r = plan({ bodyGoals: [
      { weight: { kind: "rate", kgPerWeek: 0.25 }, note: "Small surplus" },
      { phase: "hypertrophy", weight: { kind: "rate", kgPerWeek: 0.4 }, habitTargets: { protein: 170 } },
    ] });
    expect(r.items.map((i) => i.title)).toEqual(["Goals · Always", "Goals · Hypertrophy"]);
    expect(r.items[0].details).toEqual(["weight 0 kg/week → +0.25 kg/week", 'note "Small surplus"']);
    const sets = r.writes.goalSets!;
    expect(sets.find((g) => g.id === "global")).toEqual({ id: "global", weight: { kind: "rate", kgPerWeek: 0.25 }, habitTargets: { pr: 130 }, note: "Small surplus" });
    expect(sets.find((g) => g.id === "phase:p-hyp")).toEqual({ id: "phase:p-hyp", phaseId: "p-hyp", weight: { kind: "rate", kgPerWeek: 0.4 }, habitTargets: { pr: 170 } });
  });

  it("clears a weight goal, a target, and a whole set (an empty set goes)", () => {
    const r = plan({ bodyGoals: [{ weight: null, habitTargets: { Protein: null } }] });
    expect(r.writes.goalSets).toEqual([]);
    const s = state({ goalSets: [{ id: "phase:p-cap", phaseId: "p-cap", note: "x" }] });
    expect(plan({ bodyGoals: [{ phase: "Capacity", clear: true }] }, s).writes.goalSets).toEqual([]);
    expect(plan({ bodyGoals: [{ phase: "Hypertrophy", clear: true }] }).items[0].warnings).toContain("There are no goals to clear.");
  });

  it("refuses an unknown phase or habit, and skips a 1-5 habit's target", () => {
    const r = plan({ bodyGoals: [{ phase: "Power", note: "x" }, { habitTargets: { Zinc: 1 } }, { habitTargets: { Energy: 4 } }] });
    expect(r.items[0].errors[0]).toContain('No phase called "Power"');
    expect(r.items[1].errors[0]).toContain('No habit called "Zinc"');
    expect(r.items[2].warnings[0]).toContain("1-5");
  });

  it("can be for a phase and a habit added in the same answer - and depends on them", () => {
    const doc = {
      phases: [{ action: "add", name: "Power", sessions: [] }],
      habits: [{ action: "add", name: "Water", kind: "count", target: 8 }],
      bodyGoals: [{ phase: "Power", weight: { kind: "rate", kgPerWeek: 0 }, habitTargets: { Water: 10 } }],
      mealPlans: [{ dayType: "training", phase: "Power", meals: [{ name: "Breakfast", text: "Oats" }] }],
    };
    const set = validate(doc).data!;
    const all = planChanges(set, state(), undefined, ids);
    const goal = all.items.find((i) => i.id === "bodygoal-0")!;
    expect(goal.errors).toEqual([]);
    expect(goal.dependsOn.sort()).toEqual(["habit-0", "phase-0"]);
    expect(all.items.find((i) => i.id === "mealplan-0")!.dependsOn).toEqual(["phase-0"]);
    // Unticking the phase unticks what depends on it.
    const without = planWithSelection(set, state(), new Set([...allItemIds(set)].filter((id) => id !== "phase-0")), ids);
    expect(without.selected.has("bodygoal-0")).toBe(false);
    expect(without.selected.has("mealplan-0")).toBe(false);
    expect(without.selected.has("habit-0")).toBe(true);
    expect(without.writes.goalSets).toBeUndefined();
    expect(without.writes.habitDefs!.some((d) => d.name === "Water")).toBe(true);
  });
});

describe("planning meal plans", () => {
  it("adds, replaces (with a warning) and removes, global or per phase", () => {
    const r = plan({ mealPlans: [
      { dayType: "training", meals: [{ name: "Breakfast", text: "Oats" }], note: "Carbs around the session" },
      { dayType: "rest", phase: "Hypertrophy", meals: [{ name: "Lunch", text: "Rice and chicken" }] },
    ] });
    expect(r.items.map((i) => i.title)).toEqual(["Meal plan · Training day", "Meal plan · Rest day · Hypertrophy"]);
    expect(r.writes.mealPlans!.map((m) => m.id)).toEqual(["global:training", "p-hyp:rest"]);
    const s = state({ mealPlans: r.writes.mealPlans });
    const again = plan({ mealPlans: [{ dayType: "training", meals: [{ name: "Breakfast", text: "Eggs" }] }, { dayType: "rest", phase: "Hypertrophy", remove: true }] }, s);
    expect(again.items[0].warnings[0]).toContain("Replaces");
    expect(again.writes.mealPlans).toEqual([{ id: "global:training", dayType: "training", meals: [{ name: "Breakfast", text: "Eggs" }] }]);
  });
});

describe("the prompt teaches every field the validator reads", () => {
  it("names the sections, actions, kinds and day types", () => {
    for (const key of ['"habits"', '"bodyGoals"', '"mealPlans"', '"kind"', '"unit"', '"target"', '"limit"', '"group"', '"rename"', '"archive"', '"phase"', '"weight"', '"kgPerWeek"', '"by"', '"habitTargets"', '"note"', '"clear"', '"dayType"', '"meals"', '"remove"']) {
      expect(AI_NUTRITION_INSTRUCTIONS, key).toContain(key);
    }
    for (const k of HABIT_KINDS) expect(AI_NUTRITION_INSTRUCTIONS, k.kind).toContain(`"${k.kind}"`);
    for (const t of MEAL_DAY_TYPES) expect(AI_NUTRITION_INSTRUCTIONS, t.id).toContain(`"${t.id}"`);
    expect(AI_CHANGESET_INSTRUCTIONS).toContain(AI_NUTRITION_INSTRUCTIONS);
  });

  it("every example in it validates", () => {
    const examples = [...AI_NUTRITION_INSTRUCTIONS.matchAll(/^ {2}(\{.*\})(?: {3}\(.*\))?$/gm)].map((m) => m[1]).filter((t) => !t.includes("..."));
    expect(examples.length).toBeGreaterThan(8);
    for (const ex of examples) {
      const obj = JSON.parse(ex);
      const section = "action" in obj ? "habits" : "dayType" in obj ? "mealPlans" : "bodyGoals";
      const v = validateChangeSet({ [section]: [obj] });
      expect(v.valid, ex).toBe(true);
    }
  });
});
