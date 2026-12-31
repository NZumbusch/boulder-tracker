import type { ExerciseGroup, ExerciseSlot, PlannedBreak, SessionBreak } from "../types";
import { workoutItems } from "../exercise/groups";
import { slotStatus, type ActiveSession } from "./activeSession";
import { duePlannedBreak, openBreakOver, plannedBreaksOf, clampAt } from "./breaks";
import { wasStarted } from "./phases";

/**
 * The live session's list, in order, as rows that all have the same shape: the exercises and circuits, and every break
 * where it sits among them - planned (waiting, due, under way, taken, skipped), taken unplanned, and an unplanned one
 * under way. Each row carries one state, which is all the screen needs to draw it (one look per state, the same for an
 * exercise and a break). Pure: `now` only decides whether a planned break under way is over its time.
 */

/** An exercise or circuit: still to come, the one whose turn it is, running, started and paused, done, skipped. */
export type ItemState = "waiting" | "next" | "running" | "paused" | "done" | "skipped";
/** A break: still to come, its turn (the items before it are done), under way, over its time, taken, skipped. */
export type BreakState = "waiting" | "due" | "running" | "over" | "taken" | "skipped";

export type LiveRow =
  | { kind: "exercise"; key: string; slot: ExerciseSlot; index: number; number: number; state: ItemState }
  | {
      kind: "circuit";
      key: string;
      group: ExerciseGroup;
      members: { slot: ExerciseSlot; index: number; number: number; state: ItemState }[];
      number: number;
      state: ItemState;
    }
  | { kind: "break"; key: string; at: number; planned?: PlannedBreak; taken?: SessionBreak; open: boolean; state: BreakState };

/** The state of one exercise in the live session. */
export function exerciseState(session: ActiveSession, slot: ExerciseSlot, index: number): ItemState {
  const status = slotStatus(slot);
  if (status === "done") return "done";
  if (status === "skipped") return "skipped";
  if (session.activeSlotId === slot.id) return session.runningSince === null ? "paused" : "running";
  if (wasStarted(session, slot.id)) return "paused";
  return index === session.currentIndex ? "next" : "waiting";
}

/** A circuit's state from its exercises': running if one runs, settled when all are, else its turn if it holds the focus. */
function circuitState(members: { state: ItemState }[]): ItemState {
  const states = members.map((m) => m.state);
  if (states.includes("running")) return "running";
  if (states.every((s) => s === "done" || s === "skipped")) return states.includes("done") ? "done" : "skipped";
  if (states.includes("paused")) return "paused";
  return states.includes("next") ? "next" : "waiting";
}

export function liveRows(session: ActiveSession, now: number): LiveRow[] {
  const workout = session.workout;
  const items = workoutItems(workout);
  const taken = workout.breaks ?? [];
  const planned = plannedBreaksOf(workout);
  const plannedIds = new Set(planned.map((b) => b.id));
  const skipped = new Set(session.skippedBreaks ?? []);
  const due = duePlannedBreak(session)?.id;
  const open = session.openBreak;
  const over = openBreakOver(session, now);

  const breaksAt = (k: number): LiveRow[] => {
    const rows: LiveRow[] = [];
    for (const b of planned.filter((p) => p.at === k)) {
      const record = taken.find((t) => t.plannedId === b.id);
      const running = open?.plannedId === b.id;
      const state: BreakState = record ? "taken" : running ? (over ? "over" : "running") : skipped.has(b.id) ? "skipped" : due === b.id ? "due" : "waiting";
      rows.push({ kind: "break", key: `break:${b.id}`, at: k, planned: b, ...(record ? { taken: record } : {}), open: running, state });
    }
    const unplanned = taken
      .filter((t) => !(t.plannedId && plannedIds.has(t.plannedId)) && clampAt(workout, t.at) === k)
      .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    for (const t of unplanned) rows.push({ kind: "break", key: `taken:${t.id}`, at: k, taken: t, open: false, state: "taken" });
    if (open && !open.plannedId && clampAt(workout, open.at) === k) rows.push({ kind: "break", key: "open", at: k, open: true, state: "running" });
    return rows;
  };

  const rows: LiveRow[] = [];
  items.forEach((item, k) => {
    rows.push(...breaksAt(k));
    if (item.kind === "slot") {
      rows.push({ kind: "exercise", key: item.slot.id, slot: item.slot, index: item.index, number: k + 1, state: exerciseState(session, item.slot, item.index) });
    } else {
      const members = item.members.map((m, j) => ({ slot: m.slot, index: m.index, number: j + 1, state: exerciseState(session, m.slot, m.index) }));
      rows.push({ kind: "circuit", key: `group:${item.group.id}`, group: item.group, members, number: k + 1, state: circuitState(members) });
    }
  });
  rows.push(...breaksAt(items.length));
  return rows;
}
