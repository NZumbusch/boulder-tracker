import { describe, it, expect } from "vitest";
import type { Workout } from "../types";
import { toUtcDayIndex } from "../dateUtils";
import { dayNameOf, doneDay, doneFromOtherWeeks, movedSession, movedSessions, sessionDay, sessionWeek, weekIdOfDayIndex } from "./sessionDay";
import { applyPlanBsToWeek, planOfWeek, type PlanBContext } from "./planB";
import { effectiveWorkoutsForWeek } from "./weekProjection";
import { sortWorkoutsBySchedule } from "./sortWorkouts";
import { weekDayStrip, workoutDay } from "./weekStatus";
import { weekFacts } from "../metrics";
import { NO_LEARNED } from "./sessionDuration";
import { calculateWeeklyLoad } from "../analytics/loadAnalytics";

const W38 = "2026-W38"; // 14-20 Sep 2026
const W39 = "2026-W39";
const make = (over: Partial<Workout>): Workout => ({ id: "s", status: "planned", date: null, weekId: W38, dayOfWeek: "Tuesday", notes: "Board", loadFactor: 0, exercises: [], ...over }) as Workout;
const done = (over: Partial<Workout>) => make({ status: "completed", loadFactor: 300, actualDuration: 60, plannedDuration: 60, ...over });
const day = (iso: string) => toUtcDayIndex(iso);

describe("the day a session is on", () => {
  it("is the planned day until it is done, then the day it happened", () => {
    expect(sessionDay(make({ date: "2026-09-01" }))).toBe(day("2026-09-15"));
    expect(sessionDay(make({ dayOfWeek: undefined }))).toBeNull();
    expect(sessionDay(done({ date: "2026-09-19T18:00:00" }))).toBe(day("2026-09-19"));
    expect(workoutDay(done({ date: "2026-09-19T18:00:00" }))).toBe("Saturday");
    expect(workoutDay(make({}))).toBe("Tuesday");
  });

  it("a session that ran past midnight is on the evening it began", () => {
    const late = done({ date: "2026-09-20T00:20:00", segments: [{ kind: "work", start: "2026-09-19T22:30:00", minutes: 110 } as never] });
    expect(doneDay(late)).toBe(day("2026-09-19"));
  });

  it("a date changed by hand wins over the recorded start", () => {
    const moved = done({ date: "2026-09-20T18:00:00", segments: [{ kind: "work", start: "2026-09-19T18:30:00", minutes: 60 } as never] });
    expect(doneDay(moved)).toBe(day("2026-09-20"));
  });

  it("names days and weeks, over a year's end too", () => {
    expect(dayNameOf(day("2026-09-20"))).toBe("Sunday");
    expect(weekIdOfDayIndex(day("2027-01-03"))).toBe("2026-W53");
    expect(weekIdOfDayIndex(day("2027-01-04"))).toBe("2027-W01");
  });
});

describe("sessions done on another day", () => {
  it("tells where a planned session went; nothing for one done on its day, planned, or never planned for a day", () => {
    expect(movedSession(done({ date: "2026-09-19" }))).toMatchObject({ from: day("2026-09-15"), to: day("2026-09-19") });
    expect(movedSession(done({ date: "2026-09-15" }))).toBeNull();
    expect(movedSession(make({}))).toBeNull();
    expect(movedSession(done({ date: "2026-09-19", dayOfWeek: undefined }))).toBeNull();
  });

  it("lists them by the day they were planned for", () => {
    const list = [done({ id: "b", dayOfWeek: "Friday", date: "2026-09-19" }), done({ id: "a", date: "2026-09-22" }), done({ id: "c", weekId: W39, date: "2026-09-19" })];
    expect(movedSessions(list, day("2026-09-14"), day("2026-09-20")).map((m) => m.workout.id)).toEqual(["a", "b"]);
  });
});

describe("a session counts in the week it was done", () => {
  const moved = done({ id: "moved", date: "2026-09-22" });
  const stays = make({ id: "stays", dayOfWeek: "Thursday" });
  const all = [moved, stays];
  const ctx: PlanBContext = {
    alternatives: [],
    baseWeek: (id) => effectiveWorkoutsForWeek({ workouts: all, trainingBlocks: [], templates: {}, dismissed: [] }, id),
    doneElsewhere: (id) => doneFromOtherWeeks(all, id),
  };
  const ids = (w: Workout[]) => w.map((x) => x.id);

  it("leaves its planned week and joins the week done, once", () => {
    expect(sessionWeek(moved)).toBe(W39);
    expect(ids(applyPlanBsToWeek(ctx, W38).active)).toEqual(["stays"]);
    expect(ids(applyPlanBsToWeek(ctx, W39).active)).toEqual(["moved"]);
  });

  it("the plan of a week still has it, for copying the week", () => {
    expect(ids(planOfWeek(ctx, W38).active)).toEqual(["moved", "stays"]);
    expect(ids(planOfWeek(ctx, W39).active)).toEqual([]);
  });

  it("load and counts land in the week done, in every total", () => {
    const m = { today: day("2026-09-28"), doneByImport: new Set<string>(), learned: NO_LEARNED, phases: [] };
    const planned = weekFacts(W38, applyPlanBsToWeek(ctx, W38).active, m);
    const trained = weekFacts(W39, applyPlanBsToWeek(ctx, W39).active, m);
    expect([planned.counts.total, planned.load.done]).toEqual([1, 0]);
    expect([trained.counts.done, trained.load.done]).toEqual([1, 300]);
    expect(calculateWeeklyLoad(all, W38)).toBe(0);
    expect(calculateWeeklyLoad(all, W39)).toBe(300);
  });

  it("the day strip and the order use the day done", () => {
    const sat = done({ id: "sat", date: "2026-09-19" });
    const strip = weekDayStrip([sat, stays], "Sunday", new Set());
    expect(strip.find((c) => c.day === "Saturday")?.status).toBe("done");
    expect(strip.find((c) => c.day === "Tuesday")?.status).toBe("rest");
    expect(ids(sortWorkoutsBySchedule([sat, stays]))).toEqual(["stays", "sat"]);
  });

  it("a Plan B session done in another week is found again, not offered a second time", () => {
    const alt = { id: "alt", startWeekId: W38, startDay: "Tuesday" as const, days: 1, changes: [{ id: "c", offset: 0, session: { id: "t", name: "Outdoor", exercises: [] } }] };
    const first = applyPlanBsToWeek({ ...ctx, alternatives: [alt as never] }, W38).shown.find((w) => w.planB?.side === "B")!;
    const logged = { ...first, planB: undefined, status: "completed" as const, date: "2026-09-22" };
    const list = [stays, logged];
    const after: PlanBContext = { alternatives: [alt as never], baseWeek: (id) => list.filter((w) => w.weekId === id), doneElsewhere: (id) => doneFromOtherWeeks(list, id) };
    expect(ids(applyPlanBsToWeek(after, W38).shown)).toEqual(["stays"]);
    expect(ids(applyPlanBsToWeek(after, W39).shown)).toEqual([first.id]);
  });
});
