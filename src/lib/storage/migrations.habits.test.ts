import { describe, it, expect, beforeEach } from "vitest";
import { runDataMigrations, storage } from "./index";
import { setDbState, _dbState } from "./persistence";
import { DATA_EXPORT_VERSION } from "../constants";
import { defaultLabel, tableToMap } from "../sync/merge";
import { TABLES } from "./persistence";

const NEW = ["habitDefs", "habitEntries", "goalSets", "foodNotes", "mealPlans"] as const;

describe("3.39 -> 3.40: habits, goals and food", () => {
  it("is the current version", () => {
    expect(DATA_EXPORT_VERSION).toBe("3.40");
  });

  it("adds empty tables, and leaves ones that are there", () => {
    const old: any = { exportVersion: "3.39", workouts: [] };
    runDataMigrations(old);
    expect(old.exportVersion).toBe("3.40");
    for (const t of NEW) expect(old[t]).toEqual([]);
    const kept: any = { exportVersion: "3.39", workouts: [], habitDefs: [{ id: "h", name: "Creatine", kind: "check", order: 0 }] };
    runDataMigrations(kept);
    expect(kept.habitDefs).toHaveLength(1);
  });

  it("are stored, synced and exported tables", () => {
    for (const t of NEW) expect(TABLES).toContain(t);
  });

  it("sync by id: one day of one habit is one record on every device", () => {
    const entry = { id: "h1:2026-11-30", habitId: "h1", date: "2026-11-30", value: 1 };
    expect([...tableToMap("habitEntries", [entry, { ...entry, value: 0 }]).keys()]).toEqual(["h1:2026-11-30"]);
    expect(defaultLabel("habitDefs", { id: "h1", name: "Creatine" })).toContain("Habit");
    expect(defaultLabel("goalSets", { id: "global" })).toContain("Goals");
    expect(defaultLabel("foodNotes", { id: "2026-11-30" })).toContain("Food note");
    expect(defaultLabel("mealPlans", { id: "global:rest" })).toContain("Meal plan");
  });
});

describe("storage: habits, goals and food", () => {
  beforeEach(() => {
    setDbState({ workouts: [], habitDefs: [], habitEntries: [], goalSets: [], foodNotes: [], mealPlans: [], exportVersion: DATA_EXPORT_VERSION });
  });

  it("sets and clears one habit's day, never twice", async () => {
    await storage.setHabitEntry("h", "2026-11-30", 1);
    await storage.setHabitEntry("h", "2026-11-30", 3);
    expect(await storage.getHabitEntries()).toEqual([{ id: "h:2026-11-30", habitId: "h", date: "2026-11-30", value: 3 }]);
    await storage.setHabitEntry("h", "2026-11-30", undefined);
    expect(await storage.getHabitEntries()).toEqual([]);
  });

  it("food notes: trimmed, one per day, blank removes", async () => {
    await storage.saveFoodNote("2026-11-30", "  oats, rice ");
    await storage.saveFoodNote("2026-11-30", "oats, rice, chicken");
    expect(await storage.getFoodNotes()).toEqual([{ id: "2026-11-30", date: "2026-11-30", text: "oats, rice, chicken" }]);
    await storage.saveFoodNote("2026-11-30", "   ");
    expect(await storage.getFoodNotes()).toEqual([]);
  });

  it("goal sets and meal plans replace by id and delete", async () => {
    await storage.saveGoalSet({ id: "global", note: "a" });
    await storage.saveGoalSet({ id: "global", note: "b" });
    await storage.saveGoalSet({ id: "phase:p", phaseId: "p" });
    expect((await storage.getGoalSets()).map((g) => g.note ?? g.id)).toEqual(["b", "phase:p"]);
    await storage.deleteGoalSet("phase:p");
    expect(await storage.getGoalSets()).toHaveLength(1);
    await storage.saveMealPlan({ id: "global:rest", dayType: "rest", meals: [] });
    await storage.saveMealPlan({ id: "global:rest", dayType: "rest", meals: [{ name: "Lunch", text: "rice" }] });
    expect((await storage.getMealPlans())[0].meals).toHaveLength(1);
    await storage.deleteMealPlan("global:rest");
    expect(_dbState.mealPlans).toEqual([]);
  });
});
