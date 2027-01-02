import { describe, it, expect } from "vitest";
import { startSession, logSlot, skipSlot, elapsedMs, isPaused, syncSlotClock, type ActiveSession } from "./activeSession";
import { sessionPace } from "./sessionPace";
import {
  breaksAtPosition,
  breakInWords,
  openBreakOver,
  startBreak, endBreak, describeOpenBreak, needsReason, explainBreak, unexplainedBreak, closeBreak,
  pendingPlannedBreaks, duePlannedBreak, pendingBreakMinutes, plannedBreaksOf, positionOfSlot, settledItems,
  cleanPlannedBreak, breakMinutesTaken, MIN_BREAK_MS, estimatedBreakStart, withTakenBreak, relocateBreak, keepBreaksInPlace,
} from "./breaks";
import { serializeSession, parseStoredSession } from "./persistSession";
import { generateWorkoutsFromTemplate } from "../planning/generateWorkoutsFromTemplate";
import type { ExerciseSlot, Workout } from "../types";

const T0 = Date.parse("2026-12-12T17:00:00.000Z");
const MIN = 60_000;
let n = 0;
const ids = () => `b${++n}`;
const slot = (id: string, duration: number, extra: Partial<ExerciseSlot> = {}): ExerciseSlot => ({ id, typeId: `type-${id}`, prescribed: { duration }, ...extra });
const workout = (extra: Partial<Workout> = {}): Workout => ({
  id: "w1", status: "planned", date: null, weekId: "2026-W50", loadFactor: 0,
  // a, then a circuit of c1+c2, then d: three items
  exercises: [slot("a", 30), slot("c1", 10, { groupId: "g" }), slot("c2", 10, { groupId: "g" }), slot("d", 30)],
  groups: [{ id: "g", rounds: 2 }],
  ...extra,
});
const apply = (s: ActiveSession, fn: (s: ActiveSession) => ActiveSession, now: number) => syncSlotClock(s, fn(s), now);

describe("positions", () => {
  it("count items (a circuit is one)", () => {
    const w = workout();
    expect(positionOfSlot(w, 0)).toBe(0);
    expect(positionOfSlot(w, 2)).toBe(1);
    expect(positionOfSlot(w, 3)).toBe(2);
    expect(positionOfSlot(w, 9)).toBe(3);
  });
  it("settled items count from the start until the first pending one", () => {
    let s = startSession(workout(), T0);
    expect(settledItems(s.workout)).toBe(0);
    s = logSlot(s, "a", { duration: 30 });
    expect(settledItems(s.workout)).toBe(1);
    s = logSlot(s, "c1", { duration: 10 });
    expect(settledItems(s.workout)).toBe(1);
    s = skipSlot(s, "c2");
    expect(settledItems(s.workout)).toBe(2);
  });
  it("planned breaks are ordered and clamped to the items", () => {
    const w = workout({ plannedBreaks: [{ id: "x", at: 9, minutes: 5, kind: "rest" }, { id: "y", at: 1, minutes: 30, kind: "food" }] });
    expect(plannedBreaksOf(w).map((b) => [b.id, b.at])).toEqual([["y", 1], ["x", 3]]);
  });
});

describe("a pause is a break", () => {
  it("opens where the session stands, stops the clock, and records on resume with its reason", () => {
    let s = startSession(workout(), T0);
    s = apply(s, (x) => logSlot(x, "a", { duration: 30 }), T0 + 30 * MIN);
    s = apply(s, (x) => startBreak(x, T0 + 30 * MIN), T0 + 30 * MIN);
    expect(isPaused(s)).toBe(true);
    expect(s.openBreak).toEqual({ startedAt: T0 + 30 * MIN, at: 1 });
    expect(needsReason(s, T0 + 30 * MIN + 30_000)).toBe(false);
    expect(needsReason(s, T0 + 35 * MIN)).toBe(true);
    s = describeOpenBreak(s, { reason: "food", note: "  a banana  " });
    expect(needsReason(s, T0 + 35 * MIN)).toBe(false);
    s = apply(s, (x) => endBreak(x, T0 + 42 * MIN, ids), T0 + 42 * MIN);
    expect(isPaused(s)).toBe(false);
    expect(s.openBreak).toBeUndefined();
    expect(s.workout.breaks).toEqual([{ id: expect.any(String), startedAt: new Date(T0 + 30 * MIN).toISOString(), minutes: 12, at: 1, reason: "food", note: "a banana" }]);
    // The break is not training time.
    expect(elapsedMs(s, T0 + 42 * MIN)).toBe(30 * MIN);
  });

  it("a pause under a minute is a breather: not recorded", () => {
    let s = startSession(workout(), T0);
    s = startBreak(s, T0 + MIN);
    s = endBreak(s, T0 + MIN + MIN_BREAK_MS - 1, ids);
    expect(s.workout.breaks ?? []).toEqual([]);
    expect(isPaused(s)).toBe(false);
  });

  it("pausing twice keeps the first break; a reason given at resume wins", () => {
    let s = startBreak(startSession(workout(), T0), T0 + MIN);
    s = startBreak(s, T0 + 3 * MIN);
    expect(s.openBreak!.startedAt).toBe(T0 + MIN);
    s = endBreak(describeOpenBreak(s, { reason: "rest" }), T0 + 10 * MIN, ids, { reason: "interrupted" });
    expect(s.workout.breaks![0]).toMatchObject({ minutes: 9, reason: "interrupted" });
  });

  it("a break without a reason is kept and can be explained afterwards", () => {
    let s = endBreak(startBreak(startSession(workout(), T0), T0), T0 + 8 * MIN, ids);
    const b = unexplainedBreak(s.workout)!;
    expect(b.minutes).toBe(8);
    s = { ...s, workout: explainBreak(s.workout, b.id, "pain", "left A2 twinge") };
    expect(s.workout.breaks![0]).toMatchObject({ reason: "pain", note: "left A2 twinge" });
    expect(unexplainedBreak(s.workout)).toBeUndefined();
  });
});

describe("planned breaks", () => {
  const planned = () => workout({ plannedDuration: 120, plannedBreaks: [{ id: "din", at: 2, minutes: 30, kind: "food", note: "Dinner" }] });

  it("is due once the items before it are settled, takes its kind as reason, and is then taken", () => {
    let s = startSession(planned(), T0);
    expect(duePlannedBreak(s)).toBeUndefined();
    s = logSlot(logSlot(logSlot(s, "a", { duration: 30 }), "c1", { duration: 10 }), "c2", { duration: 10 });
    expect(duePlannedBreak(s)?.id).toBe("din");
    s = startBreak(s, T0 + 50 * MIN, "din");
    expect(s.openBreak).toMatchObject({ plannedId: "din", reason: "food", at: 2 });
    expect(pendingPlannedBreaks(s)).toEqual([]);
    expect(needsReason(s, T0 + 50 * MIN)).toBe(false);
    s = endBreak(s, T0 + 85 * MIN, ids);
    expect(s.workout.breaks![0]).toMatchObject({ plannedId: "din", minutes: 35, reason: "food" });
    expect(breakMinutesTaken(s.workout)).toBe(35);
    expect(duePlannedBreak(s)).toBeUndefined();
  });

  it("a planned break is recorded even when ended quickly (it was planned)", () => {
    const s = endBreak(startBreak(startSession(planned(), T0), T0, "din"), T0 + 10_000, ids);
    expect(s.workout.breaks![0]).toMatchObject({ plannedId: "din", minutes: 0.2 });
  });

  it("pace: the planned length holds the break; the exercises share the rest, and the finish counts the break", () => {
    const s = startSession(planned(), T0);
    const p = sessionPace(s, T0, { changeoverMin: DEFAULT_CHANGEOVER_MIN, learned: NO_LEARNED });
    expect(p.plannedMin).toBe(90);
    expect(p.remainingMin).toBe(90);
    expect(p.breakMin).toBe(30);
    expect(p.deltaMin).toBe(0);
    expect(p.finishAt).toBe(T0 + 120 * MIN);
    // During it: what is left of the break.
    const during = startBreak(s, T0, "din");
    expect(pendingBreakMinutes(during, T0 + 20 * MIN)).toBe(10);
    expect(pendingBreakMinutes(during, T0 + 45 * MIN)).toBe(0);
  });

  it("is copied with a template into every week, by position", () => {
    const [w] = generateWorkoutsFromTemplate("2026-W51", [{ id: "t", name: "Long", exercises: workout().exercises, groups: workout().groups, plannedBreaks: [{ id: "din", at: 2, minutes: 30, kind: "food" }] }]);
    expect(w.plannedBreaks).toEqual([{ id: "din", at: 2, minutes: 30, kind: "food" }]);
    expect(w.exercises[0].id).not.toBe("a");
  });

  it("cleanPlannedBreak", () => {
    expect(cleanPlannedBreak({ id: "x", minutes: 0 }, 3)).toHaveProperty("error");
    expect(cleanPlannedBreak({ id: "x", minutes: 500 }, 3)).toHaveProperty("error");
    expect(cleanPlannedBreak({ id: "x", minutes: 29.6, at: 7, kind: "weird" as any, note: "  rice   and chicken " }, 3)).toEqual({ id: "x", at: 3, minutes: 30, kind: "rest", note: "rice and chicken" });
    expect(cleanPlannedBreak({ id: "x", minutes: 10, kind: "food" }, 2)).toEqual({ id: "x", at: 2, minutes: 10, kind: "food" });
  });
});

describe("kept on the device", () => {
  it("an open break survives the app being closed; a broken one is dropped, not the session", () => {
    const s = describeOpenBreak(startBreak(startSession(workout(), T0), T0 + MIN), { reason: "food", note: "snack" });
    const back = parseStoredSession(serializeSession(s))!;
    expect(back.openBreak).toEqual({ startedAt: T0 + MIN, at: 0, reason: "food", note: "snack" });
    const bad = JSON.parse(serializeSession(s));
    bad.openBreak = { startedAt: "x" };
    expect(parseStoredSession(JSON.stringify(bad))!.openBreak).toBeUndefined();
    // A running session can't have an open break.
    const running = JSON.parse(serializeSession(s));
    running.runningSince = T0;
    expect(parseStoredSession(JSON.stringify(running))!.openBreak).toBeUndefined();
  });

  it("closeBreak is total", () => {
    expect(closeBreak({ startedAt: T0, at: 0 }, T0 - 5, ids)).toBeNull();
  });
});

import { breakEndAlert } from "./breaks";
import { NO_LEARNED } from "../planning/sessionDuration";
import { DEFAULT_CHANGEOVER_MIN } from "./phases";
describe("the background alert for a planned break", () => {
  const w = () => workout({ notes: "Long evening", plannedBreaks: [{ id: "din", at: 0, minutes: 30, kind: "food", note: "Dinner" }] });
  it("is due when the planned break ends, and says what is next", () => {
    const s = startBreak(startSession(w(), T0), T0 + MIN, "din");
    expect(breakEndAlert(s, T0 + 5 * MIN)).toEqual({ atMs: T0 + 31 * MIN, title: "30m break is over", body: "Time to go on with Long evening - Dinner" });
  });
  it("none for an unplanned break, a running session, or a break already over", () => {
    expect(breakEndAlert(startBreak(startSession(w(), T0), T0), T0)).toBeNull();
    expect(breakEndAlert(startSession(w(), T0), T0)).toBeNull();
    expect(breakEndAlert(startBreak(startSession(w(), T0), T0, "din"), T0 + 31 * MIN)).toBeNull();
  });
});

describe("breaksAtPosition", () => {
  const ex = (id: string) => ({ id, typeId: "t", prescribed: {} }) as never;
  const w = {
    exercises: [ex("a"), ex("b"), ex("c")],
    plannedBreaks: [
      { id: "p1", at: 1, minutes: 25, kind: "food" as const },
      { id: "p2", at: 9, minutes: 5, kind: "rest" as const },
    ],
    breaks: [
      { id: "t1", startedAt: "2026-12-18T10:00:00Z", minutes: 22, at: 1, plannedId: "p1" },
      { id: "t2", startedAt: "2026-12-18T10:40:00Z", minutes: 4, at: 1, reason: "interrupted" as const },
      { id: "t3", startedAt: "2026-12-18T11:00:00Z", minutes: 3, at: 2, plannedId: "gone" },
    ],
  };
  it("puts each planned break with the one taken for it, then the unplanned ones", () => {
    expect(breaksAtPosition(w, 1).map((b) => [b.planned?.id, b.taken?.id])).toEqual([["p1", "t1"], [undefined, "t2"]]);
  });
  it("clamps a position past the end to after the last item", () => {
    expect(breaksAtPosition(w, 3).map((b) => b.planned?.id)).toEqual(["p2"]);
  });
  it("shows a break taken for a planned break that was since removed as an unplanned one", () => {
    expect(breaksAtPosition(w, 2).map((b) => b.taken?.id)).toEqual(["t3"]);
  });
  it("has nothing where there is nothing", () => {
    expect(breaksAtPosition(w, 0)).toEqual([]);
  });
});

describe("breakInWords", () => {
  const planned = { id: "p", at: 1, minutes: 30, kind: "food" as const, note: "lunch" };
  it("says a planned break with its note", () => expect(breakInWords({ planned }, false)).toEqual({ title: "Food break · 30m", detail: "lunch" }));
  it("marks a skipped planned break once the session is done", () => expect(breakInWords({ planned }, true).detail).toBe("Not taken · lunch"));
  it("gives the time taken and the plan when they differ", () =>
    expect(breakInWords({ planned, taken: { id: "t", startedAt: "2026-12-18T10:00:00Z", minutes: 34.6, at: 1, plannedId: "p" } }, true).detail).toBe("35m (planned 30m)"));
  it("names an unplanned break by its reason", () =>
    expect(breakInWords({ taken: { id: "t", startedAt: "2026-12-18T10:00:00Z", minutes: 5, at: 2, reason: "rest", note: "phone" } }, true)).toEqual({ title: "Break · Rest", detail: "5m · phone" }));
});

describe("openBreakOver", () => {
  const plan = { plannedBreaks: [{ id: "pb", at: 1, minutes: 20, kind: "food" as const }] };
  it("is false on time, true once a planned break runs past its minutes", () => {
    const s = startBreak(startSession(workout(plan), T0), T0, "pb");
    expect(openBreakOver(s, T0 + 20 * MIN)).toBe(false);
    expect(openBreakOver(s, T0 + 21 * MIN)).toBe(true);
  });
  it("is never true for an unplanned break or with no break", () => {
    const live = startSession(workout(plan), T0);
    expect(openBreakOver(live, T0 + 99 * MIN)).toBe(false);
    expect(openBreakOver(startBreak(live, T0), T0 + 99 * MIN)).toBe(false);
  });
});

describe("breaks added after the fact", () => {
  const done = {
    date: new Date(2026, 11, 24, 13, 0).toISOString(), warmup: { minutes: 10 }, actualDuration: 130,
    exercises: [{ id: "a", typeId: "x" }, { id: "b", typeId: "x" }, { id: "c", typeId: "x" }, { id: "d", typeId: "x" }],
  };
  const hm = (iso: string | null) => { const d = new Date(iso!); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`; };

  it("estimates the start: warm-up, the training before it spread over the items, earlier breaks", () => {
    expect(hm(estimatedBreakStart(done, 0))).toBe("13:10");
    expect(hm(estimatedBreakStart(done, 2))).toBe("14:10");
    expect(hm(estimatedBreakStart({ ...done, breaks: [{ id: "x", startedAt: "", minutes: 30, at: 1 }] }, 2))).toBe("14:40");
    expect(estimatedBreakStart({ ...done, date: null }, 1)).toBeNull();
  });

  it("adds one with any reason, checked like a planned one, in time order", () => {
    const one = withTakenBreak(done, { id: "b1", at: 3, minutes: 20, reason: "pain", note: "  left ring finger  " });
    if ("error" in one) throw new Error(one.error);
    expect(one).toEqual([{ id: "b1", startedAt: expect.any(String), minutes: 20, at: 3, reason: "pain", note: "left ring finger" }]);
    const two = withTakenBreak({ ...done, breaks: one }, { id: "b2", at: 1, minutes: 30, reason: "food" });
    if ("error" in two) throw new Error(two.error);
    expect(two.map((b) => b.id)).toEqual(["b2", "b1"]);
    expect(withTakenBreak(done, { id: "b3", at: 9, minutes: 0 })).toEqual({ error: "A break is 1-240 minutes." });
    // Past the end: after the last item.
    const end = withTakenBreak(done, { id: "b4", at: 9, minutes: 5 });
    expect(!("error" in end) && end[0].at).toBe(4);
  });

  it("changing one keeps its recorded start unless it moves; a planned one taken after all keeps the link", () => {
    const live = { id: "r", startedAt: "2026-12-24T13:47:00.000Z", minutes: 12.5, at: 2, reason: "rest" as const };
    const same = withTakenBreak({ ...done, breaks: [live] }, { id: "r", at: 2, minutes: 15, reason: "food" });
    expect(!("error" in same) && same[0]).toEqual({ id: "r", startedAt: live.startedAt, minutes: 15, at: 2, reason: "food" });
    const moved = withTakenBreak({ ...done, breaks: [live] }, { id: "r", at: 1, minutes: 15 });
    expect(!("error" in moved) && moved[0].startedAt).not.toBe(live.startedAt);
    const planned = withTakenBreak(done, { id: "p1", at: 2, minutes: 30, reason: "food", plannedId: "pb" });
    expect(!("error" in planned) && planned[0].plannedId).toBe("pb");
  });
});

describe("breaks keep their place when the items change", () => {
  const ids = (w: Pick<Workout, "exercises">) => w.exercises.map((e) => e.id);
  // a, circuit(c1,c2), d - three items. A break at 1 sits after a, at 2 after the circuit, 3 after d.
  const base = () => workout({ plannedBreaks: [{ id: "p1", at: 1, minutes: 20, kind: "food" }, { id: "p0", at: 0, minutes: 5, kind: "rest" }] });

  it("follows the item it sat after when the order changes", () => {
    const w = base();
    const after = { ...w, exercises: [w.exercises[3], w.exercises[1], w.exercises[2], w.exercises[0]] }; // d, circuit, a
    expect(relocateBreak(w, after, 1)).toBe(3); // still after a, now last
    expect(relocateBreak(w, after, 2)).toBe(2); // still after the circuit
    expect(relocateBreak(w, after, 0)).toBe(0); // before the first stays first
    expect(ids(after)).toEqual(["d", "c1", "c2", "a"]);
  });
  it("with the item before it removed: after the one before that, else before the next", () => {
    const w = base();
    const noA = { ...w, exercises: w.exercises.filter((e) => e.id !== "a") }; // circuit, d
    expect(relocateBreak(w, noA, 1)).toBe(0); // a gone, nothing before: before the circuit (its next)
    const noCircuit = { ...w, exercises: w.exercises.filter((e) => !e.groupId), groups: [] }; // a, d
    expect(relocateBreak(w, noCircuit, 2)).toBe(1); // after a, the item before the circuit
  });
  it("an exercise added before it doesn't move it to after something else", () => {
    const w = base();
    const added = { ...w, exercises: [slot("new", 5), ...w.exercises] }; // new, a, circuit, d
    expect(relocateBreak(w, added, 1)).toBe(2); // still after a
  });
  it("making a circuit and undoing one: it stays with its exercise", () => {
    const flat = workout({ exercises: [slot("a", 30), slot("b", 10), slot("c", 10)], groups: [] });
    const grouped = { ...flat, exercises: [slot("a", 30, { groupId: "g" }), slot("b", 10, { groupId: "g" }), slot("c", 10)], groups: [{ id: "g", rounds: 2 }] };
    expect(relocateBreak(flat, grouped, 2)).toBe(1); // after b -> after the circuit holding b
    expect(relocateBreak(flat, grouped, 3)).toBe(2); // after c
    expect(relocateBreak(grouped, flat, 1)).toBe(2); // after the circuit -> after its last exercise, b
  });
  it("keepBreaksInPlace moves planned and taken breaks, and gives the same object back when nothing moved", () => {
    const w = { ...base(), breaks: [{ id: "t1", startedAt: "2026-12-12T17:30:00.000Z", minutes: 4, at: 1 }] };
    const after = { ...w, exercises: [w.exercises[3], w.exercises[0], w.exercises[1], w.exercises[2]] }; // d, a, circuit
    const kept = keepBreaksInPlace(w, after);
    expect(kept.plannedBreaks!.find((b) => b.id === "p1")!.at).toBe(2);
    expect(kept.plannedBreaks!.find((b) => b.id === "p0")!.at).toBe(0);
    expect(kept.breaks![0].at).toBe(2);
    expect(keepBreaksInPlace(w, { ...w })).toEqual({ ...w });
    const same = { ...w };
    expect(keepBreaksInPlace(w, same)).toBe(same);
  });
});

describe("the live session keeps breaks in place", () => {
  it("remove, reorder, add next and make a circuit leave a planned break after its exercise", async () => {
    const { removeSlot, reorderSlots, addSlot, regroupSlots } = await import("./activeSession");
    const w = workout({ exercises: [slot("a", 30), slot("b", 10), slot("c", 10)], groups: [], plannedBreaks: [{ id: "p", at: 2, minutes: 20, kind: "food" }] });
    let s = startSession(w, T0);
    const at = (x: ActiveSession) => x.workout.plannedBreaks![0].at;
    expect(at(removeSlot(s, "a"))).toBe(1); // still after b
    expect(at(reorderSlots(s, [w.exercises[1], w.exercises[2], w.exercises[0]]))).toBe(1); // b, c, a: after b
    expect(at(addSlot(s, { id: "n", typeId: "t", values: { duration: 5 } }, "none", { pending: true }))).toBe(3); // a, n, b, c
    const grouped = regroupSlots(s, { exercises: [w.exercises[0], { ...w.exercises[1], groupId: "g" }, { ...w.exercises[2], groupId: "g" }], groups: [{ id: "g", rounds: 2 }] });
    expect(at(grouped)).toBe(2); // after the circuit holding b - the break was between b and c, a circuit has no inside
    // A break under way moves with its place too.
    s = apply(s, (x) => startBreak(x, T0 + MIN), T0 + MIN);
    expect(s.openBreak!.at).toBe(0);
    s = { ...s, openBreak: { ...s.openBreak!, at: 1 } };
    expect(removeSlot(s, "b").openBreak!.at).toBe(1); // after a
    expect(reorderSlots(s, [w.exercises[1], w.exercises[0], w.exercises[2]]).openBreak!.at).toBe(2); // b, a: after a
  });
});

describe("planned breaks can be skipped, taken breaks corrected", () => {
  const w = () => workout({ plannedBreaks: [{ id: "p1", at: 1, minutes: 20, kind: "food" }, { id: "p2", at: 2, minutes: 10, kind: "rest" }] });
  it("a skipped break is no longer due or counted; taking the skip back restores it", async () => {
    const { skipPlannedBreak, unskipPlannedBreak } = await import("./breaks");
    let s = startSession(w(), T0);
    s = logSlot(s, "a", { duration: 30 });
    expect(duePlannedBreak(s)?.id).toBe("p1");
    expect(pendingBreakMinutes(s, T0 + 30 * MIN)).toBe(30);
    s = skipPlannedBreak(s, "p1");
    expect(duePlannedBreak(s)).toBeUndefined(); // p2 waits for the circuit
    expect(pendingBreakMinutes(s, T0 + 30 * MIN)).toBe(10);
    expect(skipPlannedBreak(s, "p1")).toBe(s);
    expect(skipPlannedBreak(s, "nope")).toBe(s);
    // It survives an app restart.
    const back = parseStoredSession(serializeSession(s))!;
    expect(back.skippedBreaks).toEqual(["p1"]);
    s = unskipPlannedBreak(s, "p1");
    expect(duePlannedBreak(s)?.id).toBe("p1");
    expect("skippedBreaks" in s).toBe(false);
  });
  it("a planned break under way can't be skipped", async () => {
    const { skipPlannedBreak } = await import("./breaks");
    let s = startSession(w(), T0);
    s = apply(s, (x) => startBreak(x, T0 + MIN, "p1"), T0 + MIN);
    expect(skipPlannedBreak(s, "p1")).toBe(s);
  });
  it("a break taken is corrected or removed; the clock is untouched", async () => {
    const { changeTakenBreak } = await import("./breaks");
    const base = { ...w(), breaks: [{ id: "t1", startedAt: "2026-12-12T17:30:00.000Z", minutes: 1, at: 1, plannedId: "p1", reason: "food" as const }] };
    const fixed = changeTakenBreak(base, "t1", { minutes: 22, note: " rice ", reason: "rest" });
    expect(fixed.breaks![0]).toEqual({ id: "t1", startedAt: "2026-12-12T17:30:00.000Z", minutes: 22, at: 1, plannedId: "p1", reason: "rest", note: "rice" });
    expect(changeTakenBreak(fixed, "t1", { reason: null, note: "" }).breaks![0]).toEqual({ id: "t1", startedAt: "2026-12-12T17:30:00.000Z", minutes: 22, at: 1, plannedId: "p1" });
    expect(changeTakenBreak(base, "t1", { minutes: 9999 }).breaks![0].minutes).toBe(240);
    expect(changeTakenBreak(base, "t1", { at: 9 }).breaks![0].at).toBe(3);
    expect(changeTakenBreak(base, "t1", null).breaks).toBeUndefined();
    expect(changeTakenBreak(base, "nope", null)).toBe(base);
  });
});

describe("going on past a planned break skips it", () => {
  it("starting or logging an exercise after a pending break skips it; one before it doesn't", async () => {
    const { passBreaks } = await import("./breaks");
    const w = workout({ plannedBreaks: [{ id: "p1", at: 1, minutes: 20, kind: "food" }, { id: "p2", at: 3, minutes: 5, kind: "rest" }] });
    const s = startSession(w, T0);
    expect(passBreaks(s, "a").skipped).toEqual([]); // a comes before both
    const past = passBreaks(s, "c1"); // the circuit comes after the food break
    expect(past.skipped).toEqual(["p1"]);
    expect(past.session.skippedBreaks).toEqual(["p1"]);
    expect(passBreaks(past.session, "d").skipped).toEqual([]); // p2 is after d
    expect(passBreaks(s, "nope").session).toBe(s);
  });
  it("the next exercise doesn't start by itself while a planned break is due", async () => {
    const { autoStartDue } = await import("./phases");
    const w = workout({ plannedBreaks: [{ id: "p1", at: 1, minutes: 20, kind: "food" }] });
    let s = startSession(w, T0);
    s = apply(s, (x) => ({ ...x, warmupDone: true }), T0);
    s = logSlot(s, "a", { duration: 30 });
    expect(autoStartDue(s, { mode: 2, changeoverMin: 2, warmup: false })).toBeNull();
    const { skipPlannedBreak } = await import("./breaks");
    expect(autoStartDue(skipPlannedBreak(s, "p1"), { mode: 2, changeoverMin: 2, warmup: false })).not.toBeNull();
  });
});
