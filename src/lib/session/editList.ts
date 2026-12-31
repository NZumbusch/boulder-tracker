import type { ExerciseGroup, ExerciseSlot, PlannedBreak, SessionBreak } from "../types";
import { workoutItems } from "../exercise/groups";
import { plannedBreaksOf, clampAt } from "./breaks";
import { regroupSlots, type ActiveSession } from "./activeSession";

/**
 * The live session's Edit list: the exercises and every break, in one draggable list. A break sits before the item it
 * precedes, as in the run list (`liveRows`): planned ones first, then those taken, by when.
 */
export type EditEntry =
  | { id: string; kind: "slot"; slot: ExerciseSlot }
  | { id: string; kind: "planned"; planned: PlannedBreak }
  | { id: string; kind: "taken"; taken: SessionBreak };

type ListShape = { exercises: ExerciseSlot[]; groups?: ExerciseGroup[]; plannedBreaks?: PlannedBreak[]; breaks?: SessionBreak[] };

export function editList(w: ListShape): EditEntry[] {
  const items = workoutItems(w);
  const planned = plannedBreaksOf(w);
  const taken = (w.breaks ?? []).filter((b) => !b.plannedId).slice().sort((a, b) => a.startedAt.localeCompare(b.startedAt));
  const out: EditEntry[] = [];
  const breaksAt = (k: number, last: boolean) => {
    const here = (at: number) => (last ? at >= k : at === k);
    for (const p of planned) if (here(p.at)) out.push({ id: `break:${p.id}`, kind: "planned", planned: p });
    for (const t of taken) if (here(clampAt(w, t.at))) out.push({ id: `taken:${t.id}`, kind: "taken", taken: t });
  };
  items.forEach((item, k) => {
    breaksAt(k, false);
    const slots = item.kind === "slot" ? [{ slot: item.slot }] : item.members;
    for (const m of slots) out.push({ id: m.slot.id, kind: "slot", slot: m.slot });
  });
  breaksAt(items.length, true);
  return out;
}

/**
 * Where each break in a dropped Edit list now sits: after the item that holds the exercise just above it (after its
 * circuit, if that is in one - a break doesn't split a circuit), or first with nothing above. `settled` is the list as
 * the drop left it (circuits joined or left). Breaks not in `order` (the one under way) keep their place. A taken
 * break that belongs to a plan moves with that plan.
 */
export function placeBreaks(order: EditEntry[], settled: ListShape): { plannedBreaks?: PlannedBreak[]; breaks?: SessionBreak[] } {
  const items = workoutItems(settled);
  const itemOf = new Map<string, number>();
  items.forEach((item, k) => (item.kind === "slot" ? [item.slot] : item.members.map((m) => m.slot)).forEach((s) => itemOf.set(s.id, k)));
  const newAt = new Map<string, number>(); // break key -> at
  let above: string | null = null;
  for (const e of order) {
    if (e.kind === "slot") above = e.slot.id;
    else newAt.set(e.id, above === null ? 0 : (itemOf.get(above) ?? items.length - 1) + 1);
  }
  const plannedBreaks = settled.plannedBreaks?.map((p) => {
    const at = newAt.get(`break:${p.id}`);
    return at === undefined || at === p.at ? p : { ...p, at };
  });
  const breaks = settled.breaks?.map((b) => {
    const at = b.plannedId ? newAt.get(`break:${b.plannedId}`) : newAt.get(`taken:${b.id}`);
    return at === undefined || at === b.at ? b : { ...b, at };
  });
  return { plannedBreaks, breaks };
}

/**
 * A drop in the live Edit list, applied: the exercises as the drop settled them, every break kept next to what it was
 * next to (the one under way too), then each break that was in the list put where it was dropped.
 */
export function arrangeSession(session: ActiveSession, order: EditEntry[], settled: { exercises: ExerciseSlot[]; groups?: ExerciseGroup[] }): ActiveSession {
  const kept = regroupSlots(session, settled);
  const placed = placeBreaks(order, kept.workout);
  return { ...kept, workout: { ...kept.workout, plannedBreaks: placed.plannedBreaks, breaks: placed.breaks } };
}
