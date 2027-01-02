import type { BreakReason, ExerciseSlot, PlannedBreak } from "../types";
import { workoutItems, groupMinutes, type GroupMode } from "../exercise/groups";
import { estimateSlotDuration, DEFAULT_EXERCISE_MINUTES, type LearnedDurations } from "../planning/sessionDuration";
import { elapsedMs, slotElapsedMs, slotStatus, type ActiveSession } from "./activeSession";
import { clampAt, openBreakMs, pendingBreakMinutes, plannedBreakMinutes, plannedBreaksOf } from "./breaks";
import { segmentTotals, plannedChangeoverTotal } from "./phases";
import type { SessionSettings } from "./settings";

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
 * Each row keeps its own plan (Board 50 min reads 50). Beside the rows: the
 * warm-up (planned `warmup.minutes`, measured) and the changeovers (the
 * planned changeover per gap, plus whatever the session's `plannedDuration`,
 * less its planned breaks, has beyond everything else - rest between - and
 * measured from the recorded stretches, `lib/session/phases.ts`). Until
 * 2026-12-16 the planned length was shared out over the rows, which made an
 * exercise read longer than planned ("Board 50 min" as 1h 5m). Nothing pads
 * a plan: one whose parts add up to more than its length plans their sum.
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
  /** The warm-up: its planned minutes, the time it took (measured), what is left of it. Null with none planned and none taken. In `remainingMin`. */
  warmup: PaceLine | null;
  /**
   * Changeovers between exercises (the planned changeover per gap, plus whatever the session length has beyond its
   * exercises, warm-up and changeovers - rests between) and the time they took. Null when there is nothing to show.
   */
  changeover: PaceLine | null;
  /** The session's breaks in order (see PaceBreak). */
  breaks: PaceBreak[];
  /** Minutes spent in breaks so far (taken ones and the one under way). */
  breakSpentMin: number;
}

/**
 * A break of the running session, for the Time sheet: planned ones (still to come, under way, or taken) and unplanned
 * ones (taken, or the one under way), each at its place among the rows (`at` = rows before it). Breaks are never
 * session time: they are not in `remainingMin`/`projectedMin`, only in `finishAt` (what is left of the planned ones).
 */
export interface PaceBreak {
  /** The planned break's id, the taken break's id, or "open". */
  key: string;
  at: number;
  planned?: PlannedBreak;
  reason?: BreakReason;
  note?: string;
  status: "pending" | "open" | "done";
  /** The planned break's minutes, 0 for an unplanned one. */
  plannedMin: number;
  spentMin: number;
  /** Pending: its planned minutes; under way: what is left of them; else 0. */
  remainingMin: number;
}

export interface PaceLine {
  plannedMin: number;
  spentMin: number;
  remainingMin: number;
}

/**
 * What the pace depends on beyond the session: the default changeover per gap (Settings → Live sessions; a session's
 * own wins) and how long each exercise type takes you.
 */
export type PaceSettings = Pick<SessionSettings, "changeoverMin" | "learned">;

/** A slot's planned length: the prescribed values only - what is logged is not the plan. */
function plannedSlotMinutes(slot: ExerciseSlot, learned: LearnedDurations): number {
  if (!slot.prescribed) return 0;
  return estimateSlotDuration(slot, learned, slot.prescribed) ?? DEFAULT_EXERCISE_MINUTES;
}

function rowStatus(slots: ExerciseSlot[]): PaceRow["status"] {
  const statuses = slots.map(slotStatus);
  if (statuses.some((s) => s === "pending")) return "pending";
  return statuses.some((s) => s === "done") ? "done" : "skipped";
}

export function sessionPace(session: ActiveSession, now: number, settings: PaceSettings): SessionPace {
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
      plannedMin: item.kind === "slot" ? plannedSlotMinutes(item.slot, settings.learned) : groupPlan.get(item.group.id) ?? 0,
      spentMin: spentMs / 60_000,
    });
  }

  const rowSum = raw.reduce((t, r) => t + r.plannedMin, 0);
  const rows: PaceRow[] = raw.map((r) => ({ ...r, remainingMin: r.status === "pending" ? Math.max(0, r.plannedMin - r.spentMin) : 0 }));
  const elapsedMin = elapsedMs(session, now) / 60_000;
  const pendingCount = rows.filter((r) => r.status === "pending").length;

  // Warm-up and changeovers: planned from the session, measured from its recorded stretches. A session from before
  // stretches were recorded books all its time off exercises as changeover.
  const tracked = session.segment !== undefined || (workout.segments?.length ?? 0) > 0;
  const totals = segmentTotals(workout, session.segment, now);
  const spentOnRows = rows.reduce((t, r) => t + r.spentMin, 0);
  const warmupSpent = tracked ? totals.warmup : 0;
  const changeoverSpent = tracked ? totals.changeover : Math.max(0, elapsedMin - spentOnRows);
  const warmupPlanned = Math.max(0, Number(workout.warmup?.minutes) || 0);
  let changeoverPlanned = plannedChangeoverTotal(workout, settings.changeoverMin);
  // The planned length is wall-clock: it holds the planned breaks; what it has beyond the rest is rest between exercises.
  const declared = Number(workout.plannedDuration);
  const net = Number.isFinite(declared) && declared > 0 ? declared - plannedBreakMinutes(workout) : 0;
  const slack = net - (rowSum + warmupPlanned + changeoverPlanned);
  if (slack > 0) changeoverPlanned += slack;
  const plannedMin = rowSum + warmupPlanned + changeoverPlanned;

  const warmupOpen = !session.warmupDone && session.activeSlotId !== undefined;
  const warmup = warmupPlanned > 0 || warmupSpent >= 1
    ? { plannedMin: warmupPlanned, spentMin: warmupSpent, remainingMin: warmupOpen ? Math.max(0, warmupPlanned - warmupSpent) : 0 }
    : null;
  const changeover = changeoverPlanned >= 1 || changeoverSpent >= 1
    ? { plannedMin: changeoverPlanned, spentMin: changeoverSpent, remainingMin: pendingCount > 0 ? Math.max(0, changeoverPlanned - changeoverSpent) : 0 }
    : null;
  const remainingMin = rows.reduce((t, r) => t + r.remainingMin, 0) + (warmup?.remainingMin ?? 0) + (changeover?.remainingMin ?? 0);
  const projectedMin = elapsedMin + remainingMin;
  const breakMin = pendingBreakMinutes(session, now);
  const breaks = paceBreaks(session, now);
  return {
    rows,
    plannedMin,
    elapsedMin,
    remainingMin,
    pendingCount,
    projectedMin,
    deltaMin: projectedMin - plannedMin,
    finishAt: now + (remainingMin + breakMin) * 60_000,
    breakMin,
    warmup,
    changeover,
    breaks,
    breakSpentMin: breaks.reduce((t, b) => t + b.spentMin, 0),
  };
}

/** The session's breaks for the Time sheet, ordered by place: planned ones first at a place, then unplanned ones. */
export function paceBreaks(session: ActiveSession, now: number): PaceBreak[] {
  const workout = session.workout;
  const taken = workout.breaks ?? [];
  const open = session.openBreak;
  const openMin = openBreakMs(session, now) / 60_000;
  const planned = plannedBreaksOf(workout);
  const plannedIds = new Set(planned.map((b) => b.id));
  const out: PaceBreak[] = planned.map((b) => {
    const t = taken.find((x) => x.plannedId === b.id);
    const base = { key: b.id, at: b.at, planned: b, reason: b.kind, ...(b.note ? { note: b.note } : {}), plannedMin: b.minutes };
    if (t) return { ...base, ...(t.note ? { note: t.note } : {}), status: "done" as const, spentMin: t.minutes, remainingMin: 0 };
    if (open?.plannedId === b.id) return { ...base, ...(open.note ? { note: open.note } : {}), status: "open" as const, spentMin: openMin, remainingMin: Math.max(0, b.minutes - openMin) };
    return { ...base, status: "pending" as const, spentMin: 0, remainingMin: b.minutes };
  });
  for (const t of taken) {
    if (t.plannedId && plannedIds.has(t.plannedId)) continue;
    out.push({ key: t.id, at: clampAt(workout, t.at), ...(t.reason ? { reason: t.reason } : {}), ...(t.note ? { note: t.note } : {}), status: "done", plannedMin: 0, spentMin: t.minutes, remainingMin: 0 });
  }
  if (open && !(open.plannedId && plannedIds.has(open.plannedId))) {
    out.push({ key: "open", at: clampAt(workout, open.at), ...(open.reason ? { reason: open.reason } : {}), ...(open.note ? { note: open.note } : {}), status: "open", plannedMin: 0, spentMin: openMin, remainingMin: 0 });
  }
  // Stable: at one place the planned ones keep their order, unplanned ones follow.
  return out.map((b, i) => ({ b, i })).sort((x, y) => x.b.at - y.b.at || x.i - y.i).map((x) => x.b);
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
