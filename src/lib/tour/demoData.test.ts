import { describe, expect, it } from "vitest";
import { buildDemoData, DEMO_CIRCUIT_SESSION_ID } from "./demoData";
import { getWeekId } from "../dateUtils";
import { assertMigrationInvariants } from "../storage/migrations";
import { blockFirstWeekId, blockLastWeekId } from "../planning/trainingBlocks";
import { effectiveWorkoutsForWeek } from "../planning/weekProjection";

const TODAY = new Date("2026-09-24T10:00:00Z"); // a Thursday

describe("tour demo data", () => {
  const data = buildDemoData(TODAY);

  it("shows each stored week exactly as stored - its phase projects nothing extra into it", () => {
    const ctx = { workouts: data.workouts, trainingBlocks: data.trainingBlocks, templates: data.templates, dismissed: data.dismissedSessions };
    for (const weekId of new Set(data.workouts.map((w) => w.weekId))) {
      expect(effectiveWorkoutsForWeek(ctx, weekId).map((w) => w.id).sort()).toEqual(data.workouts.filter((w) => w.weekId === weekId).map((w) => w.id).sort());
    }
  });

  it("is the same every time for the same day", () => {
    expect(buildDemoData(TODAY)).toEqual(data);
  });

  it("has completed sessions behind today and none after it", () => {
    const completed = data.workouts.filter((w) => w.status === "completed");
    expect(completed.length).toBeGreaterThan(10);
    for (const w of completed) {
      expect(w.date! < "2026-09-24").toBe(true);
      expect(w.loadFactor).toBeGreaterThan(0);
      expect(w.exercises.every((s) => s.logged)).toBe(true);
    }
  });

  it("keeps this week's remaining sessions planned, and one past session missed", () => {
    const thisWeek = data.workouts.filter((w) => w.weekId === getWeekId(TODAY));
    expect(thisWeek.length).toBeGreaterThan(0);
    const pastPlanned = data.workouts.filter((w) => w.status === "planned" && w.weekId < getWeekId(TODAY));
    expect(pastPlanned).toHaveLength(1);
  });

  it("covers the current week with a block and has a trip ahead", () => {
    const week = getWeekId(TODAY);
    expect(data.trainingBlocks.some((b) => blockFirstWeekId(b) <= week && blockLastWeekId(b) >= week)).toBe(true);
    expect(data.goals[0].date > "2026-09-24").toBe(true);
  });

  it("only uses ids from the default catalog", () => {
    const types = new Set(data.exerciseTypes.map((t) => t.id));
    const phases = new Set(data.phaseDefs.map((p) => p.id));
    const metrics = new Set(data.metricDefs.map((m) => m.id));
    const benchmarks = new Set(data.benchmarkTypes.map((b) => b.id));
    data.workouts.forEach((w) => w.exercises.forEach((s) => expect(types.has(s.typeId)).toBe(true)));
    data.trainingBlocks.forEach((b) => expect(phases.has(b.phaseId)).toBe(true));
    data.dailyMetrics.forEach((m) => expect(metrics.has(m.metricId)).toBe(true));
    data.benchmarks.forEach((b) => expect(benchmarks.has(b.typeId)).toBe(true));
  });

  it("shows the newer planning tools this week: a saved circuit in Saturday's session, and a Plan B for that day", () => {
    const saturday = data.workouts.find((w) => w.id === DEMO_CIRCUIT_SESSION_ID)!;
    expect(saturday.weekId).toBe(getWeekId(TODAY));
    expect(saturday.groups).toEqual([expect.objectContaining({ name: "Core A", rounds: 3, circuitId: data.circuits[0].id })]);
    expect(saturday.exercises.filter((e) => e.groupId)).toHaveLength(3);
    expect(data.planAlternatives[0]).toMatchObject({ startWeekId: getWeekId(TODAY), startDay: "Saturday", outdoor: "B" });
    expect(data.planAlternatives[0].changes[0].replaces).toEqual({ name: "Board Session", id: DEMO_CIRCUIT_SESSION_ID });
    expect(data.coachNotes.length).toBeGreaterThan(0);
  });

  it("has something for each of Home's Check in chips: an open pain issue, a weight, habits", () => {
    expect(data.painIssues.filter((i) => !i.endDate)).toHaveLength(1);
    expect(data.dailyMetrics.some((m) => m.metricId === "bodyweight")).toBe(true);
    const ids = new Set(data.habitDefs.map((h) => h.id));
    expect(ids.size).toBeGreaterThan(1);
    expect(data.habitEntries.length).toBeGreaterThan(0);
    for (const e of data.habitEntries) expect(ids.has(e.habitId)).toBe(true);
  });

  it("passes the same invariants real data must", () => {
    expect(() => assertMigrationInvariants(structuredClone(data), structuredClone(data))).not.toThrow();
  });
});
