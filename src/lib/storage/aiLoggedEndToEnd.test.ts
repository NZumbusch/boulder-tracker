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
import { setDbState } from "./persistence";
import { parsePlanImport } from "../ai/planImportEntry";
import { planWithSelection, allItemIds, type PlannerState } from "../ai/changePlanner";
import { effectiveWorkoutsForWeek } from "../planning/weekProjection";

beforeEach(() => {
  for (const k of Object.keys(kv)) delete kv[k];
  setDbState({
    exerciseTypes: [{ id: "fb", name: "Free Bouldering", category: "Climbing", parameters: ["duration"] }],
    analyticsCategories: [{ id: "c", name: "Climbing", color: "x" }],
    phaseDefs: [{ id: "cap", name: "Capacity", order: 1 }],
    templates: { cap: [{ id: "t", name: "Limit bouldering", dayOfWeek: "Thursday", exercises: [{ id: "s", typeId: "fb", prescribed: { duration: 90 } }] }] },
    trainingBlocks: [{ id: "b", name: "Capacity", phaseId: "cap", startDate: "2026-12-07", endDate: "2027-01-31" }],
    workouts: [],
    dismissedSessions: [],
    weekNotes: [],
  });
});

async function plannerState(): Promise<PlannerState> {
  return {
    exerciseTypes: await storage.getExerciseTypes(),
    analyticsCategories: await storage.getAnalyticsCategories(),
    phaseDefs: await storage.getPhaseDefs(),
    templates: await storage.getTemplates(),
    trainingBlocks: await storage.getTrainingBlocks(),
    workouts: await storage.getWorkouts(),
    dismissedSessions: await storage.getDismissedSessions(),
    weekNotes: await storage.getWeekNotes(),
    currentWeekId: "2026-W52",
    now: new Date(2026, 11, 24, 21, 0),
  };
}

const reply = JSON.stringify({
  summary: "Logged Thursday; next week planned.",
  weeks: [{ week: "2027-W01", notes: "Easy start" }],
  logged: [{ date: "2026-12-24", startTime: "13:00", minutes: 240, name: "Bouldering", replaces: { dayOfWeek: "Thursday" }, exercises: [{ exerciseTypeName: "Free Bouldering", values: { duration: 150 } }], breaks: [{ after: 1, minutes: 40, kind: "food" }] }],
});

async function applyReply() {
  const state = await plannerState();
  const parsed = parsePlanImport(reply, state);
  expect(parsed.result.valid).toBe(true);
  const plan = planWithSelection(parsed.result.data!, state, allItemIds(parsed.result.data!));
  await storage.applyPlanWrites(plan.writes, "ai", { lines: plan.items.map((i) => i.title) });
}

async function thursdayWeek() {
  const s = await plannerState();
  return effectiveWorkoutsForWeek({ workouts: s.workouts, trainingBlocks: s.trainingBlocks, templates: s.templates, dismissed: s.dismissedSessions }, "2026-W52");
}

describe("a session already done, from the plan coach", () => {
  it("is stored done and unrated in place of the planned Thursday, next to the rest of the change", async () => {
    await applyReply();
    const week = await thursdayWeek();
    expect(week.map((w) => [w.id, w.status, w.notes, w.loadFactor, w.actualDuration])).toEqual([["prov:2026-W52:t", "completed", "Bouldering", 0, 200]]);
    expect(week[0].breaks?.map((b) => [b.at, b.minutes, b.reason])).toEqual([[1, 40, "food"]]);
    expect(await storage.getWeekNotes()).toEqual([{ weekId: "2027-W01", text: "AI: Easy start" }]);
  });

  it("goes with an undo while unrated; the planned session comes back", async () => {
    await applyReply();
    await storage.undoPlanChange();
    const week = await thursdayWeek();
    expect(week.map((w) => [w.status, w.notes])).toEqual([["planned", "Limit bouldering"]]);
    expect((await storage.getWorkouts()).filter((w) => w.status === "completed")).toEqual([]);
  });

  it("stays after an undo once rated: then it is the athlete's", async () => {
    await applyReply();
    const [done] = (await storage.getWorkouts()).filter((w) => w.status === "completed");
    await storage.saveWorkout({ ...done, loadFactor: 420, fingers: 6 });
    await storage.undoPlanChange();
    const week = await thursdayWeek();
    expect(week.map((w) => [w.status, w.notes, w.loadFactor])).toEqual([["completed", "Bouldering", 420]]);
    expect(await storage.getWeekNotes()).toEqual([]);
  });
});
