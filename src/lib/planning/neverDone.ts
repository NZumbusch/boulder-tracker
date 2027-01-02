import type { DayOfWeek, TrainingBlock, Workout, WorkoutTemplate } from "../types";
import { sessionOutcome, type MetricsContext } from "../metrics/facts";
import { dayNameOf, sessionDay } from "./sessionDay";
import { weekStartDay } from "../analytics/range";
import { isoDayIndex } from "./weekStatus";
import { isCovered } from "./coveredSessions";

/*
 * Sessions that are planned again and again and never done (D24). Four in a row not done and the plan is asking for
 * something that does not happen: Plan says so once, quietly, with a way to drop or move the session, and the AI is
 * told the pattern instead of a list of single misses.
 *
 * Sessions are the same one by name (a template gives every week's session its name; a phase change often brings a
 * new template of the same name), or by their template when they have none.
 */

/** This many in a row not done is a pattern. */
export const NEVER_DONE_RUN = 4;

export interface NeverDonePattern {
  key: string;
  name: string;
  /** How many in a row, up to now, were not done (missed or skipped, D4). */
  run: number;
  /** The days it was planned for in that run, Monday first; empty when it never had one. */
  days: DayOfWeek[];
}

type Ctx = Pick<MetricsContext, "today" | "doneByImport">;

const normal = (name: string | undefined) => (name ?? "").trim().replace(/\s+/g, " ").toLowerCase();

/** What makes two planned sessions the same one; null for an unnamed session from no template. */
export function sessionKey(w: Pick<Workout, "id" | "notes">): string | null {
  const name = normal(w.notes);
  if (name) return `name:${name}`;
  const template = /^prov:[^:]+:(.+)$/.exec(w.id)?.[1];
  return template ? `template:${template}` : null;
}

const templateKey = (t: Pick<WorkoutTemplate, "id" | "name">) => (normal(t.name) ? `name:${normal(t.name)}` : `template:${t.id}`);

/** When a session was due, for putting them in order: its day, or the end of its week when it has none. */
function dueDay(w: Workout): number {
  return sessionDay(w) ?? (weekStartDay(w.weekId) ?? 0) + 6;
}

/**
 * The sessions not done the last `minRun` times or more they were planned, longest run first. Any time one was done
 * (logged, by an imported activity, or within another session) ends the run; what is still ahead does not count.
 */
export function neverDonePatterns(workouts: readonly Workout[], ctx: Ctx, minRun = NEVER_DONE_RUN): NeverDonePattern[] {
  const groups = new Map<string, Workout[]>();
  for (const w of workouts) {
    const key = sessionKey(w);
    if (key) groups.set(key, [...(groups.get(key) ?? []), w]);
  }
  const out: NeverDonePattern[] = [];
  for (const [key, list] of groups) {
    const due = list.filter((w) => sessionOutcome(w, ctx) !== "upcoming").sort((a, b) => dueDay(b) - dueDay(a));
    const broken = due.findIndex((w) => sessionOutcome(w, ctx) === "done" || isCovered(w));
    const missed = broken === -1 ? due : due.slice(0, broken);
    if (missed.length < minRun) continue;
    const days = [...new Set(missed.flatMap((w) => w.dayOfWeek ?? []))].sort((a, b) => isoDayIndex(a) - isoDayIndex(b));
    out.push({ key, name: missed[0].notes?.trim() || "Session", run: missed.length, days });
  }
  return out.sort((a, b) => b.run - a.run || a.name.localeCompare(b.name));
}

/** The one pattern worth a line: still coming up in `ahead`, and not one you said to keep fewer than `NEVER_DONE_RUN` misses ago. */
export function patternToShow(patterns: readonly NeverDonePattern[], ahead: readonly Workout[], kept: Readonly<Record<string, number>>, ctx: Ctx): NeverDonePattern | undefined {
  const coming = new Set(ahead.filter((w) => sessionOutcome(w, ctx) === "upcoming").map(sessionKey));
  return patterns.find((p) => {
    const at = kept[p.key];
    // A run shorter than when you kept it has started again since.
    const quiet = at !== undefined && p.run >= at && p.run < at + NEVER_DONE_RUN;
    return coming.has(p.key) && !quiet;
  });
}

/** "not done the last 6 times it was planned (Mon, Thu)" - for the AI. */
export function describePattern(p: NeverDonePattern): string {
  return `${p.name}: not done the last ${p.run} times it was planned${p.days.length ? ` (${p.days.map((d) => d.slice(0, 3)).join(", ")})` : ""}`;
}

// --- What Plan offers ---

export type NeverDoneAction = { kind: "drop" } | { kind: "move"; from: DayOfWeek | undefined; to: DayOfWeek };

export interface NeverDoneWhere {
  /** The phases whose usual week has it, from today on. */
  phaseIds: string[];
  /** The days it is planned for from now on (undefined = no day), Monday first. */
  days: (DayOfWeek | undefined)[];
  /** Saved sessions ahead (not the ones that come from a phase). */
  saved: Workout[];
}

export interface NeverDoneInput {
  templates: Record<string, WorkoutTemplate[]>;
  blocks: readonly TrainingBlock[];
  /** The stored sessions. */
  workouts: readonly Workout[];
  todayIso: string;
  ctx: Ctx;
}

/** Where a session still is in the plan: the phases running now or later that have it, and the saved sessions ahead. */
export function whereAhead(key: string, i: NeverDoneInput): NeverDoneWhere {
  const running = new Set(i.blocks.filter((b) => b.endDate >= i.todayIso).map((b) => b.phaseId));
  const phaseIds = [...running].filter((id) => (i.templates[id] ?? []).some((t) => templateKey(t) === key));
  const saved = i.workouts.filter((w) => w.status === "planned" && sessionKey(w) === key && sessionOutcome(w, i.ctx) === "upcoming");
  const all = [...phaseIds.flatMap((id) => i.templates[id].filter((t) => templateKey(t) === key).map((t) => t.dayOfWeek)), ...saved.map((w) => w.dayOfWeek)];
  const order = (d: DayOfWeek | undefined) => (d ? isoDayIndex(d) : 7);
  return { phaseIds, saved, days: [...new Set(all)].sort((a, b) => order(a) - order(b)) };
}

export interface NeverDoneChange {
  /** The phases whose sessions change, whole. */
  templates: Record<string, WorkoutTemplate[]>;
  save: Workout[];
  remove: string[];
}

/**
 * The change behind Drop and Move: in the phases running now or later, and in the saved sessions ahead. A move to a
 * day that is already over this week leaves this week's session where it is (`thisWeek`: the week's sessions that
 * still follow their phase) - moved there it would be missed at once.
 */
export function changeNeverDone(key: string, action: NeverDoneAction, i: NeverDoneInput, thisWeek: readonly Workout[]): NeverDoneChange {
  const where = whereAhead(key, i);
  const mine = (t: WorkoutTemplate) => templateKey(t) === key;
  const templates: NeverDoneChange["templates"] = {};
  if (action.kind === "drop") {
    for (const id of where.phaseIds) templates[id] = i.templates[id].filter((t) => !mine(t));
    return { templates, save: [], remove: where.saved.map((w) => w.id) };
  }
  for (const id of where.phaseIds) {
    if (i.templates[id].some((t) => mine(t) && t.dayOfWeek === action.from)) {
      templates[id] = i.templates[id].map((t) => (mine(t) && t.dayOfWeek === action.from ? { ...t, dayOfWeek: action.to } : t));
    }
  }
  const monday = i.ctx.today - isoDayIndex(dayNameOf(i.ctx.today));
  const over = (w: Workout) => weekStartDay(w.weekId) === monday && monday + isoDayIndex(action.to) < i.ctx.today;
  const save = where.saved.filter((w) => w.dayOfWeek === action.from && !over(w)).map((w) => ({ ...w, dayOfWeek: action.to }));
  const stays = thisWeek.filter((w) => w.provisional && sessionKey(w) === key && w.dayOfWeek === action.from && sessionOutcome(w, i.ctx) === "upcoming" && over(w));
  return { templates, save: [...save, ...stays], remove: [] };
}
