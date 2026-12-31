import type { Workout } from "../types";
import { workoutItems } from "../exercise/groups";

/**
 * Where a break at `at` goes once the items changed (reordered, one removed or added, a circuit made or undone): it stays
 * after the item it followed - wherever that item went, inside a circuit now or not - or, with that item gone, after the
 * one before it, else before the one it preceded. "Before the first" stays first. Pure; `before` / `after` are the
 * session's exercises and circuits around the change.
 */
export function relocateBreak(before: Pick<Workout, "exercises" | "groups">, after: Pick<Workout, "exercises" | "groups">, at: number): number {
  const was = workoutItems(before).map((it) => (it.kind === "slot" ? [it.slot.id] : it.members.map((m) => m.slot.id)));
  const now = workoutItems(after).map((it) => (it.kind === "slot" ? [it.slot.id] : it.members.map((m) => m.slot.id)));
  const k = Math.max(0, Math.min(was.length, Math.round(Number.isFinite(at) ? at : was.length)));
  if (k === 0) return 0;
  const itemOf = (id: string) => now.findIndex((ids) => ids.includes(id));
  for (let i = k - 1; i >= 0; i--) {
    // The item it followed: the one now holding any of its exercises (its last first, if a circuit split up).
    const hit = [...was[i]].reverse().map(itemOf).find((x) => x !== -1);
    if (hit !== undefined) return hit + 1;
  }
  for (let i = k; i < was.length; i++) {
    const hit = was[i].map(itemOf).find((x) => x !== -1);
    if (hit !== undefined) return hit;
  }
  return Math.min(k, now.length);
}

/**
 * A workout after its items changed, with every break kept in place (`relocateBreak`): the planned ones and the ones
 * taken. Nothing else changes; the same object back when no break moved.
 */
export function keepBreaksInPlace<W extends Pick<Workout, "exercises" | "groups" | "plannedBreaks" | "breaks">>(before: Pick<Workout, "exercises" | "groups">, after: W): W {
  if (!after.plannedBreaks?.length && !after.breaks?.length) return after;
  let moved = false;
  const move = <B extends { at: number }>(b: B): B => {
    const at = relocateBreak(before, after, b.at);
    if (at === b.at) return b;
    moved = true;
    return { ...b, at };
  };
  const plannedBreaks = after.plannedBreaks?.map(move);
  const breaks = after.breaks?.map(move);
  return moved ? { ...after, ...(plannedBreaks ? { plannedBreaks } : {}), ...(breaks ? { breaks } : {}) } : after;
}
