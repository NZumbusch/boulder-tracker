import type { HabitDef, HabitEntry, HabitKind } from "../types";

/**
 * Daily habits (data 3.40): what each kind means, when a day counts as done,
 * how they group on the Home card and how well they were kept over a span.
 * Pure and total - the editor, the Home card, the AI digest and the change
 * set all read habits through here.
 */

export const HABIT_KINDS: { kind: HabitKind; label: string; hint: string }[] = [
  { kind: "check", label: "Yes / no", hint: "Done or not - creatine, stretching" },
  { kind: "count", label: "Counter", hint: "Tap +1 towards a target - glasses of water, meals" },
  { kind: "amount", label: "Amount", hint: "Type a number towards a target - protein, kcal" },
  { kind: "scale", label: "1-5", hint: "How it was - energy, appetite, digestion" },
];

export const SCALE_MAX = 5;
export const MAX_HABIT_NAME = 40;
export const MAX_HABITS = 40;

/** Whether a kind takes a unit and a target. */
export const hasTarget = (kind: HabitKind) => kind === "count" || kind === "amount";

/** The habits that are tracked (not archived), in their order. */
export function activeHabits(defs: readonly HabitDef[]): HabitDef[] {
  return defs.filter((d) => !d.archived).slice().sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
}

export const OTHER_GROUP = "Other";

/** Active habits by group, groups in the order of their first habit; habits without a group go under "Other" (last). */
export function groupHabits(defs: readonly HabitDef[]): { group: string; habits: HabitDef[] }[] {
  const out: { group: string; habits: HabitDef[] }[] = [];
  for (const d of activeHabits(defs)) {
    const g = d.group?.trim() || OTHER_GROUP;
    let bucket = out.find((b) => b.group.toLowerCase() === g.toLowerCase());
    if (!bucket) out.push((bucket = { group: g, habits: [] }));
    bucket.habits.push(d);
  }
  const other = out.findIndex((b) => b.group === OTHER_GROUP);
  if (other >= 0 && other < out.length - 1) out.push(...out.splice(other, 1));
  return out;
}

/** The groups already used, for the editor's suggestions. */
export function habitGroups(defs: readonly HabitDef[]): string[] {
  return [...new Set(defs.filter((d) => !d.archived && d.group?.trim()).map((d) => d.group!.trim()))];
}

/** A day's value per habit id. */
export function valuesOnDay(entries: readonly HabitEntry[], date: string): Map<string, number> {
  return new Map(entries.filter((e) => e.date === date).map((e) => [e.habitId, e.value]));
}

/**
 * Whether a habit is kept with this value (undefined = nothing logged).
 * A scale has no "done" (it is a reading, not a goal): undefined.
 * A cap ("at most 1 drink") is kept while not exceeded - nothing logged is 0.
 * A count or amount without a target is done once anything is logged.
 */
export function isDone(def: HabitDef, value: number | undefined, target = def.target): boolean | undefined {
  if (def.kind === "scale") return undefined;
  if (def.kind === "check") return (value ?? 0) >= 1;
  if (def.direction === "atMost") return target === undefined ? true : (value ?? 0) <= target;
  if (target === undefined || target <= 0) return (value ?? 0) > 0;
  return (value ?? 0) >= target;
}

/** How far towards the target, 0..1 (for a ring or bar); a cap reads 1 until exceeded. */
export function progress(def: HabitDef, value: number | undefined, target = def.target): number {
  if (def.kind === "scale") return value ? value / SCALE_MAX : 0;
  if (def.kind === "check") return (value ?? 0) >= 1 ? 1 : 0;
  if (def.direction === "atMost") return isDone(def, value, target) ? 1 : 0;
  if (!target || target <= 0) return (value ?? 0) > 0 ? 1 : 0;
  return Math.max(0, Math.min(1, (value ?? 0) / target));
}

/** Done / counted on one day; scales are not counted. `targetOf` gives the day's target (a goal set may override it). */
export function dayScore(
  defs: readonly HabitDef[],
  values: Map<string, number>,
  targetOf: (def: HabitDef) => number | undefined = (d) => d.target,
): { done: number; total: number } {
  let done = 0;
  let total = 0;
  for (const d of activeHabits(defs)) {
    const r = isDone(d, values.get(d.id), targetOf(d));
    if (r === undefined) continue;
    total++;
    if (r) done++;
  }
  return { done, total };
}

/** A habit's value in words: "✓", "3/8 glasses", "140 g", "4/5". */
export function valueText(def: HabitDef, value: number | undefined, target = def.target): string {
  if (def.kind === "check") return (value ?? 0) >= 1 ? "Done" : "Not yet";
  if (def.kind === "scale") return value ? `${value}/${SCALE_MAX}` : "—";
  const v = value ?? 0;
  const unit = def.unit ? ` ${def.unit}` : "";
  if (def.direction === "atMost" && target !== undefined) return v > 0 ? `${fmt(v)}${unit} (max ${fmt(target)})` : `max ${fmt(target)}${unit}`;
  if (target !== undefined && target > 0) return `${fmt(v)}/${fmt(target)}${unit}`;
  return value === undefined ? "—" : `${fmt(v)}${unit}`;
}

const fmt = (n: number) => String(Math.round(n * 10) / 10);

/** The next value of a tap: a check toggles, a counter adds one, a scale steps 1..5 then clears. */
export function tapValue(def: HabitDef, value: number | undefined): number | undefined {
  if (def.kind === "check") return (value ?? 0) >= 1 ? undefined : 1;
  if (def.kind === "count") return (value ?? 0) + 1;
  if (def.kind === "scale") return value === undefined ? 1 : value >= SCALE_MAX ? undefined : value + 1;
  return value;
}

export interface Adherence {
  habitId: string;
  name: string;
  /** Days counted (from the range's start or the habit's first entry, whichever is later). */
  days: number;
  /** Days kept (not for scales). */
  kept: number;
  /** Scales: the average reading over the logged days. */
  average?: number;
  /** Count/amount: average logged value. */
  averageValue?: number;
}

/** How each active habit was kept from `from` to `to` (inclusive, YYYY-MM-DD). */
export function adherence(
  defs: readonly HabitDef[],
  entries: readonly HabitEntry[],
  from: string,
  to: string,
  targetOf: (def: HabitDef) => number | undefined = (d) => d.target,
): Adherence[] {
  const byHabit = new Map<string, HabitEntry[]>();
  for (const e of entries) {
    if (e.date > to) continue;
    let list = byHabit.get(e.habitId);
    if (!list) byHabit.set(e.habitId, (list = []));
    list.push(e);
  }
  return activeHabits(defs).map((d) => {
    const all = byHabit.get(d.id) ?? [];
    const first = all.reduce<string | undefined>((m, e) => (m === undefined || e.date < m ? e.date : m), undefined);
    const start = first && first > from ? first : from;
    const inRange = all.filter((e) => e.date >= start);
    const days = first === undefined ? 0 : daysBetween(start, to) + 1;
    const values = new Map(inRange.map((e) => [e.date, e.value]));
    let kept = 0;
    if (d.kind !== "scale") for (let i = 0; i < days; i++) if (isDone(d, values.get(addDays(start, i)), targetOf(d))) kept++;
    const logged = inRange.map((e) => e.value);
    const avg = logged.length ? Math.round((logged.reduce((a, b) => a + b, 0) / logged.length) * 10) / 10 : undefined;
    return {
      habitId: d.id,
      name: d.name,
      days,
      kept,
      ...(d.kind === "scale" ? { average: avg } : {}),
      ...(hasTarget(d.kind) ? { averageValue: avg } : {}),
    };
  });
}

function daysBetween(a: string, b: string): number {
  return Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
}
function addDays(iso: string, n: number): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
}

/**
 * A habit as typed in the editor or given by the AI, made sound: a name, a
 * known kind, a unit/target/direction only where the kind takes one. Returns
 * an error in words instead when it can't be one.
 */
export function cleanHabit(raw: Partial<HabitDef> & { id: string }, order: number): HabitDef | { error: string } {
  const name = (raw.name ?? "").trim().replace(/\s+/g, " ").slice(0, MAX_HABIT_NAME);
  if (!name) return { error: "A habit needs a name." };
  const kind: HabitKind = (["check", "count", "amount", "scale"] as const).includes(raw.kind as HabitKind) ? (raw.kind as HabitKind) : "check";
  const out: HabitDef = { id: raw.id, name, kind, order: Number.isFinite(raw.order) ? raw.order! : order };
  if (hasTarget(kind)) {
    const unit = raw.unit?.trim().slice(0, 16);
    if (unit) out.unit = unit;
    if (raw.target !== undefined && raw.target !== null) {
      if (!Number.isFinite(raw.target) || raw.target < 0) return { error: "The target must be a number, 0 or more." };
      out.target = Math.round(raw.target * 100) / 100;
    }
    if (raw.direction === "atMost") out.direction = "atMost";
  }
  const group = raw.group?.trim().slice(0, 24);
  if (group) out.group = group;
  if (raw.archived) out.archived = true;
  return out;
}

/** Names compared loosely ("Creatine " = "creatine"). */
export const sameHabitName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
