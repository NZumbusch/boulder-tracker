import { describe, it, expect } from "vitest";
import type { TrainingBlock, Workout, WorkoutTemplate } from "../types";
import { toUtcDayIndex } from "../dateUtils";
import { changeNeverDone, describePattern, neverDonePatterns, patternToShow, sessionKey, whereAhead, type NeverDoneInput } from "./neverDone";
import { markCovered } from "./coveredSessions";
import { loadNeverDoneKept, saveNeverDoneKept } from "./neverDoneKept";

// Today is Wednesday of 2026-W42.
const TODAY = "2026-10-14";
const ctx = { today: toUtcDayIndex(TODAY), doneByImport: new Set<string>() };
const s = (week: number, over: Partial<Workout> = {}): Workout => {
  const weekId = `2026-W${week}`;
  return { id: `prov:${weekId}:tpl-campus`, status: "planned", date: null, weekId, dayOfWeek: "Tuesday", notes: "Campus", loadFactor: 0, exercises: [{ id: "x", typeId: "t", prescribed: {} } as never], ...over } as Workout;
};
const done = (week: number, date: string) => s(week, { status: "completed", date });
const skip = (w: Workout): Workout => ({ ...w, exercises: w.exercises.map((e) => ({ ...e, skipped: true as const })) });

describe("neverDonePatterns", () => {
  it("names a session missed four times in a row or more, not three", () => {
    expect(neverDonePatterns([s(39), s(40), s(41), s(42)], ctx)).toEqual([{ key: "name:campus", name: "Campus", run: 4, days: ["Tuesday"] }]);
    expect(neverDonePatterns([s(40), s(41), s(42)], ctx)).toEqual([]);
  });

  it("a skipped one is not done either; one still ahead does not count", () => {
    expect(neverDonePatterns([s(39), skip(s(40)), s(41), s(42)], ctx)[0].run).toBe(4);
    expect(neverDonePatterns([s(40), s(41), s(42), s(43), s(42, { id: "thu", dayOfWeek: "Thursday" })], ctx)).toEqual([]);
  });

  it("doing it once ends the run, however it was done", () => {
    const five = [s(38), s(39), s(40), s(41), s(42)];
    expect(neverDonePatterns([...five.slice(0, 4), done(42, "2026-10-13")], ctx)).toEqual([]);
    expect(neverDonePatterns(five, { ...ctx, doneByImport: new Set([five[4].id]) })).toEqual([]);
    const covered = markCovered(five[4], { ...s(42), id: "by", notes: "Board", status: "completed", date: "2026-10-14" });
    expect(neverDonePatterns([...five.slice(0, 4), covered], ctx)).toEqual([]);
  });

  it("the run counts back from now: done long ago, missed since", () => {
    expect(neverDonePatterns([done(37, "2026-09-08"), s(38), s(39), s(40), s(41), s(42)], ctx)[0].run).toBe(5);
  });

  it("is the same session across phases by name, and by template when it has none", () => {
    const mixed = [s(39, { id: "a", notes: " campus " }), s(40, { id: "prov:2026-W40:other" }), s(41, { dayOfWeek: "Monday" }), s(42)];
    expect(neverDonePatterns(mixed, ctx)[0]).toMatchObject({ run: 4, days: ["Monday", "Tuesday"] });
    const nameless = [39, 40, 41, 42].map((w) => s(w, { notes: "" }));
    expect(neverDonePatterns(nameless, ctx)[0]).toMatchObject({ key: "template:tpl-campus", name: "Session" });
    expect(sessionKey({ id: "abc", notes: "" })).toBeNull();
  });

  it("reads as one line for the AI", () => {
    expect(describePattern({ key: "k", name: "Campus", run: 6, days: ["Monday", "Thursday"] })).toBe("Campus: not done the last 6 times it was planned (Mon, Thu)");
  });
});

describe("patternToShow", () => {
  const p = { key: "name:campus", name: "Campus", run: 5, days: [] };
  it("only one that is still coming up", () => {
    expect(patternToShow([p], [s(43)], {}, ctx)).toBe(p);
    expect(patternToShow([p], [s(42), done(42, TODAY)], {}, ctx)).toBeUndefined();
    expect(patternToShow([p], [], {}, ctx)).toBeUndefined();
  });
  it("is quiet after Keep until four more misses, and starts over after it was done", () => {
    expect(patternToShow([p], [s(43)], { [p.key]: 5 }, ctx)).toBeUndefined();
    expect(patternToShow([{ ...p, run: 8 }], [s(43)], { [p.key]: 5 }, ctx)).toBeUndefined();
    expect(patternToShow([{ ...p, run: 9 }], [s(43)], { [p.key]: 5 }, ctx)?.run).toBe(9);
    expect(patternToShow([{ ...p, run: 4 }], [s(43)], { [p.key]: 5 }, ctx)?.run).toBe(4);
  });
  it("Keep is remembered, and a broken store only forgets", () => {
    const m = new Map<string, string>();
    const store = { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
    saveNeverDoneKept({ a: 5 }, store);
    expect(loadNeverDoneKept(store)).toEqual({ a: 5 });
    m.set("bt.neverDoneKept", "nonsense");
    expect(loadNeverDoneKept(store)).toEqual({});
  });
});

describe("dropping and moving", () => {
  const tpl = (id: string, name: string, dayOfWeek: WorkoutTemplate["dayOfWeek"]): WorkoutTemplate => ({ id, name, dayOfWeek, exercises: [] });
  const block = (phaseId: string, startDate: string, endDate: string): TrainingBlock => ({ id: phaseId, name: phaseId, phaseId, startDate, endDate });
  const input: NeverDoneInput = {
    templates: {
      now: [tpl("tpl-campus", "Campus", "Tuesday"), tpl("b", "Board", "Friday")],
      later: [tpl("c", "Campus", "Thursday")],
      over: [tpl("d", "Campus", "Tuesday")],
      unused: [tpl("e", "Campus", "Tuesday")],
    },
    blocks: [block("over", "2026-08-03", "2026-09-06"), block("now", "2026-09-07", "2026-10-25"), block("later", "2026-10-26", "2026-11-22")],
    workouts: [s(41), s(42), s(44, { id: "own" }), done(42, TODAY)],
    todayIso: TODAY,
    ctx,
  };

  it("finds it in the phases from now on and the saved sessions ahead", () => {
    const w = whereAhead("name:campus", input);
    expect(w.phaseIds).toEqual(["now", "later"]);
    expect(w.days).toEqual(["Tuesday", "Thursday"]);
    expect(w.saved.map((x) => x.id)).toEqual(["own"]);
  });

  it("drop takes it out of those and nothing else", () => {
    const c = changeNeverDone("name:campus", { kind: "drop" }, input, []);
    expect(c.templates).toEqual({ now: [input.templates.now[1]], later: [] });
    expect(c.remove).toEqual(["own"]);
    expect(c.save).toEqual([]);
  });

  it("move changes only the day picked", () => {
    const c = changeNeverDone("name:campus", { kind: "move", from: "Tuesday", to: "Saturday" }, input, []);
    expect(Object.keys(c.templates)).toEqual(["now"]);
    expect(c.templates.now[0].dayOfWeek).toBe("Saturday");
    expect(c.save).toMatchObject([{ id: "own", dayOfWeek: "Saturday" }]);
  });

  it("this week's stays where it is when the new day is already over", () => {
    const fri = s(42, { id: "prov:2026-W42:tpl-campus", dayOfWeek: "Friday", provisional: true });
    const at = { ...input, templates: { now: [tpl("tpl-campus", "Campus", "Friday")] } };
    expect(changeNeverDone("name:campus", { kind: "move", from: "Friday", to: "Monday" }, at, [fri]).save).toMatchObject([{ id: fri.id, dayOfWeek: "Friday" }]);
    expect(changeNeverDone("name:campus", { kind: "move", from: "Friday", to: "Saturday" }, at, [fri]).save).toEqual([]);
  });
});
