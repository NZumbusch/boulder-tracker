import { describe, it, expect } from "vitest";
import type { ExerciseSlot, Workout, WorkoutTemplate } from "../types";
import { validateChangeSet } from "./changeSet";
import { planChanges, planWithSelection, allItemIds, type PlannerState } from "./changePlanner";
import { blockFirstWeekId, blockLastWeekId } from "../planning/trainingBlocks";

let n = 0;
const ids = () => `id${++n}`;
const slot = (typeId: string, prescribed: Record<string, unknown>): ExerciseSlot => ({ id: ids(), typeId, activeParameters: [], prescribed }) as ExerciseSlot;

function state(): PlannerState {
  const capacity: WorkoutTemplate[] = [
    { id: "t-board", name: "Board", dayOfWeek: "Monday", description: "Warm up well", exercises: [slot("hb", { sets: 5, weight: 10 })] },
    { id: "t-volume", name: "Volume", dayOfWeek: "Thursday", exercises: [slot("lb", { duration: 60 }), slot("core", { sets: 3 })] },
  ];
  const w39: Workout[] = [
    { id: "w39-board", status: "planned", date: null, weekId: "2026-W39", dayOfWeek: "Monday", notes: "Board (edited)", loadFactor: 0, exercises: [slot("hb", { sets: 4 })] } as Workout,
    { id: "w39-done", status: "completed", date: "2026-09-22", weekId: "2026-W39", dayOfWeek: "Tuesday", notes: "Bonus", loadFactor: 100, exercises: [] } as Workout,
  ];
  return {
    exerciseTypes: [
      { id: "hb", name: "Hangboard", category: "Fingers", parameters: ["sets", "weight"] },
      { id: "lb", name: "Limit Bouldering", category: "Power", parameters: ["duration"] },
      { id: "core", name: "Core", category: "Strength", parameters: ["sets"] },
    ],
    analyticsCategories: [{ id: "c1", name: "Fingers", color: "x" }, { id: "c2", name: "Power", color: "y" }],
    phaseDefs: [{ id: "p-cap", name: "Capacity", order: 1 }, { id: "p-del", name: "Deload", order: 2 }],
    templates: { "p-cap": capacity, "p-del": [] },
    trainingBlocks: [{ id: "b-cap", name: "Capacity", phaseId: "p-cap", startDate: "2026-09-14", endDate: "2026-10-25" }],
    workouts: w39,
    dismissedSessions: [{ id: "prov:2026-W39:*", weekId: "2026-W39" }],
    weekNotes: [{ weekId: "2026-W40", text: "Mine" }],
    currentWeekId: "2026-W39",
  };
}

function plan(doc: unknown, selected?: Set<string>) {
  const v = validateChangeSet(doc);
  if (!v.valid) throw new Error(JSON.stringify(v.issues));
  return planChanges(v.data!, state(), selected, ids);
}

describe("planChanges - exercise types", () => {
  it("adds a type, inferring what it tracks from how the plan uses it", () => {
    const r = plan({
      exerciseTypes: [{ action: "add", name: "Max Hangs 7s", categoryName: "fingers" }],
      phases: [{ action: "edit", name: "Capacity", sessionChanges: [{ action: "edit", match: { dayOfWeek: "Monday" }, exerciseChanges: [{ action: "add", exercise: { exerciseTypeName: "max hangs 7s", values: { sets: 6, timeOn: 7 } } }] }] }],
    });
    const added = r.writes.exerciseTypes!.find((t) => t.name === "Max Hangs 7s")!;
    expect(added.category).toBe("Fingers");
    expect(added.parameters.sort()).toEqual(["sets", "timeOn"]);
    expect(r.items[1].dependsOn).toEqual(["exercise-0"]);
  });

  it("refuses to add a type that exists, and to edit one that doesn't", () => {
    const r = plan({ exerciseTypes: [{ action: "add", name: "hangboard" }, { action: "edit", name: "Nope", rename: "X" }] });
    expect(r.items[0].errors[0]).toContain("already in your exercise list");
    expect(r.items[1].errors[0]).toContain("No exercise called");
  });

  it("renames and archives", () => {
    const r = plan({ exerciseTypes: [{ action: "edit", name: "Core", rename: "Core Circuit" }, { action: "archive", name: "Hangboard" }] });
    expect(r.writes.exerciseTypes!.find((t) => t.id === "core")!.name).toBe("Core Circuit");
    expect(r.writes.exerciseTypes!.find((t) => t.id === "hb")!.archived).toBe(true);
    expect(r.items[1].warnings[0]).toContain("Still used");
  });

  it("adds a type with its group and how-to", () => {
    const r = plan({ exerciseTypes: [{ action: "add", name: "Pigeon pose", group: "Stretching", description: "Front shin across, hips square." }] });
    const added = r.writes.exerciseTypes!.find((t) => t.name === "Pigeon pose")!;
    expect(added.group).toBe("Stretching");
    expect(added.description).toBe("Front shin across, hips square.");
    expect(r.items[0].details).toContain("group Stretching");
  });

  it("edits only a group or a how-to", () => {
    const r = plan({ exerciseTypes: [{ action: "edit", name: "Core", description: "Slow and controlled." }, { action: "edit", name: "Hangboard", group: "Fingerboard" }] });
    expect(r.writes.exerciseTypes!.find((t) => t.id === "core")!.description).toBe("Slow and controlled.");
    expect(r.writes.exerciseTypes!.find((t) => t.id === "hb")!.group).toBe("Fingerboard");
    expect(r.items.every((i) => i.errors.length === 0)).toBe(true);
  });

  it("re-adding an archived type restores it instead of making a duplicate", () => {
    const v = validateChangeSet({ exerciseTypes: [{ action: "add", name: "hangboard", description: "Open hand." }] });
    const s = state();
    s.exerciseTypes = s.exerciseTypes.map((t) => (t.id === "hb" ? { ...t, archived: true } : t));
    const r = planChanges(v.data!, s, undefined, ids);
    const hangboards = r.writes.exerciseTypes!.filter((t) => t.name.toLowerCase() === "hangboard");
    expect(hangboards).toHaveLength(1);
    expect(hangboards[0].id).toBe("hb");
    expect(hangboards[0].archived).toBeUndefined();
    expect(hangboards[0].description).toBe("Open hand.");
    expect(r.items[0].title).toContain("restore");
  });
});

describe("planChanges - phases", () => {
  it("edits one exercise in one session of the typical week, with a readable diff", () => {
    const r = plan({ phases: [{ action: "edit", name: "Capacity", sessionChanges: [{ action: "edit", match: { name: "board" }, set: { plannedDuration: 75 }, exerciseChanges: [{ action: "edit", match: { exerciseTypeName: "Hangboard" }, values: { sets: 6, weight: null } }] }] }] });
    const board = r.writes.templates!["p-cap"].find((t) => t.name === "Board")!;
    expect(board.plannedDuration).toBe(75);
    expect(board.exercises[0].prescribed).toEqual({ sets: 6 });
    expect(board.description).toBe("Warm up well");
    expect(r.items[0].details.join("\n")).toContain("sets 5 → 6, weight 10 → —");
  });

  it("adds a phase with sessions and notes, and can replace or remove sessions", () => {
    const r = plan({
      phases: [
        { action: "add", name: "Power", sessions: [{ name: "Limit", dayOfWeek: "Tuesday", notes: "Long rests", exercises: [{ exerciseTypeName: "Limit Bouldering", values: { duration: 45 } }] }] },
        { action: "edit", name: "Capacity", sessionChanges: [{ action: "remove", match: { dayOfWeek: "Thursday" } }] },
      ],
    });
    const power = r.writes.phaseDefs!.find((p) => p.name === "Power")!;
    expect(r.writes.templates![power.id][0]).toMatchObject({ name: "Limit", description: "Long rests" });
    expect(r.writes.templates!["p-cap"].map((t) => t.name)).toEqual(["Board"]);
  });

  it("reports an ambiguous or missing session instead of guessing", () => {
    const r = plan({ phases: [{ action: "edit", name: "Capacity", sessionChanges: [{ action: "remove", match: { name: "Nope" } }] }] });
    expect(r.items[0].errors[0]).toContain("no session matches");
  });

  it("archives a deleted phase and warns that weeks still use it", () => {
    const r = plan({ phases: [{ action: "delete", name: "Capacity" }] });
    expect(r.writes.phaseDefs!.find((p) => p.id === "p-cap")!.archived).toBe(true);
    expect(r.items[0].warnings[0]).toContain("Still assigned");
  });
});

describe("planChanges - weeks", () => {
  it("assigns a new phase to a range: carves the old block, weeks follow the phase", () => {
    const r = plan({
      phases: [{ action: "add", name: "Power", sessions: [{ name: "Limit", dayOfWeek: "Tuesday", exercises: [] }] }],
      weeks: [{ from: "2026-W40", to: "2026-W41", phase: "Power", blockNotes: "Peak" }],
    });
    const blocks = r.writes.trainingBlocks!;
    expect(blocks.map((b) => `${b.name}:${blockFirstWeekId(b)}-${blockLastWeekId(b)}`).sort()).toEqual(["Capacity:2026-W38-2026-W39", "Capacity:2026-W42-2026-W43", "Power:2026-W40-2026-W41"]);
    expect(blocks.find((b) => b.name === "Power")!.notes).toBe("AI: Peak");
    expect(r.writes.weeks).toEqual([
      { weekId: "2026-W40", planned: null },
      { weekId: "2026-W41", planned: null },
    ]);
    const week = r.items.find((i) => i.section === "week")!;
    expect(week.dependsOn).toEqual(["phase-0"]);
    expect(week.details).toContain("phase Capacity → Power");
    expect(week.details).toContain("each week: + Tue Limit (0 exercises)");
  });

  it("a phase for exact days carves the block there and touches no session", () => {
    // 2026-10-07 is a Wednesday of W41: Capacity (14 Sep - 25 Oct) is cut around Wed 7 - Tue 13 Oct.
    const r = plan({
      phases: [{ action: "add", name: "Power", sessions: [{ name: "Limit", dayOfWeek: "Tuesday", exercises: [] }] }],
      weeks: [{ fromDate: "2026-10-07", toDate: "2026-10-13", phase: "Power", blockNotes: "Peak" }],
    });
    expect(r.writes.trainingBlocks!.map((b) => `${b.name}:${b.startDate}..${b.endDate}`).sort()).toEqual(["Capacity:2026-09-14..2026-10-06", "Capacity:2026-10-14..2026-10-25", "Power:2026-10-07..2026-10-13"]);
    expect(r.writes.trainingBlocks!.find((b) => b.name === "Power")!.notes).toBe("AI: Peak");
    expect(r.writes.weeks).toEqual([]); // sessions are left to follow their phase, or stay as saved
    expect(r.items.find((i) => i.section === "week")!.details).toContain("phase Capacity → Power from 2026-10-07 to 2026-10-13");
  });

  it("says how many saved sessions on those days stay as they are", () => {
    const s = state();
    s.workouts = [...s.workouts, { id: "x", status: "planned", date: null, weekId: "2026-W41", dayOfWeek: "Thursday", notes: "Mine", loadFactor: 0, exercises: [] } as Workout, { id: "y", status: "planned", date: null, weekId: "2026-W41", dayOfWeek: "Monday", notes: "Other", loadFactor: 0, exercises: [] } as Workout];
    const v = validateChangeSet({ weeks: [{ fromDate: "2026-10-07", toDate: "2026-10-13", phase: "Deload" }] });
    const r = planChanges(v.data!, s, undefined, ids);
    expect(r.items[0].details.join("\n")).toContain("1 planned session you already changed on those days stays as it is");
  });

  it("a phase for days needs the phase to exist", () => {
    const r = plan({ weeks: [{ fromDate: "2026-10-07", toDate: "2026-10-13", phase: "Nope" }] });
    expect(r.items[0].errors[0]).toContain('No phase called "Nope"');
    expect(r.writes.trainingBlocks).toBeUndefined();
  });

  it("a week that just follows a phase stores nothing, even around completed sessions", () => {
    const r = plan({ weeks: [{ week: "2026-W39", phase: "Deload" }] });
    const w = r.writes.weeks[0];
    expect(w.planned).toBeNull(); // the week has a completed session, which stays; nothing else is stored
    expect(r.items[0].warnings.join(" ")).toContain("had hand edits");
    expect(r.items[0].details.join(" ")).toContain("1 completed session(s) kept");
  });

  it("spells out a week, replacing its planned sessions and carrying session notes", () => {
    const r = plan({ weeks: [{ week: "2026-W39", sessions: [{ name: "Easy", dayOfWeek: "Friday", notes: "Keep it light", exercises: [{ exerciseTypeName: "Core", values: { sets: 2 } }] }] }] });
    const w = r.writes.weeks[0];
    expect(w.planned!.map((s) => [s.notes, s.description])).toEqual([["Easy", "Keep it light"]]);
    expect(w.planned![0].plannedLoad).toBeGreaterThan(0);
  });

  it("edits a provisional week on top of the phase's (edited) typical week", () => {
    const r = plan({
      phases: [{ action: "edit", name: "Capacity", sessionChanges: [{ action: "edit", match: { dayOfWeek: "Monday" }, set: { name: "Fingers" } }] }],
      weeks: [{ week: "2026-W40", sessionChanges: [{ action: "edit", match: { name: "Fingers" }, exerciseChanges: [{ action: "remove", match: { exerciseTypeName: "Hangboard" } }] }] }],
    });
    const planned = r.writes.weeks[0].planned!;
    expect(planned.map((s) => s.notes)).toEqual(["Fingers", "Volume"]);
    expect(planned[0].exercises).toEqual([]);
    expect(planned[0].description).toBe("Warm up well");
  });

  it("adds a week note after the user's own, without touching the week's sessions", () => {
    const r = plan({ weeks: [{ week: "2026-W40", notes: "Travelling Thu" }] });
    expect(r.writes.weekNotes).toEqual([{ weekId: "2026-W40", text: "Mine\n\nAI: Travelling Thu" }]);
    expect(r.writes.weeks).toEqual([]);
  });

  it("flags an unknown phase or exercise", () => {
    const r = plan({ weeks: [{ week: "2026-W40", phase: "Nope" }, { week: "2026-W41", sessions: [{ name: "X", exercises: [{ exerciseTypeName: "Juggling", values: {} }] }] }] });
    expect(r.items[0].errors[0]).toContain('No phase called "Nope"');
    expect(r.items[1].errors[0]).toContain('Unknown exercise "Juggling"');
  });
});

describe("planChanges - analytics categories", () => {
  it("adds a category with the next free colour, and an exercise can move into it in the same change set", () => {
    const r = plan({
      categories: [{ action: "add", name: "Mobility" }],
      exerciseTypes: [{ action: "edit", name: "Core", categoryName: "mobility" }],
    });
    const added = r.writes.analyticsCategories!.find((c) => c.name === "Mobility")!;
    expect(added.color).not.toBe("x");
    expect(r.writes.exerciseTypes!.find((t) => t.name === "Core")!.category).toBe("Mobility");
    expect(r.items.find((i) => i.id === "exercise-0")!.dependsOn).toEqual(["category-0"]);
  });

  it("unticking the new category leaves the exercise where it was, with a warning, and a rename moves its exercises", () => {
    const doc = { categories: [{ action: "add", name: "Mobility" }], exerciseTypes: [{ action: "edit", name: "Core", categoryName: "Mobility" }] };
    const off = plan(doc, new Set(["exercise-0"]));
    expect(off.writes.analyticsCategories).toBeUndefined();
    expect(off.items.find((i) => i.id === "exercise-0")!.warnings.join(" ")).toMatch(/unticked/);
    const renamed = plan({ categories: [{ action: "rename", name: "Power", rename: "Limit work" }] });
    expect(renamed.writes.analyticsCategories!.map((c) => c.name)).toEqual(["Fingers", "Limit work"]);
    expect(renamed.writes.exerciseTypes!.find((t) => t.id === "lb")!.category).toBe("Limit work");
  });

  it("refuses a duplicate or unknown category, and archives with a warning while exercises use it", () => {
    expect(plan({ categories: [{ action: "add", name: "fingers" }] }).items[0].errors).toHaveLength(1);
    expect(plan({ categories: [{ action: "archive", name: "Nope" }] }).items[0].errors).toHaveLength(1);
    const arch = plan({ categories: [{ action: "archive", name: "Fingers" }] });
    expect(arch.items[0].warnings.join(" ")).toMatch(/1 exercise/);
    expect(arch.writes.analyticsCategories!.find((c) => c.name === "Fingers")!.archived).toBe(true);
  });
});

describe("planWithSelection", () => {
  const doc = {
    exerciseTypes: [{ action: "add", name: "Max Hangs 7s" }],
    phases: [{ action: "add", name: "Power", sessions: [{ name: "Limit", exercises: [{ exerciseTypeName: "Max Hangs 7s", values: { sets: 5 } }] }] }],
    weeks: [{ week: "2026-W40", phase: "Power" }, { week: "2026-W41", notes: "Independent" }],
  };

  it("unticks everything that depends on an unticked change, and nothing else", () => {
    const set = validateChangeSet(doc).data!;
    const requested = allItemIds(set);
    requested.delete("exercise-0");
    const r = planWithSelection(set, state(), requested, ids);
    expect([...r.selected].sort()).toEqual(["week-1"]);
    expect(r.items.find((i) => i.id === "phase-0")!.errors[0]).toContain("which is unticked");
    expect(r.writes.weekNotes).toHaveLength(1);
    expect(r.writes.trainingBlocks).toBeUndefined();
  });

  it("applies everything when all is ticked and valid", () => {
    const set = validateChangeSet(doc).data!;
    const r = planWithSelection(set, state(), allItemIds(set), ids);
    expect(r.selected.size).toBe(4);
    expect(r.writes.exerciseTypes).toBeDefined();
    expect(r.writes.trainingBlocks).toBeDefined();
  });
});

describe("planChanges - circuits survive edits", () => {
  function groupedPlan(doc: unknown) {
    const s = state();
    const volume = s.templates["p-cap"][1];
    s.templates["p-cap"][1] = {
      ...volume,
      exercises: volume.exercises.map((e) => ({ ...e, groupId: "g1" })),
      groups: [{ id: "g1", name: "Core circuit", rounds: 3, transition: 15 }],
    };
    const v = validateChangeSet(doc);
    if (!v.valid) throw new Error(JSON.stringify(v.issues));
    return planChanges(v.data!, s, undefined, ids);
  }

  it("keeps a template's groups when the session is edited", () => {
    const r = groupedPlan({ phases: [{ action: "edit", name: "Capacity", sessionChanges: [{ action: "edit", match: { name: "Volume" }, set: { startTime: "07:00" } }] }] });
    const volume = r.writes.templates!["p-cap"].find((t) => t.name === "Volume")!;
    expect(volume.groups).toEqual([{ id: "g1", name: "Core circuit", rounds: 3, transition: 15 }]);
    expect(volume.exercises.every((e) => e.groupId === "g1")).toBe(true);
  });

  it("puts an exercise added between two members into their group", () => {
    const r = groupedPlan({ phases: [{ action: "edit", name: "Capacity", sessionChanges: [{ action: "edit", match: { name: "Volume" }, exerciseChanges: [{ action: "add", position: 2, exercise: { exerciseTypeName: "Hangboard", values: { sets: 3 } } }] }] }] });
    const volume = r.writes.templates!["p-cap"].find((t) => t.name === "Volume")!;
    expect(volume.exercises.map((e) => e.groupId)).toEqual(["g1", "g1", "g1"]);
  });
});

describe("planChanges - circuits", () => {
  function withLibrary(doc: unknown) {
    const s = state();
    s.circuits = [{ id: "c-core", name: "Core A", rounds: 3, transition: 15, roundRest: 60, exercises: [{ id: "cs1", typeId: "core", prescribed: { sets: 1 } }] }];
    const v = validateChangeSet(doc);
    if (!v.valid) throw new Error(JSON.stringify(v.issues));
    return planWithSelection(v.data!, s, allItemIds(v.data!), ids);
  }
  const week = (sessions: unknown) => ({ weeks: [{ week: "2026-W40", sessions }] });

  it("spells a circuit out in a session as a group of its exercises", () => {
    const r = withLibrary(week([{ name: "Strength", exercises: [
      { exerciseTypeName: "Hangboard", values: { sets: 5 } },
      { circuit: { name: "Antagonists", rounds: 4, transition: 15, roundRest: 90 }, exercises: [{ exerciseTypeName: "Core", values: {} }, { exerciseTypeName: "Limit Bouldering", values: {} }] },
    ] }]));
    const w = r.writes.weeks[0].planned![0];
    expect(w.groups).toEqual([expect.objectContaining({ name: "Antagonists", rounds: 4, transition: 15, roundRest: 90 })]);
    expect(w.exercises.map((e) => !!e.groupId)).toEqual([false, true, true]);
  });

  it("copies a saved circuit in by name, re-timed, and remembers where it came from", () => {
    const r = withLibrary(week([{ name: "Core day", exercises: [{ circuit: "core a", rounds: 4 }] }]));
    const w = r.writes.weeks[0].planned![0];
    expect(w.groups![0]).toMatchObject({ name: "Core A", rounds: 4, transition: 15, roundRest: 60, circuitId: "c-core" });
    expect(w.exercises[0].id).not.toBe("cs1");
  });

  it("reports a circuit that isn't saved", () => {
    const r = withLibrary(week([{ name: "X", exercises: [{ circuit: "Nope" }] }]));
    expect(r.items[0].errors[0]).toContain('No saved circuit called "Nope"');
  });

  it("adds a circuit to the library that sessions in the same change set can use - and unticks them with it", () => {
    const doc = {
      circuits: [{ action: "add", name: "Pull superset", rounds: 4, roundRest: 60, exercises: [{ exerciseTypeName: "Hangboard", values: { reps: 6 } }] }],
      ...week([{ name: "Pull", exercises: [{ circuit: "Pull superset" }] }]),
    };
    const r = withLibrary(doc);
    expect(r.writes.circuits!.map((c) => c.name)).toEqual(["Core A", "Pull superset"]);
    expect(r.items.find((i) => i.id === "week-0")!.dependsOn).toEqual(["circuit-0"]);

    const v = validateChangeSet(doc);
    const s = state();
    const unticked = planWithSelection(v.data!, s, new Set(["week-0"]), ids);
    expect(unticked.selected.has("week-0")).toBe(false);
  });

  it("edits and removes circuits inside a session, and progresses one", () => {
    const s = state();
    const volume = s.templates["p-cap"][1];
    s.templates["p-cap"][1] = { ...volume, exercises: volume.exercises.map((e) => ({ ...e, groupId: "g1" })), groups: [{ id: "g1", name: "Core circuit", rounds: 3 }] };
    const run = (exerciseChanges: unknown[]) => {
      const v = validateChangeSet({ phases: [{ action: "edit", name: "Capacity", sessionChanges: [{ action: "edit", match: { name: "Volume" }, exerciseChanges }] }] });
      if (!v.valid) throw new Error(JSON.stringify(v.issues));
      return planChanges(v.data!, s, undefined, ids);
    };
    const edited = run([{ action: "editCircuit", circuit: "core circuit", set: { rounds: 4, roundRest: 60 } }]);
    const t = edited.writes.templates!["p-cap"].find((x) => x.name === "Volume")!;
    expect(t.groups).toEqual([{ id: "g1", name: "Core circuit", rounds: 4, roundRest: 60 }]);
    expect(edited.items[0].details.join("\n")).toContain("rounds 3 → 4");

    const removed = run([{ action: "removeCircuit", circuit: "Core circuit" }]);
    const r = removed.writes.templates!["p-cap"].find((x) => x.name === "Volume")!;
    expect(r.exercises).toEqual([]);
    expect(r.groups).toBeUndefined();
  });

  it("edits and deletes saved circuits", () => {
    const r = withLibrary({ circuits: [{ action: "edit", name: "Core A", rounds: 4, rename: "Core B" }] });
    expect(r.writes.circuits).toEqual([expect.objectContaining({ id: "c-core", name: "Core B", rounds: 4 })]);
    const d = withLibrary({ circuits: [{ action: "delete", name: "Core A" }] });
    expect(d.writes.circuits).toEqual([]);
  });
});

describe("planChanges - breaks stay after their exercise", () => {
  it("removing an exercise before a planned break doesn't move the break to after another one", () => {
    const st = state();
    st.templates["p-cap"][1] = { id: "t-volume", name: "Volume", dayOfWeek: "Thursday", exercises: [slot("hb", { sets: 3 }), slot("lb", { duration: 60 }), slot("core", { sets: 3 })], plannedBreaks: [{ id: "pb", at: 2, minutes: 20, kind: "food" }] };
    const v = validateChangeSet({ phases: [{ action: "edit", name: "Capacity", sessionChanges: [{ action: "edit", match: { name: "Volume" }, exerciseChanges: [{ action: "remove", match: { exerciseTypeName: "Hangboard" } }] }] }] });
    const r = planChanges(v.data!, st, undefined, ids);
    const volume = r.writes.templates!["p-cap"].find((t) => t.name === "Volume")!;
    expect(volume.exercises.map((e) => e.typeId)).toEqual(["lb", "core"]);
    expect(volume.plannedBreaks).toEqual([{ id: "pb", at: 1, minutes: 20, kind: "food" }]); // still after Limit Bouldering
  });
});
