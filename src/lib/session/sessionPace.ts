import type { ExerciseSlot } from "../types";
import { workoutItems, groupMinutes, type GroupMode } from "../exercise/groups";
import { estimateSlotDuration, DEFAULT_EXERCISE_MINUTES } from "../planning/sessionDuration";
import { elapsedMs, slotElapsedMs, slotStatus, type ActiveSession } from "./activeSession";
import { pendingBreakMinutes, plannedBreakMinutes } from "./breaks";

/**
 * How a running session is doing against its plan: what is left, when it
 * should end, and whether it is running long or short.
 *
 * One row per thing to do - an exercise, or a circuit as a whole (its members
 * are done together, so it is timed together). For each row:
 *
 * - `plannedMin`: what the plan gave it - the prescribed values' estimate, 0
 *   for an exercise added on the spot (it was never planned).
 * - `spentMin`: the time the session's per-exercise clock put on it (a circuit:
 *   its members' together).
 * - `remainingMin`: for a pending row, what the plan still expects -
 *   `plannedMin - spentMin`, never below zero; 0 once it is done or skipped.
 *
 * When the session has a `plannedDuration` (warm-up and changeovers are often
 * in it but in no exercise), every row's plan is scaled so the rows add up to
 * it - the slack is shared out over the session rather than showing up as
 * "ahead" from the first minute. Judgment call, logged in `docs/HANDOVER.md` (2026-11-29).
 *
 * The finish estimate is `elapsed + remaining`: the session's own running time
 * (pauses never count) plus what the pending rows still need.
 */
export interface PaceRow {
  /** The slot id, or `group:<id>` for a circuit. */
  key: string;
  kind: "slot" | "group";
  /** The slot ids in it (one for an exercise). */
  slotIds: string[];
  status: "done" | "skipped" | "pending";
  plannedMin: number;
  spentMin: number;
  remainingMin: number;
}

export interface SessionPace {
  rows: PaceRow[];
  /** What the plan said the session takes, in minutes. */
  plannedMin: number;
  /** Running time so far, in minutes (not rounded). */
  elapsedMin: number;
  /** What the pending exercises still need, in minutes. */
  remainingMin: number;
  /** How many rows are still to do. */
  pendingCount: number;
  /** elapsed + remaining. */
  projectedMin: number;
  /** projected - planned: above zero the session runs long, below it short. */
  deltaMin: number;
  /** Wall-clock epoch ms the session should end at, at this pace: the exercises left plus the planned breaks still to come. */
  finishAt: number;
  /** Minutes of planned breaks still to come (the one under way: what is left of it). Not in `remainingMin`. */
  breakMin: number;
}

/** A slot's planned length: the prescribed values only - what is logged is not the plan. */
function plannedSlotMinutes(slot: ExerciseSlot): number {
  if (!slot.prescribed) return 0;
  return estimateSlotDuration(slot, slot.prescribed) ?? DEFAULT_EXERCISE_MINUTES;
}

function rowStatus(slots: ExerciseSlot[]): PaceRow["status"] {
  const statuses = slots.map(slotStatus);
  if (statuses.some((s) => s === "pending")) return "pending";
  return statuses.some((s) => s === "done") ? "done" : "skipped";
}

export function sessionPace(session: ActiveSession, now: number): SessionPace {
  const workout = session.workout;
  // A circuit's plan: its prescribed members laid out in rounds ("planned" reads only prescribed values).
  const groupPlan = groupMinutes(workout, "planned" satisfies GroupMode);
  const raw: Array<Omit<PaceRow, "remainingMin">> = [];
  for (const item of workoutItems(workout)) {
    const slots = item.kind === "slot" ? [item.slot] : item.members.map((m) => m.slot);
    const spentMs = slots.reduce((t, s) => t + slotElapsedMs(session, s.id, now), 0);
    raw.push({
      key: item.kind === "slot" ? item.slot.id : `group:${item.group.id}`,
      kind: item.kind,
      slotIds: slots.map((s) => s.id),
      status: rowStatus(slots),
      plannedMin: item.kind === "slot" ? plannedSlotMinutes(item.slot) : groupPlan.get(item.group.id) ?? 0,
      spentMin: spentMs / 60_000,
    });
  }

  const rowSum = raw.reduce((t, r) => t + r.plannedMin, 0);
  const declared = Number(workout.plannedDuration);
  // The planned length is wall-clock and holds the planned breaks; the exercises share what is left of it.
  const plannedBreaks = plannedBreakMinutes(workout);
  const plannedMin = Number.isFinite(declared) && declared > 0 ? Math.max(rowSum > 0 ? 1 : 0, declared - plannedBreaks) : rowSum;
  const scale = rowSum > 0 ? plannedMin / rowSum : 1;

  const rows: PaceRow[] = raw.map((r) => {
    const planned = r.plannedMin * scale;
    return { ...r, plannedMin: planned, remainingMin: r.status === "pending" ? Math.max(0, planned - r.spentMin) : 0 };
  });

  const elapsedMin = elapsedMs(session, now) / 60_000;
  const remainingMin = rows.reduce((t, r) => t + r.remainingMin, 0);
  const projectedMin = elapsedMin + remainingMin;
  const breakMin = pendingBreakMinutes(session, now);
  return {
    rows,
    plannedMin,
    elapsedMin,
    remainingMin,
    pendingCount: rows.filter((r) => r.status === "pending").length,
    projectedMin,
    deltaMin: projectedMin - plannedMin,
    finishAt: now + (remainingMin + breakMin) * 60_000,
    breakMin,
  };
}

/** "+4m" / "−3m" / "on plan" for a difference in minutes (under half a minute is on plan). */
export function formatDelta(minutes: number): string {
  const m = Math.round(minutes);
  if (m === 0) return "on plan";
  const abs = Math.abs(m);
  const text = abs < 60 ? `${abs}m` : `${Math.floor(abs / 60)}h${abs % 60 ? ` ${abs % 60}m` : ""}`;
  return `${m > 0 ? "+" : "−"}${text}`;
}

/** How far behind the plan (minutes) the pace alert first speaks up, and again at every further multiple. */
export const PACE_ALERT_MINUTES = 15;

/**
 * What could be left out to catch up `behindMin`: pending items from the end of the session (the accessories and
 * cool-down usually sit there), never the one in progress (`currentKey`), until their remaining time covers it.
 * Empty when nothing is left to cut.
 */
export function cutSuggestion(pace: SessionPace, behindMin: number, currentKey?: string): PaceRow[] {
  const out: PaceRow[] = [];
  let saved = 0;
  for (const row of [...pace.rows].reverse()) {
    if (saved >= behindMin) break;
    if (row.status !== "pending" || row.key === currentKey || row.remainingMin <= 0) continue;
    out.push(row);
    saved += row.remainingMin;
  }
  return out.reverse();
}

/** Which alert step the session is at: 0 under `PACE_ALERT_MINUTES` behind, 1 from there, 2 from twice that... */
export function paceAlertStep(deltaMin: number): number {
  return deltaMin >= PACE_ALERT_MINUTES ? Math.floor(deltaMin / PACE_ALERT_MINUTES) : 0;
}
