import { describe, it, expect } from "vitest";
import { startSession, logSlot, skipSlot, syncSlotClock, type ActiveSession } from "./activeSession";
import { startExercise, pauseExercise } from "./phases";
import { startBreak, endBreak, skipPlannedBreak } from "./breaks";
import { liveRows, type LiveRow } from "./liveRows";
import type { ExerciseSlot, Workout } from "../types";

const T0 = Date.parse("2026-12-30T13:00:00.000Z");
const MIN = 60_000;
let n = 0;
const newId = () => `r${++n}`;
const slot = (id: string, extra: Partial<ExerciseSlot> = {}): ExerciseSlot => ({ id, typeId: `type-${id}`, prescribed: { duration: 10 }, ...extra });
// a, circuit (c1, c2), d; a food break after a, a rest after the circuit.
const workout = (): Workout => ({
  id: "w", status: "planned", date: null, weekId: "2026-W53", loadFactor: 0,
  exercises: [slot("a"), slot("c1", { groupId: "g" }), slot("c2", { groupId: "g" }), slot("d")],
  groups: [{ id: "g", rounds: 2 }],
  plannedBreaks: [{ id: "food", at: 1, minutes: 20, kind: "food" }, { id: "rest", at: 2, minutes: 5, kind: "rest" }],
});
const apply = (s: ActiveSession, fn: (s: ActiveSession) => ActiveSession, now: number) => syncSlotClock(s, fn(s), now);
const shape = (rows: LiveRow[]) => rows.map((r) => `${r.key}:${r.state}`);

describe("the live list", () => {
  it("lists items and breaks in order, each with one state; the focused exercise is next", () => {
    const s = startSession(workout(), T0);
    expect(shape(liveRows(s, T0))).toEqual(["a:next", "break:food:waiting", "group:g:waiting", "break:rest:waiting", "d:waiting"]);
    const circuit = liveRows(s, T0)[2];
    expect(circuit.kind === "circuit" && circuit.members.map((m) => `${m.number}:${m.state}`)).toEqual(["1:waiting", "2:waiting"]);
    expect(liveRows(s, T0).filter((r) => r.kind !== "break").map((r) => ((r as { number: number }).number))).toEqual([1, 2, 3]);
  });

  it("running, paused by hand, done; a break becomes due when the items before it are done", () => {
    let s = startSession(workout(), T0);
    s = apply(s, (x) => startExercise(x, "a"), T0 + MIN);
    expect(liveRows(s, T0 + 2 * MIN)[0].state).toBe("running");
    s = apply(s, (x) => pauseExercise(x), T0 + 5 * MIN);
    expect(liveRows(s, T0 + 6 * MIN)[0].state).toBe("paused");
    s = logSlot(s, "a", { duration: 4 });
    expect(shape(liveRows(s, T0 + 6 * MIN)).slice(0, 3)).toEqual(["a:done", "break:food:due", "group:g:next"]);
  });

  it("a planned break under way, then over its time, then taken; a skipped one says so", () => {
    let s = logSlot(startSession(workout(), T0), "a", { duration: 10 });
    s = apply(s, (x) => startBreak(x, T0 + 10 * MIN, "food"), T0 + 10 * MIN);
    let row = liveRows(s, T0 + 15 * MIN)[1];
    expect(row).toMatchObject({ key: "break:food", state: "running", open: true });
    expect(liveRows(s, T0 + 31 * MIN)[1].state).toBe("over");
    s = apply(s, (x) => endBreak(x, T0 + 32 * MIN, newId, { reason: "food" }), T0 + 32 * MIN);
    row = liveRows(s, T0 + 33 * MIN)[1];
    expect(row).toMatchObject({ state: "taken", open: false });
    expect(row.kind === "break" && row.taken?.minutes).toBe(22);
    s = skipPlannedBreak(s, "rest");
    expect(liveRows(s, T0 + 33 * MIN)[3].state).toBe("skipped");
  });

  it("an unplanned break is a row where it was taken, under way and afterwards; an exercise paused by the break shows paused", () => {
    let s = startSession(workout(), T0);
    s = apply(s, (x) => startExercise(x, "a"), T0 + MIN);
    s = apply(s, (x) => startBreak(x, T0 + 5 * MIN), T0 + 5 * MIN);
    expect(shape(liveRows(s, T0 + 6 * MIN)).slice(0, 2)).toEqual(["open:running", "a:paused"]);
    s = apply(s, (x) => endBreak(x, T0 + 9 * MIN, newId, { reason: "rest" }), T0 + 9 * MIN);
    const rows = liveRows(s, T0 + 9 * MIN);
    expect(rows[0]).toMatchObject({ kind: "break", state: "taken", open: false });
    expect(rows[0].key.startsWith("taken:")).toBe(true);
    expect(rows[1].state).toBe("running");
  });

  it("a circuit is done when all of it is settled, skipped when none of it was done", () => {
    let s = startSession(workout(), T0);
    s = skipSlot(skipSlot(s, "c1"), "c2");
    expect(liveRows(s, T0).find((r) => r.key === "group:g")!.state).toBe("skipped");
    s = logSlot(startSession(workout(), T0), "c1", { duration: 5 });
    s = logSlot(s, "c2", { duration: 5 });
    expect(liveRows(s, T0).find((r) => r.key === "group:g")!.state).toBe("done");
  });
});
