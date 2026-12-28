import { describe, it, expect } from "vitest";
import type { Workout, WorkoutTemplate } from "../types";
import { validateChangeSet } from "./changeSet";
import { planChanges, planWithSelection, allItemIds, type PlannerState } from "./changePlanner";
import { AI_CHANGESET_INSTRUCTIONS, LOGGED_RULES } from "./changeSetPrompt";

let n = 0;
const ids = () => `id${++n}`;
const TYPES = [
  { id: "fb", name: "Free Bouldering", category: "Climbing", parameters: ["duration" as const] },
  { id: "sw", name: "Spray Wall", category: "Climbing", parameters: ["duration" as const] },
];
// Thursday 24 Dec 2026, in the evening: the session that afternoon is over.
const NOW = new Date(2026, 11, 24, 21, 0);
const BOARD: WorkoutTemplate = { id: "t-thu", name: "Limit bouldering", dayOfWeek: "Thursday", startTime: "17:00", plannedDuration: 120, exercises: [{ id: "s", typeId: "fb", prescribed: { duration: 90 } }] };

function state(workouts: Workout[] = [], templates: WorkoutTemplate[] = [BOARD]): PlannerState {
  return {
    exerciseTypes: TYPES, analyticsCategories: [{ id: "c1", name: "Climbing", color: "x" }],
    phaseDefs: [{ id: "p-cap", name: "Capacity", order: 1 }], templates: { "p-cap": templates },
    trainingBlocks: [{ id: "b", name: "Capacity", phaseId: "p-cap", startDate: "2026-12-07", endDate: "2027-01-31" }],
    workouts, dismissedSessions: [], weekNotes: [], currentWeekId: "2026-W52", today: "2026-12-24", now: NOW,
  };
}
function plan(doc: unknown, s: PlannerState = state()) {
  const v = validateChangeSet(doc);
  if (!v.valid) throw new Error(JSON.stringify(v.issues));
  return planChanges(v.data!, s, undefined, ids);
}
const fourHours = (extra: Record<string, unknown> = {}) => ({
  date: "2026-12-24", startTime: "13:00", minutes: 240, name: "Bouldering", notes: "Felt strong, skin gave out at the end",
  exercises: [{ exerciseTypeName: "Free Bouldering", values: { duration: 100 } }, { exerciseTypeName: "Spray Wall", values: { duration: 30 } }, { exerciseTypeName: "Free Bouldering", values: { duration: 50 } }],
  breaks: [{ after: 2, minutes: 45, kind: "food", note: "Pasta" }],
  warmup: { minutes: 15 },
  ...extra,
});

describe("validating a session already done", () => {
  it("needs a date, minutes and a name", () => {
    expect(validateChangeSet({ logged: [fourHours({ date: undefined })] }).valid).toBe(false);
    expect(validateChangeSet({ logged: [fourHours({ date: "Thursday" })] }).valid).toBe(false);
    expect(validateChangeSet({ logged: [fourHours({ minutes: 0 })] }).valid).toBe(false);
    expect(validateChangeSet({ logged: [fourHours({ minutes: 800 })] }).valid).toBe(false);
    expect(validateChangeSet({ logged: [fourHours({ name: "" })] }).valid).toBe(false);
    const v = validateChangeSet({ logged: [fourHours({ minutes: 239.6, replaces: { dayOfWeek: "Thursday" } })] });
    expect(v.valid).toBe(true);
    expect(v.data!.logged![0]).toMatchObject({ date: "2026-12-24", startTime: "13:00", minutes: 240, name: "Bouldering", warmup: { minutes: 15 }, replaces: { dayOfWeek: "Thursday" } });
    expect(v.data!.logged![0].breaks).toEqual([{ after: 2, minutes: 45, kind: "food", note: "Pasta" }]);
  });

  it("is a change set on its own (nothing else needed)", () => {
    expect(validateChangeSet({ logged: [fourHours()] }).valid).toBe(true);
    expect(allItemIds(validateChangeSet({ logged: [fourHours(), fourHours()] }).data!)).toEqual(new Set(["logged-0", "logged-1"]));
  });
});

describe("planning a session already done", () => {
  it("is saved done and unrated: what was done as logged values, breaks taken, training time without the breaks", () => {
    const r = plan({ logged: [fourHours()] });
    const [w] = r.writes.logged!;
    expect(w).toMatchObject({ status: "completed", weekId: "2026-W52", dayOfWeek: "Thursday", startTime: "13:00", notes: "Bouldering", logNotes: "Felt strong, skin gave out at the end", loadFactor: 0, actualDuration: 195, warmup: { minutes: 15 }, blockId: "b" });
    expect(new Date(w.date!).getHours()).toBe(13);
    expect(w.exercises.map((s) => [s.typeId, s.logged?.duration, s.prescribed])).toEqual([["fb", 100, undefined], ["sw", 30, undefined], ["fb", 50, undefined]]);
    expect(w.breaks).toHaveLength(1);
    expect(w.breaks![0]).toMatchObject({ at: 2, minutes: 45, reason: "food", note: "Pasta" });
    // 15 min warm-up + two thirds of the 180 min after it = 135 min in: 15:15.
    expect(new Date(w.breaks![0].startedAt).getHours() * 60 + new Date(w.breaks![0].startedAt).getMinutes()).toBe(15 * 60 + 15);
    const item = r.items.find((i) => i.id === "logged-0")!;
    expect(item.section).toBe("log");
    expect(item.title).toBe("Done: Thu 2026-12-24 · Bouldering");
    expect(item.details).toContain("13:00, 240 min (195 min training, 45 min of breaks)");
    expect(item.details).toContain("not rated yet - rate it in the app for its load");
    expect(item.errors).toEqual([]);
    // Nothing about the plan changes.
    expect(r.writes.weeks).toEqual([]);
  });

  it("refuses a day that hasn't happened yet", () => {
    const r = plan({ logged: [fourHours({ date: "2026-12-26" })] });
    expect(r.items[0].errors[0]).toContain("hasn't happened yet");
    expect(r.writes.logged).toBeUndefined();
    // Today, later than now, is the future too.
    expect(plan({ logged: [fourHours({ startTime: "22:30" })] }).items[0].errors[0]).toContain("hasn't happened yet");
  });

  it("refuses breaks that fill the whole session", () => {
    const r = plan({ logged: [fourHours({ minutes: 40 })] });
    expect(r.items[0].errors[0]).toContain("breaks included");
    expect(r.writes.logged).toBeUndefined();
  });

  it("an unknown exercise is an error on its item; a new one added in the same answer is a dependency", () => {
    const bad = plan({ logged: [fourHours({ exercises: [{ exerciseTypeName: "Moonboard", values: { duration: 60 } }] })] });
    expect(bad.items[0].errors.join(" ")).toContain("Moonboard");
    const ok = plan({ exerciseTypes: [{ action: "add", name: "Moonboard", categoryName: "Climbing" }], logged: [fourHours({ exercises: [{ exerciseTypeName: "Moonboard", values: { duration: 60 } }] })] });
    const item = ok.items.find((i) => i.id === "logged-0")!;
    expect(item.dependsOn).toEqual(["exercise-0"]);
    // The new type tracks what the log used.
    expect(ok.writes.exerciseTypes!.find((t) => t.name === "Moonboard")!.parameters).toEqual(["duration"]);
    // Unticking the new exercise unticks the session with it.
    const sel = planWithSelection(validateChangeSet({ exerciseTypes: [{ action: "add", name: "Moonboard", categoryName: "Climbing" }], logged: [fourHours({ exercises: [{ exerciseTypeName: "Moonboard", values: { duration: 60 } }] })] }).data!, state(), new Set(["logged-0"]), ids);
    expect(sel.selected.has("logged-0")).toBe(false);
  });

  it("a circuit as done keeps its group; breaks count it once", () => {
    const r = plan({ logged: [fourHours({ exercises: [{ exerciseTypeName: "Free Bouldering", values: { duration: 60 } }, { circuit: { name: "Spray laps", rounds: 3 }, exercises: [{ exerciseTypeName: "Spray Wall", values: { duration: 5 } }, { exerciseTypeName: "Free Bouldering", values: { duration: 5 } }] }], breaks: [{ after: 1, minutes: 20, kind: "rest" }] })] });
    const [w] = r.writes.logged!;
    expect(w.groups).toHaveLength(1);
    expect(w.exercises.filter((s) => s.groupId === w.groups![0].id)).toHaveLength(2);
    expect(w.breaks![0].at).toBe(1);
  });

  it("instead of a planned session: it takes that one's id, so the plan shows it done, not missed", () => {
    const r = plan({ logged: [fourHours({ replaces: { name: "Limit bouldering" } })] });
    const [w] = r.writes.logged!;
    // The Thursday session is projected from the phase: its projected id.
    expect(w.id).toBe("prov:2026-W52:t-thu");
    expect(w.plannedDuration).toBe(120);
    expect(r.items[0].details.some((d) => d.includes("instead of the planned"))).toBe(true);
  });

  it("instead of a stored planned session: the same id, and a week planned in the same answer drops it", () => {
    const stored: Workout = { id: "w-thu", status: "planned", date: null, weekId: "2026-W52", dayOfWeek: "Thursday", notes: "Limit bouldering", loadFactor: 0, exercises: [] };
    expect(plan({ logged: [fourHours({ replaces: { dayOfWeek: "Thursday" } })] }, state([stored])).writes.logged![0].id).toBe("w-thu");
    const r = plan({ weeks: [{ week: "2026-W52", sessions: [{ name: "Limit bouldering", dayOfWeek: "Thursday", exercises: [] }, { name: "Recovery", dayOfWeek: "Saturday", exercises: [] }] }], logged: [fourHours({ replaces: { name: "Limit bouldering" } })] });
    const planned = r.writes.weeks[0].planned!;
    expect(planned.map((p) => p.notes)).toEqual(["Recovery"]);
    expect(r.writes.logged![0].id).not.toMatch(/^prov:/);
  });

  it("warns when nothing matches what it replaces, or the same session is logged already", () => {
    const done: Workout = { id: "d", status: "completed", date: new Date(2026, 11, 24, 13).toISOString(), weekId: "2026-W52", dayOfWeek: "Thursday", notes: "Bouldering", loadFactor: 300, exercises: [] };
    const r = plan({ logged: [fourHours({ replaces: { name: "Hangboard" } })] }, state([done]));
    const warnings = r.items[0].warnings.join(" ");
    expect(warnings).toContain("logged as an extra session");
    expect(warnings).toContain("already logged");
    expect(r.writes.logged).toHaveLength(1);
  });

  it("an unticked one writes nothing", () => {
    const v = validateChangeSet({ logged: [fourHours()] }).data!;
    expect(planChanges(v, state(), new Set(), ids).writes.logged).toBeUndefined();
  });
});

describe("the prompt teaches it", () => {
  it("names every field the validator reads", () => {
    for (const key of ['"logged"', '"date"', '"minutes"', '"startTime"', '"name"', '"notes"', '"place"', '"warmup"', '"exercises"', '"breaks"', '"replaces"']) expect(LOGGED_RULES, key).toContain(key);
    expect(AI_CHANGESET_INSTRUCTIONS).toContain(LOGGED_RULES);
    expect(AI_CHANGESET_INSTRUCTIONS).toContain('"weeks", then "logged"');
    expect(LOGGED_RULES).toContain("NOT RATED");
  });
});
