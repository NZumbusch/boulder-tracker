import type { GoalSet, HabitDef, HabitKind, MealDayType, MealPlan, PhaseDef, WeightGoal } from "../types";
import { isPlainObject, pushRepair, type ValidationIssue } from "./schema";
import { activeHabits, cleanHabit, hasTarget, sameHabitName, MAX_HABITS, HABIT_KINDS } from "../habits/habits";
import { cleanWeightGoal, GLOBAL_GOALS_ID, phaseGoalsId, mealPlanId, MEAL_DAY_TYPES } from "../habits/standingGoals";

/**
 * The nutrition part of an AI change set (data 3.40): daily habits, standing
 * goals (bodyweight and habit targets, for all the time or a phase type) and
 * meal plans. Both the plan coach and the Nutrition coach answer with these
 * sections; they are validated here and planned into tickable items and the
 * whole new habit list / goal sets / meal plans, like the other sections.
 *
 *   "habits":    [{ "action": "add", "name": "Protein", "kind": "amount", "unit": "g", "target": 140, "group": "Food" }, ...]
 *   "bodyGoals": [{ "phase": "Hypertrophy", "weight": { "kind": "rate", "kgPerWeek": 0.3 }, "habitTargets": { "Protein": 160 } }, ...]
 *   "mealPlans": [{ "dayType": "training", "meals": [{ "name": "Breakfast", "text": "..." }], "note": "..." }, ...]
 */

type Issues = ValidationIssue[];

export type CSHabitChange =
  | { action: "add"; name: string; kind: HabitKind; unit?: string; target?: number; limit?: boolean; group?: string }
  | { action: "edit"; name: string; rename?: string; kind?: HabitKind; unit?: string; target?: number | null; limit?: boolean; group?: string }
  | { action: "archive"; name: string };

export interface CSBodyGoal {
  /** A phase type by name; absent = "Always". */
  phase?: string;
  /** Remove this scope's goals altogether. */
  clear?: boolean;
  /** null clears the weight goal. */
  weight?: WeightGoal | null;
  /** By habit name; null clears that target. */
  habitTargets?: Record<string, number | null>;
  /** "" clears it. */
  note?: string;
}

export interface CSMealPlan {
  dayType: MealDayType;
  phase?: string;
  remove?: boolean;
  meals?: { name: string; text: string }[];
  note?: string;
}

const KINDS = HABIT_KINDS.map((k) => k.kind);
const DAY_TYPES = MEAL_DAY_TYPES.map((t) => t.id);

function str(raw: unknown, path: string, issues: Issues, max: number): string | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (typeof raw !== "string") { pushRepair(issues, path, `Not text (${JSON.stringify(raw)}) - dropped.`); return undefined; }
  return raw.trim().replace(/\s+/g, " ").slice(0, max);
}
function num(raw: unknown, path: string, issues: Issues): number | undefined {
  if (raw === undefined || raw === null) return undefined;
  const n = typeof raw === "number" ? raw : typeof raw === "string" ? parseFloat(raw) : NaN;
  if (!Number.isFinite(n) || n < 0) { pushRepair(issues, path, `${JSON.stringify(raw)} is not a number of 0 or more - dropped.`); return undefined; }
  return Math.round(n * 100) / 100;
}

export function validateHabitChange(raw: unknown, path: string, issues: Issues): CSHabitChange | null {
  if (!isPlainObject(raw)) { issues.push({ path, message: `Expected a habit change, got ${JSON.stringify(raw)}.` }); return null; }
  const name = str(raw.name, `${path}.name`, issues, 40);
  if (!name) { issues.push({ path: `${path}.name`, message: "Required non-empty string." }); return null; }
  if (raw.action === "archive" || raw.action === "remove") return { action: "archive", name };
  if (raw.action !== "add" && raw.action !== "edit") {
    issues.push({ path: `${path}.action`, message: `Expected "add", "edit" or "archive", got ${JSON.stringify(raw.action)}.` });
    return null;
  }
  let kind: HabitKind | undefined;
  if (raw.kind !== undefined) {
    if (KINDS.includes(raw.kind as HabitKind)) kind = raw.kind as HabitKind;
    else pushRepair(issues, `${path}.kind`, `${JSON.stringify(raw.kind)} is not a kind of habit (${KINDS.join(", ")}) - ${raw.action === "add" ? 'taken as "check"' : "left as it is"}.`);
  }
  const unit = str(raw.unit, `${path}.unit`, issues, 16);
  const group = str(raw.group, `${path}.group`, issues, 24);
  const limit = raw.limit === true ? true : raw.limit === false ? false : undefined;
  if (raw.action === "add") {
    const target = num(raw.target, `${path}.target`, issues);
    return { action: "add", name, kind: kind ?? "check", ...(unit ? { unit } : {}), ...(target !== undefined ? { target } : {}), ...(limit ? { limit } : {}), ...(group ? { group } : {}) };
  }
  const target = raw.target === null ? null : num(raw.target, `${path}.target`, issues);
  const rename = str(raw.rename, `${path}.rename`, issues, 40);
  const out: CSHabitChange = {
    action: "edit", name,
    ...(rename ? { rename } : {}), ...(kind ? { kind } : {}), ...(unit !== undefined ? { unit } : {}),
    ...(target !== undefined ? { target } : {}), ...(limit !== undefined ? { limit } : {}), ...(group !== undefined ? { group } : {}),
  };
  if (Object.keys(out).length <= 2) { issues.push({ path, message: 'A habit "edit" needs something to change: "rename", "kind", "unit", "target", "limit" or "group".' }); return null; }
  return out;
}

export function validateBodyGoal(raw: unknown, path: string, issues: Issues): CSBodyGoal | null {
  if (!isPlainObject(raw)) { issues.push({ path, message: `Expected a goals entry, got ${JSON.stringify(raw)}.` }); return null; }
  const phase = str(raw.phase, `${path}.phase`, issues, 60) || undefined;
  if (raw.clear === true) return { ...(phase ? { phase } : {}), clear: true };
  const out: CSBodyGoal = phase ? { phase } : {};
  if (raw.weight === null) out.weight = null;
  else if (raw.weight !== undefined) {
    const w = cleanWeightGoal(raw.weight);
    if ("error" in w) issues.push({ path: `${path}.weight`, message: w.error });
    else out.weight = w;
  }
  if (raw.habitTargets !== undefined) {
    if (!isPlainObject(raw.habitTargets)) pushRepair(issues, `${path}.habitTargets`, 'Expected { "Habit name": number } - dropped.');
    else {
      const t: Record<string, number | null> = {};
      for (const [k, v] of Object.entries(raw.habitTargets)) {
        if (v === null) { t[k.trim()] = null; continue; }
        const n = num(v, `${path}.habitTargets.${k}`, issues);
        if (n !== undefined) t[k.trim()] = n;
      }
      if (Object.keys(t).length) out.habitTargets = t;
    }
  }
  if (raw.note !== undefined) out.note = str(raw.note, `${path}.note`, issues, 300) ?? "";
  if (out.weight === undefined && !out.habitTargets && out.note === undefined) {
    issues.push({ path, message: 'A goals entry needs "weight", "habitTargets", "note" or "clear": true.' });
    return null;
  }
  return out;
}

export function validateMealPlan(raw: unknown, path: string, issues: Issues): CSMealPlan | null {
  if (!isPlainObject(raw)) { issues.push({ path, message: `Expected a meal plan, got ${JSON.stringify(raw)}.` }); return null; }
  if (!DAY_TYPES.includes(raw.dayType as MealDayType)) {
    issues.push({ path: `${path}.dayType`, message: `Expected one of ${DAY_TYPES.map((d) => `"${d}"`).join(", ")}, got ${JSON.stringify(raw.dayType)}.` });
    return null;
  }
  const dayType = raw.dayType as MealDayType;
  const phase = str(raw.phase, `${path}.phase`, issues, 60) || undefined;
  if (raw.remove === true) return { dayType, ...(phase ? { phase } : {}), remove: true };
  if (!Array.isArray(raw.meals)) { issues.push({ path: `${path}.meals`, message: 'Expected "meals": [{ "name": "Breakfast", "text": "..." }, ...].' }); return null; }
  const meals = raw.meals.flatMap((m, i) => {
    if (!isPlainObject(m)) { pushRepair(issues, `${path}.meals[${i}]`, "Not a meal - dropped."); return []; }
    const name = str(m.name, `${path}.meals[${i}].name`, issues, 30);
    const text = str(m.text, `${path}.meals[${i}].text`, issues, 300);
    if (!name || !text) { pushRepair(issues, `${path}.meals[${i}]`, 'A meal needs "name" and "text" - dropped.'); return []; }
    return [{ name, text }];
  }).slice(0, 8);
  const note = str(raw.note, `${path}.note`, issues, 300);
  if (!meals.length && !note) { issues.push({ path, message: "A meal plan needs at least one meal." }); return null; }
  return { dayType, ...(phase ? { phase } : {}), meals, ...(note ? { note } : {}) };
}

// --- Planning ------------------------------------------------------------------

export interface NutritionItem {
  id: string;
  section: "habit" | "bodyGoal" | "mealPlan";
  title: string;
  details: string[];
  warnings: string[];
  errors: string[];
  dependsOn: string[];
}

export interface NutritionState {
  habitDefs: HabitDef[];
  goalSets: GoalSet[];
  mealPlans: MealPlan[];
}

export interface NutritionContext {
  isOn: (id: string) => boolean;
  newId: () => string;
  /** A phase type by name as the plan has it at this point (a phase added earlier in the same change set included), and the item that adds it. */
  phase: (name: string) => { phase?: PhaseDef; origin?: string; unticked?: boolean };
}

export interface NutritionPlan {
  items: NutritionItem[];
  habitDefs?: HabitDef[];
  goalSets?: GoalSet[];
  mealPlans?: MealPlan[];
}

const habitLine = (h: HabitDef) => {
  const kind = HABIT_KINDS.find((k) => k.kind === h.kind)!.label;
  const t = hasTarget(h.kind) && h.target !== undefined ? ` · ${h.direction === "atMost" ? "at most" : "target"} ${h.target}${h.unit ? ` ${h.unit}` : ""}` : "";
  return `${kind}${t}${h.group ? ` · ${h.group}` : ""}`;
};
const weightLine = (w: WeightGoal) => (w.kind === "rate" ? `${w.kgPerWeek > 0 ? "+" : ""}${w.kgPerWeek} kg/week` : `${w.kg} kg${w.by ? ` by ${w.by}` : ""}`);

/** Plans the nutrition sections in order: habits, then goals (which name habits), then meal plans. */
export function planNutrition(sets: { habits?: CSHabitChange[]; bodyGoals?: CSBodyGoal[]; mealPlans?: CSMealPlan[] }, state: NutritionState, ctx: NutritionContext): NutritionPlan {
  const items: NutritionItem[] = [];
  const item = (id: string, section: NutritionItem["section"], title: string): NutritionItem => {
    const it: NutritionItem = { id, section, title, details: [], warnings: [], errors: [], dependsOn: [] };
    items.push(it);
    return it;
  };

  // --- Habits ---
  let habits = state.habitDefs.map((h) => ({ ...h }));
  let habitsChanged = false;
  /** Habit name (lower case) -> the item that added it, for goals that target a new habit. */
  const habitOrigin = new Map<string, string>();
  const untickedHabits = new Set<string>();
  (sets.habits ?? []).forEach((c, i) => {
    const id = `habit-${i}`;
    const it = item(id, "habit", `${c.action === "add" ? "+" : c.action === "archive" ? "−" : "~"} ${c.name}`);
    const existing = habits.find((h) => sameHabitName(h.name, c.name) && !h.archived) ?? habits.find((h) => sameHabitName(h.name, c.name));
    let next: HabitDef | null = null;
    if (c.action === "add") {
      if (existing && !existing.archived) { it.errors.push(`"${existing.name}" is already a habit - use an "edit" to change it.`); return; }
      if (activeHabits(habits).length >= MAX_HABITS) { it.errors.push(`Up to ${MAX_HABITS} habits - archive one first.`); return; }
      const made = cleanHabit({ id: existing?.id ?? ctx.newId(), name: c.name, kind: c.kind, unit: c.unit, target: c.target, direction: c.limit ? "atMost" : undefined, group: c.group }, activeHabits(habits).length);
      if ("error" in made) { it.errors.push(made.error); return; }
      if (existing) it.details.push("restores the archived habit, with its history");
      it.details.push(habitLine(made));
      next = made;
    } else if (!existing) {
      it.errors.push(`No habit called "${c.name}".`);
      return;
    } else if (c.action === "archive") {
      if (existing.archived) { it.warnings.push("Already archived."); return; }
      it.details.push("hidden from the card; its history stays");
      next = { ...existing, archived: true };
    } else {
      const rename = c.rename && !sameHabitName(c.rename, existing.name) ? c.rename : undefined;
      if (rename && habits.some((h) => h !== existing && !h.archived && sameHabitName(h.name, rename))) { it.errors.push(`"${rename}" is already a habit.`); return; }
      const made = cleanHabit({
        ...existing,
        name: rename ?? existing.name,
        kind: c.kind ?? existing.kind,
        unit: c.unit ?? existing.unit,
        target: c.target === null ? undefined : (c.target ?? existing.target),
        direction: c.limit === undefined ? existing.direction : c.limit ? "atMost" : undefined,
        group: c.group ?? existing.group,
      }, existing.order);
      if ("error" in made) { it.errors.push(made.error); return; }
      if (rename) it.details.push(`name ${existing.name} → ${rename}`);
      if (made.kind !== existing.kind) it.details.push(`type ${HABIT_KINDS.find((k) => k.kind === existing.kind)!.label} → ${HABIT_KINDS.find((k) => k.kind === made.kind)!.label}`);
      if (made.target !== existing.target) it.details.push(`target ${existing.target ?? "—"} → ${made.target ?? "—"}${made.unit ? ` ${made.unit}` : ""}`);
      if (made.unit !== existing.unit && made.target === existing.target) it.details.push(`unit ${existing.unit ?? "—"} → ${made.unit ?? "—"}`);
      if (made.direction !== existing.direction) it.details.push(made.direction === "atMost" ? "the target becomes a limit (at most)" : "the target becomes a minimum");
      if ((made.group ?? "") !== (existing.group ?? "")) it.details.push(`group ${existing.group ?? "—"} → ${made.group ?? "—"}`);
      if (it.details.length === 0) it.warnings.push("Nothing changes.");
      next = made;
    }
    const key = next.name.toLowerCase();
    if (ctx.isOn(id) && it.errors.length === 0) {
      habits = existing ? habits.map((h) => (h === existing ? next! : h)) : [...habits, next];
      habitsChanged = true;
      if (c.action === "add" && !existing) habitOrigin.set(key, id);
    } else if (c.action === "add") untickedHabits.add(key);
  });

  // --- Standing goals ---
  let goalSets = state.goalSets.map((g) => ({ ...g, ...(g.habitTargets ? { habitTargets: { ...g.habitTargets } } : {}) }));
  let goalsChanged = false;
  const scopeOf = (phaseName: string | undefined, it: NutritionItem): { id: string; phaseId?: string; label: string } | null => {
    if (!phaseName) return { id: GLOBAL_GOALS_ID, label: "Always" };
    const r = ctx.phase(phaseName);
    if (!r.phase) {
      it.errors.push(r.unticked ? `For the new phase "${phaseName}", which is unticked.` : `No phase called "${phaseName}".`);
      return null;
    }
    if (r.origin) it.dependsOn.push(r.origin);
    return { id: phaseGoalsId(r.phase.id), phaseId: r.phase.id, label: r.phase.name };
  };
  (sets.bodyGoals ?? []).forEach((c, i) => {
    const id = `bodygoal-${i}`;
    const it = item(id, "bodyGoal", `Goals · ${c.phase ?? "Always"}`);
    const scope = scopeOf(c.phase, it);
    if (!scope) return;
    it.title = `Goals · ${scope.label}`;
    const existing = goalSets.find((g) => g.id === scope.id);
    let next: GoalSet | null = existing ? { ...existing, ...(existing.habitTargets ? { habitTargets: { ...existing.habitTargets } } : {}) } : { id: scope.id, ...(scope.phaseId ? { phaseId: scope.phaseId } : {}) };
    if (c.clear) {
      if (!existing) { it.warnings.push("There are no goals to clear."); return; }
      it.details.push("all goals removed");
      next = null;
    } else {
      if (c.weight === null) { if (next.weight) it.details.push(`weight ${weightLine(next.weight)} → —`); delete next.weight; }
      else if (c.weight) { it.details.push(`weight ${next.weight ? `${weightLine(next.weight)} → ` : ""}${weightLine(c.weight)}`); next.weight = c.weight; }
      for (const [name, value] of Object.entries(c.habitTargets ?? {})) {
        const h = habits.find((x) => !x.archived && sameHabitName(x.name, name));
        if (!h) {
          it.errors.push(untickedHabits.has(name.toLowerCase()) ? `Targets the new habit "${name}", which is unticked.` : `No habit called "${name}".`);
          continue;
        }
        const origin = habitOrigin.get(h.name.toLowerCase());
        if (origin && !it.dependsOn.includes(origin)) it.dependsOn.push(origin);
        if (h.kind === "scale") { it.warnings.push(`${h.name} is a 1-5 reading - it has no target; skipped.`); continue; }
        const targets = { ...(next.habitTargets ?? {}) };
        const before = targets[h.id];
        if (value === null) delete targets[h.id]; else targets[h.id] = value;
        it.details.push(`${h.name} ${before ?? "—"} → ${value ?? "—"}${h.unit ? ` ${h.unit}` : ""}`);
        if (Object.keys(targets).length) next.habitTargets = targets; else delete next.habitTargets;
      }
      if (c.note !== undefined) {
        if (c.note) { it.details.push(`note "${c.note}"`); next.note = c.note; }
        else if (next.note) { it.details.push("note cleared"); delete next.note; }
      }
      if (it.details.length === 0 && it.errors.length === 0) it.warnings.push("Nothing changes.");
      if (!next.weight && !next.habitTargets && !next.note) next = null;
    }
    if (ctx.isOn(id) && it.errors.length === 0) {
      goalSets = next ? [...goalSets.filter((g) => g.id !== scope.id), next] : goalSets.filter((g) => g.id !== scope.id);
      goalsChanged = true;
    }
  });

  // --- Meal plans ---
  let mealPlans = state.mealPlans.map((m) => ({ ...m }));
  let mealsChanged = false;
  (sets.mealPlans ?? []).forEach((c, i) => {
    const id = `mealplan-${i}`;
    const dayLabel = MEAL_DAY_TYPES.find((t) => t.id === c.dayType)!.label;
    const it = item(id, "mealPlan", `Meal plan · ${dayLabel}${c.phase ? ` · ${c.phase}` : ""}`);
    let phaseId: string | undefined;
    if (c.phase) {
      const scope = scopeOf(c.phase, it);
      if (!scope) return;
      phaseId = scope.phaseId;
      it.title = `Meal plan · ${dayLabel} · ${scope.label}`;
    }
    const planId = mealPlanId(c.dayType, phaseId);
    const existing = mealPlans.find((m) => m.id === planId);
    let next: MealPlan | null = null;
    if (c.remove) {
      if (!existing) { it.warnings.push("There is no such meal plan."); return; }
      it.details.push("removed");
    } else {
      next = { id: planId, dayType: c.dayType, ...(phaseId ? { phaseId } : {}), meals: c.meals ?? [], ...(c.note ? { note: c.note } : {}) };
      for (const m of next.meals) it.details.push(`${m.name}: ${m.text}`);
      if (c.note) it.details.push(`note: ${c.note}`);
      if (existing) it.warnings.push("Replaces the plan you have for this kind of day.");
    }
    if (ctx.isOn(id) && it.errors.length === 0) {
      mealPlans = next ? [...mealPlans.filter((m) => m.id !== planId), next] : mealPlans.filter((m) => m.id !== planId);
      mealsChanged = true;
    }
  });

  return {
    items,
    ...(habitsChanged ? { habitDefs: [...activeHabits(habits).map((h, i) => ({ ...h, order: i })), ...habits.filter((h) => h.archived)] } : {}),
    ...(goalsChanged ? { goalSets } : {}),
    ...(mealsChanged ? { mealPlans } : {}),
  };
}

/** Item ids for "all ticked". */
export function nutritionItemIds(sets: { habits?: unknown[]; bodyGoals?: unknown[]; mealPlans?: unknown[] }): string[] {
  return [
    ...(sets.habits ?? []).map((_, i) => `habit-${i}`),
    ...(sets.bodyGoals ?? []).map((_, i) => `bodygoal-${i}`),
    ...(sets.mealPlans ?? []).map((_, i) => `mealplan-${i}`),
  ];
}

/** What the AI is told about these sections - kept next to the validators (nutritionChanges.test checks the field names). */
export const AI_NUTRITION_INSTRUCTIONS = `"habits" - my daily habits (MY HABITS above): what I tick off or count each day.
  { "action": "add", "name": "Protein", "kind": "amount", "unit": "g", "target": 140, "group": "Food" }
  { "action": "add", "name": "Creatine", "kind": "check", "group": "Supplements" }
  { "action": "add", "name": "Alcohol", "kind": "count", "unit": "drinks", "target": 1, "limit": true }
  { "action": "edit", "name": "Water", "rename": "Water (glasses)", "target": 10, "group": "Food" }   (only what changes; "target": null removes it)
  { "action": "archive", "name": "Vitamin C" }   (hidden from the card; its history stays)
  - "kind": "check" (done or not), "count" (+1 taps towards a target), "amount" (a typed number towards a target), "scale" (1-5: energy, appetite). Only count and amount take "unit", "target" and "limit" (true = the target is a maximum).
  - Keep the list short (about 4-10); a habit is worth tracking only if it changes something. Reuse my groups. Never add one I already have under another name.

"bodyGoals" - standing goals: where my bodyweight should go, and daily habit targets. Without "phase" they hold all the time; with "phase" (a phase name from PHASES) they replace those while a phase of that type runs, field by field.
  { "weight": { "kind": "rate", "kgPerWeek": 0.25 }, "habitTargets": { "Protein": 140 }, "note": "Small surplus" }
  { "phase": "Hypertrophy", "weight": { "kind": "rate", "kgPerWeek": 0.4 }, "habitTargets": { "Protein": 170, "Water": 10 } }
  { "phase": "Performance", "weight": { "kind": "target", "kg": 70, "by": "2027-05-01" } }
  { "phase": "Deload", "clear": true }   (remove that phase's own goals; "Always" applies again)
  - "weight": a rate (kg per week, minus to lose; -1.5 to +1.5) or a target weight with an optional "by" day; null removes it. Be conservative: about +0.1 to +0.4 kg/week to build muscle, at most about -0.5 kg/week to lose, and never cut weight in a phase that needs strength or a competition close by without saying why.
  - "habitTargets": by habit name (add the habit in "habits" first); null removes that target. Check habits ("kind": "check") are done or not and need no target; 1-5 readings never have one.
  - "note": one short line, shown on Home; "" removes it.

"mealPlans" - simple meal plans in words for a kind of day: "training", "rest" or "trip" (a trip day without its own plan uses the training day's). With "phase" a plan holds only while that phase type runs.
  { "dayType": "training", "meals": [ { "name": "Breakfast", "text": "Oats, milk, whey, banana" }, { "name": "After the session", "text": "Shake and fruit within an hour" } ], "note": "Carbs around the session" }
  { "dayType": "rest", "phase": "Hypertrophy", "meals": [ ... ] }
  { "dayType": "trip", "remove": true }
  - Replaces the whole plan for that kind of day. Up to 8 meals, each a short line of real food I can make - no calorie counting unless I ask. Fit what I wrote I eat (FOOD NOTES) and the goals; nothing I said I avoid.`;
