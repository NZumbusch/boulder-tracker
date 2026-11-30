import type { GoalSet, HabitDef, MealDayType, MealPlan, TrainingBlock, WeightGoal } from "../types";
import { phaseOnDay } from "../planning/trainingBlocks";

/**
 * Standing goals (bodyweight and habit targets) and meal plans: a global set
 * plus one per phase type that takes over while a phase of that type runs.
 * Pure; `goalsOnDay` is the one place that decides which goal applies.
 */

export const GLOBAL_GOALS_ID = "global";
export const phaseGoalsId = (phaseId: string) => `phase:${phaseId}`;

export interface EffectiveGoals {
  weight?: WeightGoal;
  /** Where the weight goal comes from: the phase's own or the global one. */
  weightFrom?: "phase" | "global";
  habitTargets: Record<string, number>;
  note?: string;
  /** The phase type whose set applied, if any. */
  phaseId?: string;
}

/** The goals that hold during a phase of `phaseId` (or outside phases): the phase's set over the global one. */
export function resolveGoals(sets: readonly GoalSet[], phaseId: string | undefined): EffectiveGoals {
  const global = sets.find((s) => s.id === GLOBAL_GOALS_ID);
  const phase = phaseId ? sets.find((s) => s.id === phaseGoalsId(phaseId)) : undefined;
  const out: EffectiveGoals = { habitTargets: { ...(global?.habitTargets ?? {}), ...(phase?.habitTargets ?? {}) } };
  if (phase?.weight) { out.weight = phase.weight; out.weightFrom = "phase"; }
  else if (global?.weight) { out.weight = global.weight; out.weightFrom = "global"; }
  const note = phase?.note?.trim() || global?.note?.trim();
  if (note) out.note = note;
  if (phase) out.phaseId = phaseId;
  return out;
}

/** The phase type running on a day (the winning block's), if any. */
export function phaseTypeOnDay(blocks: readonly TrainingBlock[], isoDate: string): string | undefined {
  return phaseOnDay(blocks as TrainingBlock[], isoDate)?.phaseId;
}

export function goalsOnDay(sets: readonly GoalSet[], blocks: readonly TrainingBlock[], isoDate: string): EffectiveGoals {
  return resolveGoals(sets, phaseTypeOnDay(blocks, isoDate));
}

/** A habit's target under these goals: the goal's override, else the habit's own. */
export function targetUnder(goals: EffectiveGoals, def: HabitDef): number | undefined {
  return goals.habitTargets[def.id] ?? def.target;
}

// --- Bodyweight goal --------------------------------------------------------

export type WeightStatus = "onTrack" | "slow" | "fast" | "wrongWay" | "reached" | "unknown";

export interface WeightGoalReading {
  status: WeightStatus;
  /** The rate the goal asks for now, kg/week (a target by a day: what it takes from here). */
  wantedKgPerWeek?: number;
  /** A target without a day: weeks to reach it at the current rate. */
  weeksToGo?: number;
}

/** Within this of the target weight counts as reached, kg. */
export const REACHED_KG = 0.3;

function compareRate(actual: number, wanted: number): WeightStatus {
  const tol = Math.max(0.1, Math.abs(wanted) * 0.4);
  if (Math.abs(actual - wanted) <= tol) return "onTrack";
  if (wanted === 0) return "wrongWay";
  if (Math.sign(actual) !== Math.sign(wanted) && Math.abs(actual) > 0.05) return "wrongWay";
  return Math.abs(actual) < Math.abs(wanted) ? "slow" : "fast";
}

/**
 * How the trend stands against a weight goal. `rate` is the trend's kg/week
 * (undefined while there are too few weigh-ins), `current` the latest trend
 * weight, `today` and the goal's `by` are YYYY-MM-DD.
 */
export function weightGoalReading(goal: WeightGoal, rate: number | undefined, current: number | undefined, today: string): WeightGoalReading {
  if (goal.kind === "rate") {
    return rate === undefined ? { status: "unknown", wantedKgPerWeek: goal.kgPerWeek } : { status: compareRate(rate, goal.kgPerWeek), wantedKgPerWeek: goal.kgPerWeek };
  }
  if (current === undefined) return { status: "unknown" };
  const left = goal.kg - current;
  if (Math.abs(left) <= REACHED_KG) return { status: "reached" };
  if (goal.by && goal.by > today) {
    const weeks = (Date.parse(`${goal.by}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / (7 * 86_400_000);
    const wanted = Math.round((left / weeks) * 100) / 100;
    return rate === undefined ? { status: "unknown", wantedKgPerWeek: wanted } : { status: compareRate(rate, wanted), wantedKgPerWeek: wanted };
  }
  if (rate === undefined) return { status: "unknown" };
  if (Math.abs(rate) < 0.05) return { status: "slow" };
  if (Math.sign(rate) !== Math.sign(left)) return { status: "wrongWay" };
  return { status: "onTrack", weeksToGo: Math.ceil(left / rate) };
}

/** A weight goal in words, in the given unit: "+0.25 kg/week", "73 kg by 1 Mar". */
export function weightGoalText(goal: WeightGoal, fmtKg: (kg: number) => string, fmtRate: (kgPerWeek: number) => string, fmtDate: (iso: string) => string): string {
  if (goal.kind === "rate") return goal.kgPerWeek === 0 ? "keep the weight" : `${fmtRate(goal.kgPerWeek)}/week`;
  return `${fmtKg(goal.kg)}${goal.by ? ` by ${fmtDate(goal.by)}` : ""}`;
}

export const WEIGHT_STATUS_WORDS: Record<WeightStatus, string> = {
  onTrack: "on track",
  slow: "slower than the goal",
  fast: "faster than the goal",
  wrongWay: "moving the other way",
  reached: "goal reached",
  unknown: "needs more weigh-ins",
};

/** A weight goal that makes sense, or an error in words (the editor and the AI change set both check through this). */
export function cleanWeightGoal(raw: unknown): WeightGoal | { error: string } {
  const g = raw as Partial<WeightGoal> & { kgPerWeek?: unknown; kg?: unknown; by?: unknown };
  if (g?.kind === "rate") {
    const r = Number(g.kgPerWeek);
    if (!Number.isFinite(r) || Math.abs(r) > 1.5) return { error: "A weight rate must be between -1.5 and +1.5 kg per week." };
    return { kind: "rate", kgPerWeek: Math.round(r * 100) / 100 };
  }
  if (g?.kind === "target") {
    const kg = Number(g.kg);
    if (!Number.isFinite(kg) || kg < 20 || kg > 400) return { error: "A target weight must be 20-400 kg." };
    const by = typeof g.by === "string" && /^\d{4}-\d{2}-\d{2}$/.test(g.by) ? g.by : undefined;
    return by ? { kind: "target", kg: Math.round(kg * 10) / 10, by } : { kind: "target", kg: Math.round(kg * 10) / 10 };
  }
  return { error: 'A weight goal is {"kind":"rate","kgPerWeek":0.25} or {"kind":"target","kg":72,"by":"YYYY-MM-DD"}.' };
}

// --- Meal plans -------------------------------------------------------------

export const MEAL_DAY_TYPES: { id: MealDayType; label: string }[] = [
  { id: "training", label: "Training day" },
  { id: "rest", label: "Rest day" },
  { id: "trip", label: "Trip day" },
];

export const mealPlanId = (dayType: MealDayType, phaseId?: string) => `${phaseId ?? GLOBAL_GOALS_ID}:${dayType}`;

/** The meal plan for a kind of day: the phase type's own, else the global one; a trip day without a plan falls back to a training day's. */
export function mealPlanFor(plans: readonly MealPlan[], dayType: MealDayType, phaseId?: string): MealPlan | undefined {
  const find = (t: MealDayType) => (phaseId ? plans.find((p) => p.id === mealPlanId(t, phaseId)) : undefined) ?? plans.find((p) => p.id === mealPlanId(t));
  return find(dayType) ?? (dayType === "trip" ? find("training") : undefined);
}

/** What kind of day it is for eating: a trip day, a training day (a session planned or done, or an imported activity), else a rest day. */
export function mealDayType(opts: { onTrip: boolean; hasSession: boolean }): MealDayType {
  return opts.onTrip ? "trip" : opts.hasSession ? "training" : "rest";
}
