import { describe, it, expect } from "vitest";
import type { Workout, WorkoutTemplate } from "../types";
import { validateChangeSet } from "./changeSet";
import { planChanges, type PlannerState } from "./changePlanner";
import { AI_CHANGESET_INSTRUCTIONS, BREAKS_RULES } from "./changeSetPrompt";
import { buildPlanContext } from "./planContext";
import { summarizeWorkout, breakSummary } from "./context";
import { buildNutritionContext } from "./nutritionContext";

let n = 0;
const ids = () => `id${++n}`;
const TYPES = [{ id: "hb", name: "Hangboard", category: "Fingers", parameters: ["sets" as const] }, { id: "lb", name: "Limit Bouldering", category: "Climbing", parameters: ["duration" as const] }];

function state(templates: WorkoutTemplate[] = [], workouts: Workout[] = []): PlannerState {
  return {
    exerciseTypes: TYPES, analyticsCategories: [{ id: "c1", name: "Fingers", color: "x" }],
    phaseDefs: [{ id: "p-cap", name: "Capacity", order: 1 }], templates: { "p-cap": templates },
    trainingBlocks: [{ id: "b", name: "Capacity", phaseId: "p-cap", startDate: "2026-12-07", endDate: "2027-01-03" }],
    workouts, dismissedSessions: [], weekNotes: [], currentWeekId: "2026-W50",
  };
}
function plan(doc: unknown, s: PlannerState = state()) {
  const v = validateChangeSet(doc);
  if (!v.valid) throw new Error(JSON.stringify(v.issues));
  return planChanges(v.data!, s, undefined, ids);
}
const longSession = (extra: Record<string, unknown> = {}) => ({
  name: "Long evening", dayOfWeek: "Tuesday", plannedDuration: 210,
  exercises: [{ exerciseTypeName: "Limit Bouldering", values: { duration: 90 } }, { circuit: { name: "Core", rounds: 3 }, exercises: [{ exerciseTypeName: "Hangboard", values: { sets: 1 } }, { exerciseTypeName: "Hangboard", values: { sets: 1 } }] }, { exerciseTypeName: "Hangboard", values: { sets: 5 } }],
  breaks: [{ after: 1, minutes: 30, kind: "food", note: "Dinner: rice and chicken" }],
  ...extra,
});

describe("validating breaks", () => {
  it("needs after and minutes, repairs a kind", () => {
    expect(validateChangeSet({ phases: [{ action: "add", name: "X", sessions: [longSession({ breaks: [{ minutes: 10 }] })] }] }).valid).toBe(false);
    expect(validateChangeSet({ phases: [{ action: "add", name: "X", sessions: [longSession({ breaks: [{ after: 1, minutes: 0 }] })] }] }).valid).toBe(false);
    expect(validateChangeSet({ phases: [{ action: "add", name: "X", sessions: [longSession({ breaks: "dinner" })] }] }).valid).toBe(false);
    const v = validateChangeSet({ phases: [{ action: "add", name: "X", sessions: [longSession({ breaks: [{ after: 1, minutes: 20.4, kind: "nap" }] })] }] });
    expect(v.valid).toBe(true);
    expect(v.repairs?.some((r) => r.message.includes('taken as "rest"'))).toBe(true);
    expect((v.data!.phases[0] as any).sessions[0].breaks).toEqual([{ after: 1, minutes: 20, kind: "rest" }]);
  });
});

describe("planning breaks", () => {
  it("a phase session with a break: placed among the items (a circuit is one), copied into the template", () => {
    const r = plan({ phases: [{ action: "edit", name: "Capacity", sessions: [longSession()] }] });
    const t = r.writes.templates!["p-cap"][0];
    expect(t.plannedBreaks).toEqual([{ id: expect.any(String), at: 1, minutes: 30, kind: "food", note: "Dinner: rice and chicken" }]);
    expect(t.exercises).toHaveLength(4);
  });

  it("a week session spelled out keeps its breaks; one placed past the end goes at the end with a warning", () => {
    const r = plan({ weeks: [{ week: "2026-W51", sessions: [longSession({ breaks: [{ after: 9, minutes: 15, kind: "rest" }] })] }] });
    const w = r.writes.weeks[0].planned![0];
    expect(w.plannedBreaks).toEqual([{ id: expect.any(String), at: 3, minutes: 15, kind: "rest" }]);
    expect(r.items.flatMap((i) => i.warnings).some((x) => x.includes('"after" 9'))).toBe(true);
  });

  it("an edit sets, changes and removes a session's breaks", () => {
    const tpl: WorkoutTemplate = { id: "t1", name: "Long evening", dayOfWeek: "Tuesday", exercises: [{ id: "s1", typeId: "lb", prescribed: { duration: 90 } }, { id: "s2", typeId: "hb", prescribed: { sets: 5 } }] };
    const add = plan({ phases: [{ action: "edit", name: "Capacity", sessionChanges: [{ action: "edit", match: { name: "Long evening" }, set: { breaks: [{ after: 1, minutes: 25, kind: "food" }] } }] }] }, state([tpl]));
    const withBreak = add.writes.templates!["p-cap"][0];
    expect(withBreak.plannedBreaks).toMatchObject([{ at: 1, minutes: 25, kind: "food" }]);
    expect(add.items[0].details.join(" ")).toContain("breaks: food break 25 min after item 1");
    const cleared = plan({ phases: [{ action: "edit", name: "Capacity", sessionChanges: [{ action: "edit", match: { name: "Long evening" }, set: { breaks: [] } }] }] }, state([withBreak]));
    expect(cleared.writes.templates!["p-cap"][0].plannedBreaks).toBeUndefined();
    expect(cleared.items[0].details.join(" ")).toContain("breaks removed");
    // Other edits leave the breaks alone.
    const renamed = plan({ phases: [{ action: "edit", name: "Capacity", sessionChanges: [{ action: "edit", match: { name: "Long evening" }, set: { name: "Evening" } }] }] }, state([withBreak]));
    expect(renamed.writes.templates!["p-cap"][0].plannedBreaks).toEqual(withBreak.plannedBreaks);
  });
});

describe("what the AI sees", () => {
  const tpl: WorkoutTemplate = { id: "t1", name: "Long evening", dayOfWeek: "Tuesday", exercises: [{ id: "s1", typeId: "lb", prescribed: { duration: 90 } }, { id: "s2", typeId: "hb", prescribed: { sets: 5 } }], plannedBreaks: [{ id: "b", at: 1, minutes: 30, kind: "food", note: "Dinner" }] };

  it("the plan shows planned breaks in the shape it writes them", () => {
    const ctx = buildPlanContext({ exerciseTypes: TYPES as any, phaseDefs: [{ id: "p-cap", name: "Capacity" }], templates: { "p-cap": [tpl] }, trainingBlocks: state().trainingBlocks, workouts: [], dismissedSessions: [], weekNotes: [], targetWeekIds: ["2026-W51"] });
    expect(ctx).toContain('"breaks":[{"after":1,"minutes":30,"kind":"food","note":"Dinner"}]');
  });

  it("a past session lists the breaks taken - with the notes switch only", () => {
    const w: Workout = {
      id: "w", status: "completed", date: "2026-12-08T17:00:00", weekId: "2026-W50", loadFactor: 300, notes: "Long evening",
      exercises: tpl.exercises, plannedBreaks: tpl.plannedBreaks,
      breaks: [
        { id: "x", startedAt: "2026-12-08T18:40:00", minutes: 34.6, at: 1, reason: "food", note: "pasta", plannedId: "b" },
        { id: "y", startedAt: "2026-12-08T19:50:00", minutes: 6, at: 2 },
      ],
    };
    const s = summarizeWorkout(w, TYPES as any);
    expect(s.breaks).toHaveLength(2);
    expect(s.breaks![0]).toMatch(/^after 1 item at \d\d:\d\d: food 35 min \(planned 30\) - pasta$/);
    expect(s.breaks![1]).toMatch(/^after 2 items at \d\d:\d\d: no reason given 6 min \(unplanned\)$/);
    expect(summarizeWorkout(w, TYPES as any, { logNotes: false, planNotes: false }).breaks).toBeUndefined();
    expect(breakSummary({ id: "z", startedAt: "nope", minutes: 3, at: 0, reason: "pain" }, undefined)).toBe("before the first item: pain 3 min (unplanned)");
  });

  it("the Food coach sees recent food breaks", () => {
    const w: Workout = { id: "w", status: "completed", date: "2026-12-08T17:00:00", weekId: "2026-W50", loadFactor: 0, notes: "Long evening", exercises: [], breaks: [{ id: "x", startedAt: "2026-12-08T18:40:00", minutes: 20, at: 1, reason: "food", note: "banana" }, { id: "y", startedAt: "2026-12-08T19:00:00", minutes: 5, at: 1, reason: "rest" }] };
    const text = buildNutritionContext({ habitDefs: [], habitEntries: [], goalSets: [], mealPlans: [], foodNotes: [], dailyMetrics: [], phaseDefs: [], trainingBlocks: [], workouts: [w] }, "2026-12-12");
    expect(text).toContain("FOOD BREAKS IN MY SESSIONS");
    expect(text).toContain("2026-12-08 Long evening: after 1 item");
    expect(text).toContain("food 20 min (unplanned) - banana");
    expect(text).not.toContain("rest 5 min");
  });

  it("the contract teaches breaks", () => {
    for (const key of ['"breaks"', '"after"', '"minutes"', '"kind"', '"food"', '"rest"', '"moving"', "BREAK"]) expect(AI_CHANGESET_INSTRUCTIONS, key).toContain(key);
    expect(AI_CHANGESET_INSTRUCTIONS).toContain(BREAKS_RULES);
    expect(AI_CHANGESET_INSTRUCTIONS).toContain('"breaks" replaces the session\'s planned breaks; [] removes them');
    // The example in it validates.
    const ex = JSON.parse(BREAKS_RULES.match(/\{ "after".*?\}/)![0]);
    expect(validateChangeSet({ phases: [{ action: "add", name: "X", sessions: [longSession({ breaks: [ex] })] }] }).valid).toBe(true);
  });
});
