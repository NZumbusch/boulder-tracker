import { describe, it, expect } from "vitest";
import type { Workout, WorkoutTemplate } from "../types";
import { validateChangeSet } from "./changeSet";
import { planChanges, type PlannerState } from "./changePlanner";
import { AI_CHANGESET_INSTRUCTIONS } from "./changeSetPrompt";
import { buildPlanContext } from "./planContext";
import { summarizeWorkout, timeSplitOf } from "./context";

let n = 0;
const ids = () => `id${++n}`;
const TYPES = [{ id: "hb", name: "Hangboard", category: "Fingers", parameters: ["sets" as const] }];
const tpl = (extra: Partial<WorkoutTemplate> = {}): WorkoutTemplate => ({ id: "t1", name: "Board", dayOfWeek: "Tuesday", exercises: [{ id: "s1", typeId: "hb", prescribed: { sets: 5 } }], ...extra });
function state(templates: WorkoutTemplate[] = [tpl()]): PlannerState {
  return {
    exerciseTypes: TYPES, analyticsCategories: [{ id: "c1", name: "Fingers", color: "x" }],
    phaseDefs: [{ id: "p", name: "Capacity", order: 1 }], templates: { p: templates },
    trainingBlocks: [], workouts: [], dismissedSessions: [], weekNotes: [], currentWeekId: "2026-W51",
  };
}
function plan(doc: unknown, s: PlannerState = state()) {
  const v = validateChangeSet(doc);
  if (!v.valid) throw new Error(JSON.stringify(v.issues));
  return planChanges(v.data!, s, undefined, ids);
}

describe("warm-up and changeover in the change set", () => {
  it("a new session takes them", () => {
    const r = plan({ phases: [{ action: "edit", name: "Capacity", sessions: [{ name: "Limit", warmup: { minutes: 15, notes: "Easy circuits\nBands" }, changeover: 4, exercises: [{ exerciseTypeName: "Hangboard", values: { sets: 3 } }] }] }] });
    const t = r.writes.templates!.p[0];
    expect(t.warmup).toEqual({ minutes: 15, notes: "Easy circuits\nBands" });
    expect(t.changeover).toBe(4);
  });

  it("an edit sets, changes and removes them, and says so", () => {
    const set = plan({ phases: [{ action: "edit", name: "Capacity", sessionChanges: [{ action: "edit", match: { name: "Board" }, set: { warmup: { minutes: 20, notes: "Traverses" }, changeover: 5 } }] }] });
    const t = set.writes.templates!.p[0];
    expect(t).toMatchObject({ warmup: { minutes: 20, notes: "Traverses" }, changeover: 5 });
    expect(set.items[0].details.join(" ")).toContain('warm-up — → 20 min "Traverses"');
    expect(set.items[0].details.join(" ")).toContain("changeover — → 5 min");
    const removed = plan({ phases: [{ action: "edit", name: "Capacity", sessionChanges: [{ action: "edit", match: { name: "Board" }, set: { warmup: null, changeover: null } }] }] }, state([t]));
    const r = removed.writes.templates!.p[0];
    expect(r.warmup).toBeUndefined();
    expect(r.changeover).toBeUndefined();
    expect(removed.items[0].details.join(" ")).toContain("warm-up removed");
  });

  it("refuses nonsense", () => {
    const bad = (warmup: unknown, changeover?: unknown) => validateChangeSet({ phases: [{ action: "add", name: "X", sessions: [{ name: "S", warmup, ...(changeover !== undefined ? { changeover } : {}), exercises: [] }] }] }).valid;
    expect(bad({ minutes: 0 })).toBe(false);
    expect(bad({})).toBe(false);
    expect(bad("bands")).toBe(false);
    expect(bad({ minutes: 10 }, 99)).toBe(false);
    expect(bad({ notes: "Bands" }, 2)).toBe(true);
  });

  it("the plan shows them in the shape the AI writes; the contract teaches them", () => {
    const ctx = buildPlanContext({ exerciseTypes: TYPES as any, phaseDefs: [{ id: "p", name: "Capacity" }], templates: { p: [tpl({ warmup: { minutes: 15, notes: "Bands" }, changeover: 3 })] }, trainingBlocks: [], workouts: [], dismissedSessions: [], weekNotes: [], targetWeekIds: ["2026-W51"] });
    expect(ctx).toContain('"warmup":{"minutes":15,"notes":"Bands"}');
    expect(ctx).toContain('"changeover":3');
    for (const key of ['"warmup"', '"changeover"', "NOT as warm-up exercises", '"warmup": null']) expect(AI_CHANGESET_INSTRUCTIONS, key).toContain(key);
  });

  it("a past session says where its time went", () => {
    const w: Workout = {
      id: "w", status: "completed", date: "2026-12-15T18:00:00", weekId: "2026-W51", loadFactor: 0, exercises: [],
      segments: [
        { kind: "warmup", start: "2026-12-15T18:00:00", minutes: 14.2 },
        { kind: "exercise", start: "2026-12-15T18:14:00", minutes: 50, slotId: "a" },
        { kind: "changeover", start: "2026-12-15T19:04:00", minutes: 4 },
        { kind: "exercise", start: "2026-12-15T19:08:00", minutes: 48, slotId: "b" },
        { kind: "break", start: "2026-12-15T19:56:00", minutes: 0.3 },
      ],
    };
    expect(timeSplitOf(w)).toBe("warm-up 14m, exercises 98m, changeovers 4m");
    expect(summarizeWorkout(w, TYPES as any).timeSplit).toBe("warm-up 14m, exercises 98m, changeovers 4m");
    expect(summarizeWorkout({ ...w, segments: undefined }, TYPES as any).timeSplit).toBeUndefined();
  });
});
