import type { BreakReason, PlannedBreak, SessionBreak, Workout } from "../types";
import { workoutItems } from "../exercise/groups";
import { pause, resume, slotStatus, type ActiveSession, type OpenBreak } from "./activeSession";
import { formatMinutes } from "../format";
export { relocateBreak, keepBreaksInPlace } from "./breakPlace";

/**
 * Breaks in a session: planned ones (dinner, a long rest - `Workout.plannedBreaks`)
 * and the ones actually taken (`Workout.breaks`). A pause in a live session is
 * a break: it opens one (`startBreak`), and resuming records it with its
 * reason (`endBreak`). Break time is never training time - the session clock
 * stops - so load, durations and pace are as before; breaks only add what
 * happened in between. Pure: the store applies these.
 *
 * Positions (`at`) count the session's items (`workoutItems`: a circuit is one),
 * so a break is "after the 3rd item" and survives a template being copied into
 * weeks, where exercise ids are regenerated.
 */

export const BREAK_REASONS: { id: BreakReason; label: string; icon: string }[] = [
  { id: "food", label: "Food", icon: "ic:baseline-restaurant" },
  { id: "rest", label: "Rest", icon: "ic:baseline-airline-seat-recline-normal" },
  { id: "interrupted", label: "Interrupted", icon: "ic:baseline-phone-in-talk" },
  { id: "moving", label: "Moving spots", icon: "ic:baseline-directions-walk" },
  { id: "pain", label: "Pain", icon: "ic:baseline-healing" },
  { id: "other", label: "Other", icon: "ic:baseline-more-horiz" },
];
export const breakReasonLabel = (r?: BreakReason) => BREAK_REASONS.find((b) => b.id === r)?.label ?? "Break";
/** The kinds a planned break can be (what it is for). */
export const PLANNED_BREAK_KINDS: BreakReason[] = ["food", "rest", "moving", "other"];

/** A pause shorter than this is a breather, not a break: not recorded, not asked about. */
export const MIN_BREAK_MS = 60_000;
export const MAX_BREAK_MINUTES = 240;
export const MAX_BREAK_NOTE = 200;

/** How many items the session has. */
export function itemCount(workout: Pick<Workout, "exercises" | "groups">): number {
  return workoutItems(workout).length;
}

/** A position clamped to the session's items. */
export function clampAt(workout: Pick<Workout, "exercises" | "groups">, at: number): number {
  const n = itemCount(workout);
  return Math.max(0, Math.min(n, Math.round(Number.isFinite(at) ? at : n)));
}

/** The planned breaks in order of position (then as written), with positions clamped. */
export function plannedBreaksOf(workout: Pick<Workout, "exercises" | "groups" | "plannedBreaks">): PlannedBreak[] {
  return (workout.plannedBreaks ?? [])
    .map((b, i) => ({ b: { ...b, at: clampAt(workout, b.at) }, i }))
    .sort((x, y) => x.b.at - y.b.at || x.i - y.i)
    .map((x) => x.b);
}

/**
 * The breaks that sit before item `at` (at = items: after the last), in order: each planned break with the break taken
 * for it (if any), then the breaks taken there unplanned. For the session view and the editor, which show them in place.
 */
export function breaksAtPosition(
  workout: Pick<Workout, "exercises" | "groups" | "plannedBreaks" | "breaks">,
  at: number,
): { planned?: PlannedBreak; taken?: SessionBreak }[] {
  const taken = workout.breaks ?? [];
  const planned = plannedBreaksOf(workout).filter((b) => b.at === at).map((b) => ({ planned: b, taken: taken.find((t) => t.plannedId === b.id) }));
  const plannedIds = new Set((workout.plannedBreaks ?? []).map((b) => b.id));
  const unplanned = taken.filter((t) => !(t.plannedId && plannedIds.has(t.plannedId)) && clampAt(workout, t.at) === at).map((t) => ({ taken: t }));
  return [...planned, ...unplanned];
}

/** Items before the one with this slot index - where a break taken now sits. */
export function positionOfSlot(workout: Pick<Workout, "exercises" | "groups">, slotIndex: number): number {
  const items = workoutItems(workout);
  const i = items.findIndex((it) => (it.kind === "slot" ? it.index === slotIndex : it.members.some((m) => m.index === slotIndex)));
  return i === -1 ? items.length : i;
}

/** How many items are settled (all their exercises done or skipped), counting from the start until the first that isn't. */
export function settledItems(workout: Pick<Workout, "exercises" | "groups">): number {
  const items = workoutItems(workout);
  let n = 0;
  for (const it of items) {
    const slots = it.kind === "slot" ? [it.slot] : it.members.map((m) => m.slot);
    if (slots.some((s) => slotStatus(s) === "pending")) break;
    n++;
  }
  return n;
}

/** Planned breaks not taken yet (none of the recorded breaks, nor the open one, is it) and not skipped. */
export function pendingPlannedBreaks(session: ActiveSession): PlannedBreak[] {
  const taken = new Set([...(session.workout.breaks ?? []).map((b) => b.plannedId), session.openBreak?.plannedId, ...(session.skippedBreaks ?? [])].filter(Boolean));
  return plannedBreaksOf(session.workout).filter((b) => !taken.has(b.id));
}

/** The planned break that is due: the first pending one whose items before it are all settled. */
export function duePlannedBreak(session: ActiveSession): PlannedBreak | undefined {
  const settled = settledItems(session.workout);
  return pendingPlannedBreaks(session).find((b) => b.at <= settled);
}

/** Minutes of the planned breaks still to come (the open one's remaining time included). */
export function pendingBreakMinutes(session: ActiveSession, now: number): number {
  const pending = pendingPlannedBreaks(session).reduce((t, b) => t + b.minutes, 0);
  const open = session.openBreak?.plannedId ? plannedBreaksOf(session.workout).find((b) => b.id === session.openBreak!.plannedId) : undefined;
  const openLeft = open ? Math.max(0, open.minutes - openBreakMs(session, now) / 60_000) : 0;
  return pending + openLeft;
}

/** All the planned break minutes of a session or template. */
export function plannedBreakMinutes(workout: Pick<Workout, "plannedBreaks">): number {
  return (workout.plannedBreaks ?? []).reduce((t, b) => t + (Number.isFinite(b.minutes) ? b.minutes : 0), 0);
}

export function openBreakMs(session: ActiveSession, now: number): number {
  return session.openBreak ? Math.max(0, now - session.openBreak.startedAt) : 0;
}

/**
 * Whether the break under way is a planned one that has run past its time. Only then is a break shown in the warning
 * colour (orange means "too long" across the app); a break on time is shown in the primary colour, as what is going on now.
 */
export function openBreakOver(session: ActiveSession, now: number): boolean {
  const id = session.openBreak?.plannedId;
  const planned = id ? plannedBreaksOf(session.workout).find((b) => b.id === id) : undefined;
  return !!planned && openBreakMs(session, now) > planned.minutes * 60_000;
}

/**
 * Pauses the session and opens a break where it stands - the planned one
 * if given (its kind becomes the reason). Already paused: the open break
 * stays (a planned one started while paused takes it over).
 */
export function startBreak(session: ActiveSession, now: number, plannedId?: string): ActiveSession {
  const planned = plannedId ? plannedBreaksOf(session.workout).find((b) => b.id === plannedId) : undefined;
  const paused = pause(session, now);
  if (paused.openBreak && !planned) return paused;
  const at = planned ? planned.at : positionOfSlot(session.workout, session.currentIndex);
  const open: OpenBreak = { startedAt: paused.openBreak?.startedAt ?? now, at, ...(planned ? { plannedId: planned.id, reason: planned.kind } : {}) };
  if (paused.openBreak?.note) open.note = paused.openBreak.note;
  if (!planned && paused.openBreak?.reason) open.reason = paused.openBreak.reason;
  return { ...paused, openBreak: open };
}

/** Sets the open break's reason and note (while it runs). */
export function describeOpenBreak(session: ActiveSession, patch: { reason?: BreakReason; note?: string }): ActiveSession {
  if (!session.openBreak) return session;
  const next: OpenBreak = { ...session.openBreak };
  if (patch.reason !== undefined) next.reason = patch.reason;
  if (patch.note !== undefined) {
    const note = patch.note.trim().slice(0, MAX_BREAK_NOTE);
    if (note) next.note = note; else delete next.note;
  }
  return { ...session, openBreak: next };
}

/** The open break as it would be recorded at `now`, or null when it is too short (and not planned). */
export function closeBreak(open: OpenBreak, now: number, newId: () => string): SessionBreak | null {
  const ms = Math.max(0, now - open.startedAt);
  if (ms < MIN_BREAK_MS && !open.plannedId) return null;
  return {
    id: newId(),
    startedAt: new Date(open.startedAt).toISOString(),
    minutes: Math.round((ms / 60_000) * 10) / 10,
    at: open.at,
    ...(open.reason ? { reason: open.reason } : {}),
    ...(open.note ? { note: open.note } : {}),
    ...(open.plannedId ? { plannedId: open.plannedId } : {}),
  };
}

/** Ends the open break: records it (with the reason and note given now, if any) and resumes the session. */
export function endBreak(session: ActiveSession, now: number, newId: () => string, patch: { reason?: BreakReason; note?: string } = {}): ActiveSession {
  const described = describeOpenBreak(session, patch);
  const open = described.openBreak;
  const resumed = resume({ ...described, openBreak: undefined }, now);
  if (!open) return resumed;
  const record = closeBreak(open, now, newId);
  if (!record) return resumed;
  return { ...resumed, workout: { ...resumed.workout, breaks: [...(resumed.workout.breaks ?? []), record] } };
}

/** Skips a planned break (not taken this time): it is no longer due and no longer counts in the time left. */
export function skipPlannedBreak(session: ActiveSession, plannedId: string): ActiveSession {
  const known = (session.workout.plannedBreaks ?? []).some((b) => b.id === plannedId);
  if (!known || session.skippedBreaks?.includes(plannedId) || session.openBreak?.plannedId === plannedId) return session;
  return { ...session, skippedBreaks: [...(session.skippedBreaks ?? []), plannedId] };
}

/**
 * Going on past planned breaks not taken: starting or logging an exercise that comes after a pending planned break
 * skips it (it is no longer due; Undo takes the skip back). Gives the session and the breaks it skipped.
 */
export function passBreaks(session: ActiveSession, slotId: string): { session: ActiveSession; skipped: string[] } {
  const index = session.workout.exercises.findIndex((s) => s.id === slotId);
  if (index === -1) return { session, skipped: [] };
  const position = positionOfSlot(session.workout, index);
  const passed = pendingPlannedBreaks(session).filter((b) => b.at <= position).map((b) => b.id);
  if (!passed.length) return { session, skipped: [] };
  return { session: { ...session, skippedBreaks: [...(session.skippedBreaks ?? []), ...passed] }, skipped: passed };
}

/** Takes a skip back: the planned break is pending again. */
export function unskipPlannedBreak(session: ActiveSession, plannedId: string): ActiveSession {
  if (!session.skippedBreaks?.includes(plannedId)) return session;
  const rest = session.skippedBreaks.filter((id) => id !== plannedId);
  const { skippedBreaks: _s, ...without } = session;
  return rest.length ? { ...session, skippedBreaks: rest } : without;
}

/**
 * Corrects a break taken (its length, why, a note, or where it sat) or, with `patch` null, removes it - the session
 * clock is not touched (break time never counted). Unknown id: the workout as it was.
 */
export function changeTakenBreak<W extends Pick<Workout, "exercises" | "groups" | "breaks">>(
  workout: W,
  breakId: string,
  patch: { minutes?: number; reason?: BreakReason | null; note?: string; at?: number } | null,
): W {
  const list = workout.breaks ?? [];
  const old = list.find((b) => b.id === breakId);
  if (!old) return workout;
  if (patch === null) {
    const rest = list.filter((b) => b.id !== breakId);
    return { ...workout, breaks: rest.length ? rest : undefined };
  }
  const next: SessionBreak = { ...old };
  if (patch.minutes !== undefined && Number.isFinite(patch.minutes)) next.minutes = Math.round(Math.max(0.1, Math.min(MAX_BREAK_MINUTES, patch.minutes)) * 10) / 10;
  if (patch.reason === null) delete next.reason;
  else if (patch.reason !== undefined) next.reason = patch.reason;
  if (patch.note !== undefined) {
    const note = patch.note.trim().slice(0, MAX_BREAK_NOTE);
    if (note) next.note = note; else delete next.note;
  }
  if (patch.at !== undefined) next.at = clampAt(workout, patch.at);
  return { ...workout, breaks: list.map((b) => (b.id === breakId ? next : b)) };
}

/** Whether resuming needs a reason first: a break long enough to be recorded, without one. */
export function needsReason(session: ActiveSession, now: number): boolean {
  const open = session.openBreak;
  return !!open && !open.reason && (open.plannedId !== undefined || now - open.startedAt >= MIN_BREAK_MS);
}

/** Gives a recorded break its reason (asked after a resume from the notification). */
export function explainBreak(workout: Workout, breakId: string, reason: BreakReason | undefined, note?: string): Workout {
  return {
    ...workout,
    breaks: (workout.breaks ?? []).map((b) => {
      if (b.id !== breakId) return b;
      const next: SessionBreak = { ...b };
      if (reason) next.reason = reason;
      const n = note?.trim().slice(0, MAX_BREAK_NOTE);
      if (n) next.note = n;
      return next;
    }),
  };
}

/** The latest recorded break still without a reason - what to ask about after a resume that skipped the question. */
export function unexplainedBreak(workout: Workout): SessionBreak | undefined {
  const list = workout.breaks ?? [];
  const last = list[list.length - 1];
  return last && !last.reason ? last : undefined;
}

/** Total break minutes taken. */
export function breakMinutesTaken(workout: Pick<Workout, "breaks">): number {
  return Math.round((workout.breaks ?? []).reduce((t, b) => t + b.minutes, 0) * 10) / 10;
}

/**
 * A planned break made sound (the editor and the AI change set both go through here): a
 * known kind, minutes 1-240, a short note, a whole position within the items.
 */
export function cleanPlannedBreak(raw: Partial<PlannedBreak> & { id: string }, items: number): PlannedBreak | { error: string } {
  const minutes = Math.round(Number(raw.minutes));
  if (!Number.isFinite(minutes) || minutes < 1 || minutes > MAX_BREAK_MINUTES) return { error: `A break is 1-${MAX_BREAK_MINUTES} minutes.` };
  const kind: BreakReason = BREAK_REASONS.some((r) => r.id === raw.kind) ? (raw.kind as BreakReason) : "rest";
  const at = Math.max(0, Math.min(items, Math.round(Number.isFinite(Number(raw.at)) ? Number(raw.at) : items)));
  const note = typeof raw.note === "string" ? raw.note.trim().replace(/\s+/g, " ").slice(0, MAX_BREAK_NOTE) : "";
  return { id: raw.id, at, minutes, kind, ...(note ? { note } : {}) };
}

/**
 * When a break added after the fact (by hand, or told to the coach) roughly started: the session's start, its warm-up,
 * the training before it (the training time spread evenly over the items), and the breaks taken before it. An
 * estimate - only the order and the minutes are known - so the timeline reads sensibly. Null without a start.
 */
export function estimatedBreakStart(
  workout: Pick<Workout, "date" | "exercises" | "groups" | "warmup" | "actualDuration" | "breaks">,
  at: number,
): string | null {
  const start = workout.date ? new Date(workout.date).getTime() : NaN;
  if (!Number.isFinite(start)) return null;
  const items = itemCount(workout);
  const warm = workout.warmup?.minutes ?? 0;
  const training = Math.max(0, (workout.actualDuration ?? 0) - warm);
  const trainedBefore = warm + (items ? (training * Math.min(at, items)) / items : 0);
  const breaksBefore = (workout.breaks ?? []).filter((b) => clampAt(workout, b.at) <= at).reduce((t, b) => t + b.minutes, 0);
  return new Date(start + (trainedBefore + breaksBefore) * 60_000).toISOString();
}

/**
 * A break taken, added after the fact (the editor of a done session): checked like a planned one, any reason, its
 * start estimated (`estimatedBreakStart`) unless it already has one. Replaces the break with the same id, else is added.
 */
export function withTakenBreak(
  workout: Pick<Workout, "date" | "exercises" | "groups" | "warmup" | "actualDuration" | "breaks">,
  raw: { id: string; at: number; minutes: number; reason?: BreakReason; note?: string; plannedId?: string },
): SessionBreak[] | { error: string } {
  const clean = cleanPlannedBreak({ id: raw.id, at: raw.at, minutes: raw.minutes, kind: raw.reason ?? "rest", note: raw.note }, itemCount(workout));
  if ("error" in clean) return clean;
  const others = (workout.breaks ?? []).filter((b) => b.id !== raw.id);
  const old = (workout.breaks ?? []).find((b) => b.id === raw.id);
  const startedAt = old && old.at === clean.at ? old.startedAt : estimatedBreakStart({ ...workout, breaks: others }, clean.at) ?? new Date(0).toISOString();
  const taken: SessionBreak = {
    id: clean.id, startedAt, minutes: clean.minutes, at: clean.at, reason: clean.kind,
    ...(clean.note ? { note: clean.note } : {}),
    ...(raw.plannedId ?? old?.plannedId ? { plannedId: raw.plannedId ?? old?.plannedId } : {}),
  };
  return [...others, taken].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}

/** "Food · 30 min", "Rest · 10 min · after Board". */
export function plannedBreakLabel(b: Pick<PlannedBreak, "kind" | "minutes">): string {
  return `${plannedBreakName(b.kind)} · ${formatMinutes(b.minutes)}`;
}

/** A planned break's name by its kind: "Food break", "Rest", "Moving spots", "Other". */
export const plannedBreakName = (kind: BreakReason) => (kind === "food" ? "Food break" : kind === "rest" ? "Rest" : breakReasonLabel(kind));

/**
 * One break of a session in words, for a printout: "Food break · 30 min" with "35 min (planned 30) · lunch", "Not taken"
 * for a planned one a finished session skipped, or an unplanned one's reason and length.
 */
export function breakInWords(e: { planned?: PlannedBreak; taken?: SessionBreak }, done: boolean): { title: string; detail?: string } {
  const title = e.planned ? plannedBreakLabel(e.planned) : `Break · ${breakReasonLabel(e.taken?.reason).replace("Break", "no reason")}`;
  const t = e.taken;
  const mins = t ? Math.max(1, Math.round(t.minutes)) : 0;
  const detail = t
    ? `${formatMinutes(mins)}${e.planned && mins !== e.planned.minutes ? ` (planned ${formatMinutes(e.planned.minutes)})` : ""}${t.note ? ` · ${t.note}` : ""}`
    : done && e.planned
      ? `Not taken${e.planned.note ? ` · ${e.planned.note}` : ""}`
      : e.planned?.note;
  return detail ? { title, detail } : { title };
}

/**
 * The alert Android should show when a planned break is over while the app is in the background: when, and what it
 * says. Null with no planned break under way, or once its time is already up (the screen says so on return).
 */
export function breakEndAlert(session: ActiveSession, now: number): { atMs: number; title: string; body: string } | null {
  const open = session.openBreak;
  if (!open?.plannedId) return null;
  const planned = plannedBreaksOf(session.workout).find((b) => b.id === open.plannedId);
  if (!planned) return null;
  const atMs = open.startedAt + planned.minutes * 60_000;
  if (atMs <= now) return null;
  return { atMs, title: `${formatMinutes(planned.minutes)} break is over`, body: `Time to go on with ${session.workout.notes || "the session"}${planned.note ? ` - ${planned.note}` : ""}` };
}
