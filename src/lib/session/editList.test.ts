import { describe, it, expect } from "vitest";
import { editList, placeBreaks, type EditEntry } from "./editList";
import type { ExerciseSlot, PlannedBreak, SessionBreak } from "../types";

const slot = (id: string, groupId?: string): ExerciseSlot => ({ id, typeId: `t-${id}`, ...(groupId ? { groupId } : {}) });
const base = () => ({
  exercises: [slot("a"), slot("c1", "g"), slot("c2", "g"), slot("d")],
  groups: [{ id: "g", rounds: 2 }],
  plannedBreaks: [{ id: "food", at: 1, minutes: 20, kind: "food" }, { id: "end", at: 3, minutes: 5, kind: "rest" }] as PlannedBreak[],
  breaks: [
    { id: "t2", startedAt: "2026-12-30T13:20:00.000Z", minutes: 4, at: 0 },
    { id: "t1", startedAt: "2026-12-30T13:10:00.000Z", minutes: 3, at: 0 },
    { id: "tp", startedAt: "2026-12-30T13:30:00.000Z", minutes: 21, at: 1, plannedId: "food" },
  ] as SessionBreak[],
});
const ids = (l: EditEntry[]) => l.map((e) => e.id);
const move = (l: EditEntry[], id: string, to: number) => { const e = l.find((x) => x.id === id)!; const rest = l.filter((x) => x !== e); return [...rest.slice(0, to), e, ...rest.slice(to)]; };

describe("the Edit list holds the breaks too", () => {
  it("lays every break before its item: planned first, then taken by when; one taken for a plan shows as the plan", () => {
    expect(ids(editList(base()))).toEqual(["taken:t1", "taken:t2", "a", "break:food", "c1", "c2", "d", "break:end"]);
  });

  it("a break dragged to another place takes the place of the item above it; first with nothing above", () => {
    const w = base();
    let l = move(editList(w), "break:food", 7); // after d
    expect(placeBreaks(l, w).plannedBreaks!.find((p) => p.id === "food")!.at).toBe(3);
    // Its taken record moves with it.
    expect(placeBreaks(l, w).breaks!.find((b) => b.id === "tp")!.at).toBe(3);
    l = move(editList(w), "taken:t2", 7);
    expect(placeBreaks(l, w).breaks!.find((b) => b.id === "t2")!.at).toBe(3);
    l = move(editList(w), "break:end", 0);
    expect(placeBreaks(l, w).plannedBreaks!.find((p) => p.id === "end")!.at).toBe(0);
  });

  it("dropped inside a circuit, a break goes after the circuit; nothing moved, nothing changes", () => {
    const w = base();
    const l = move(editList(w), "break:end", 5); // between c1 and c2
    expect(ids(l).slice(4, 7)).toEqual(["c1", "break:end", "c2"]);
    expect(placeBreaks(l, w).plannedBreaks!.find((p) => p.id === "end")!.at).toBe(2);
    const same = placeBreaks(editList(w), w);
    same.plannedBreaks!.forEach((p, i) => expect(p).toBe(w.plannedBreaks[i]));
    same.breaks!.forEach((b, i) => expect(b).toBe(w.breaks[i]));
  });

  it("an exercise dragged past a break: the break stays after the item above it in the new order", () => {
    const w = base();
    const l = move(editList(w), "a", 7); // a to the end: c-circuit, d, a; food now first
    const exercises = [slot("c1", "g"), slot("c2", "g"), slot("d"), slot("a")];
    const placed = placeBreaks(l, { ...w, exercises });
    expect(placed.plannedBreaks!.find((p) => p.id === "food")!.at).toBe(0);
    expect(placed.plannedBreaks!.find((p) => p.id === "end")!.at).toBe(2); // after d, before a
  });
});

describe("a drop in the live Edit list", () => {
  it("moves the dropped break, keeps the one under way next to its exercise, keeps focus", async () => {
    const { startSession } = await import("./activeSession");
    const { startBreak } = await import("./breaks");
    const { arrangeSession } = await import("./editList");
    const w = { id: "w", status: "planned", date: null, weekId: "2026-W53", loadFactor: 0, ...base(), breaks: undefined } as never;
    let s = startSession(w, Date.parse("2026-12-30T13:00:00.000Z"));
    s = startBreak(s, Date.parse("2026-12-30T13:05:00.000Z")); // unplanned, before a (at 0)
    s = { ...s, currentIndex: 3 }; // d in focus
    const order = move(editList(s.workout), "break:food", 7);
    // a goes to the end as well.
    const reordered = move(order, "a", 7);
    const settled = { exercises: [slot("c1", "g"), slot("c2", "g"), slot("d"), slot("a")], groups: s.workout.groups };
    const out = arrangeSession(s, reordered, settled);
    expect(out.workout.exercises[out.currentIndex].id).toBe("d");
    // Dropped at the end, then a dragged below it: it sits after d (item 2), before a.
    expect(out.workout.plannedBreaks!.find((p) => p.id === "food")!.at).toBe(2);
    expect(out.openBreak!.at).toBe(0); // a break at the start stays at the start (relocateBreak)
  });
});
