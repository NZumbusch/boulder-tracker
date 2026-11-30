import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("localforage", () => ({
  default: { config: vi.fn(), setItem: vi.fn(async () => {}), getItem: vi.fn(async () => null), removeItem: vi.fn(async () => {}) },
}));
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => false } }));

import { storage } from "./index";
import { setDbState, _dbState } from "./persistence";

// Node has no FileReader; the import only needs readAsText -> onload.
class FakeReader {
  onload: ((e: { target: { result: string } }) => void) | null = null;
  readAsText(file: Blob) { void file.text().then((result) => this.onload?.({ target: { result } })); }
}
vi.stubGlobal("FileReader", FakeReader);

const backup = (extra: Record<string, unknown> = {}) =>
  new File([JSON.stringify({
    exportVersion: "3.34",
    workouts: [{ id: "a", status: "planned", date: null, weekId: "2026-W41", loadFactor: 0, exercises: [] }],
    trainingBlocks: [{ id: "b", name: "B", phaseId: "p", startWeekId: "2026-W40", endWeekId: "2026-W42" }],
    weekOverrides: [{ weekId: "2026-W43", customized: true }],
    phaseDefs: [{ id: "p", name: "P", order: 1 }],
    exerciseTypes: [],
    templates: {},
    ...extra,
  })], "backup.json");

beforeEach(() => setDbState({ workouts: [], trainingBlocks: [], dismissedSessions: [{ id: "prov:2030-W01:*", weekId: "2030-W01" }], weekNotes: [], exerciseTypes: [], phaseDefs: [], templates: {}, exportVersion: "3.36" }));

describe("importing a backup", () => {
  it("brings its dismissals (from the migration of an older backup), and drops the ones of the data it replaces", async () => {
    await storage.importData(backup());
    expect((await storage.getDismissedSessions()).map((d) => d.id).sort()).toEqual(["prov:2026-W41:*", "prov:2026-W43:*"]);
    expect(_dbState.weekOverrides).toBeUndefined();
    expect(_dbState.exportVersion).toBe("3.40");
  });

  it("takes a current backup's own dismissals as they are", async () => {
    await storage.importData(backup({ exportVersion: "3.36", weekOverrides: undefined, trainingBlocks: [{ id: "b", name: "B", phaseId: "p", startDate: "2026-10-05", endDate: "2026-10-18" }], dismissedSessions: [{ id: "prov:2026-W41:t1", weekId: "2026-W41" }] }));
    expect(await storage.getDismissedSessions()).toEqual([{ id: "prov:2026-W41:t1", weekId: "2026-W41" }]);
  });

  it("a backup with none leaves none", async () => {
    await storage.importData(backup({ exportVersion: "3.36", weekOverrides: undefined, trainingBlocks: [] }));
    expect(await storage.getDismissedSessions()).toEqual([]);
  });
});

describe("importing a backup: habits, goals and food (3.40)", () => {
  const habits = {
    habitDefs: [{ id: "cr", name: "Creatine", kind: "check", order: 0 }],
    habitEntries: [{ id: "cr:2026-11-30", habitId: "cr", date: "2026-11-30", value: 1 }],
    goalSets: [{ id: "global", weight: { kind: "rate", kgPerWeek: 0.25 } }],
    foodNotes: [{ id: "2026-11-30", date: "2026-11-30", text: "oats" }],
    mealPlans: [{ id: "global:rest", dayType: "rest", meals: [{ name: "Lunch", text: "Lentils" }] }],
  };

  it("takes a current backup's habits, goals, food notes and meal plans as they are", async () => {
    await storage.importData(backup({ exportVersion: "3.40", dismissedSessions: [], ...habits }));
    expect(_dbState.exportVersion).toBe("3.40");
    for (const [table, rows] of Object.entries(habits)) expect(_dbState[table], table).toEqual(rows);
  });

  it("an older backup gets empty tables, and the device's own habits do not outlive the restore", async () => {
    setDbState({ ..._dbState, ...habits });
    await storage.importData(backup({ exportVersion: "3.39", dismissedSessions: [] }));
    for (const table of Object.keys(habits)) expect(_dbState[table], table).toEqual([]);
  });
});
