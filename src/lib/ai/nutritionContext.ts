import type { DailyMetricEntry, FoodNote, GoalSet, HabitDef, HabitEntry, MealPlan, PhaseDef, TrainingBlock, WeightGoal, Workout } from "../types";
import { breakSummary } from "./context";
import { activeHabits, adherence, hasTarget } from "../habits/habits";
import { GLOBAL_GOALS_ID, MEAL_DAY_TYPES, phaseTypeOnDay, resolveGoals } from "../habits/standingGoals";
import { shiftIso } from "../habits/days";
import { weightTrend, weightRate, pointsInWindow } from "../analytics/weightTrend";
import { loggedMetrics } from "../analytics/metricValues";
import { BODYWEIGHT_METRIC_ID } from "../constants";
import { toUtcDayIndex } from "../dateUtils";

/**
 * What the coaches are told about habits, goals and food (data 3.40): the
 * habit list with how it was kept, the standing goals (Always and per phase
 * type) and which apply now, the bodyweight trend, the meal plans and the
 * latest food notes. Plain text, one line per thing; "" when there is
 * nothing to tell. Pure.
 */
export interface NutritionSource {
  habitDefs: readonly HabitDef[];
  habitEntries: readonly HabitEntry[];
  goalSets: readonly GoalSet[];
  mealPlans: readonly MealPlan[];
  foodNotes: readonly FoodNote[];
  dailyMetrics: readonly DailyMetricEntry[];
  phaseDefs: readonly PhaseDef[];
  trainingBlocks: readonly TrainingBlock[];
  /** Sessions, for the food breaks taken in them (optional). */
  workouts?: readonly Workout[];
}

export interface NutritionContextOptions {
  /** How far back adherence is counted. */
  adherenceDays?: number;
  /** How many days of food notes. */
  foodDays?: number;
}

const kg = (n: number) => `${Math.round(n * 10) / 10} kg`;
const rate = (n: number) => `${n > 0 ? "+" : ""}${Math.round(n * 100) / 100} kg/week`;
const weightText = (w: WeightGoal) => (w.kind === "rate" ? (w.kgPerWeek === 0 ? "keep the weight" : rate(w.kgPerWeek)) : `reach ${kg(w.kg)}${w.by ? ` by ${w.by}` : ""}`);

export function buildNutritionContext(src: NutritionSource, today: string, opts: NutritionContextOptions = {}): string {
  const adherenceDays = opts.adherenceDays ?? 28;
  const foodDays = opts.foodDays ?? 14;
  const out: string[] = [];
  const habits = activeHabits(src.habitDefs as HabitDef[]);
  const habitName = (id: string) => src.habitDefs.find((h) => h.id === id)?.name;
  const phaseName = (id: string) => src.phaseDefs.find((p) => p.id === id)?.name ?? id;

  if (habits.length) {
    const from = shiftIso(today, -(adherenceDays - 1));
    const nowGoals = resolveGoals(src.goalSets, phaseTypeOnDay(src.trainingBlocks, today));
    const kept = adherence(habits, src.habitEntries, from, today, (d) => nowGoals.habitTargets[d.id] ?? d.target);
    out.push(`MY HABITS (kind; target; group; how it went over the last ${adherenceDays} days - days counted from the first entry if later):`);
    for (const h of habits) {
      const a = kept.find((k) => k.habitId === h.id)!;
      const kind = h.kind === "check" ? "yes/no" : h.kind === "scale" ? "1-5" : h.kind;
      const target = hasTarget(h.kind) && h.target !== undefined ? `${h.direction === "atMost" ? "at most" : "target"} ${h.target}${h.unit ? ` ${h.unit}` : ""}` : h.unit ? `in ${h.unit}` : "";
      const how = a.days === 0 ? "never logged"
        : h.kind === "scale" ? (a.average !== undefined ? `average ${a.average} on ${src.habitEntries.filter((e) => e.habitId === h.id && e.date >= from && e.date <= today).length} days` : "no readings")
        : `kept ${a.kept}/${a.days} days${a.averageValue !== undefined ? `, average logged ${a.averageValue}${h.unit ? ` ${h.unit}` : ""}` : ""}`;
      out.push(`- ${h.name}: ${[kind, target, h.group].filter(Boolean).join("; ")} - ${how}`);
    }
  }

  const sets = [...src.goalSets].sort((a, b) => (a.id === GLOBAL_GOALS_ID ? -1 : b.id === GLOBAL_GOALS_ID ? 1 : a.id.localeCompare(b.id)));
  if (sets.length) {
    out.push(`STANDING GOALS ("Always" holds outside phases; a phase type's goals replace it field by field while such a phase runs):`);
    for (const g of sets) {
      const parts = [
        g.weight ? `weight: ${weightText(g.weight)}` : "",
        ...Object.entries(g.habitTargets ?? {}).map(([id, v]) => (habitName(id) ? `${habitName(id)}: ${v}` : "")),
        g.note ? `note: "${g.note}"` : "",
      ].filter(Boolean);
      out.push(`- ${g.phaseId ? phaseName(g.phaseId) : "Always"}: ${parts.join("; ")}`);
    }
    const phaseNow = phaseTypeOnDay(src.trainingBlocks, today);
    const now = resolveGoals(src.goalSets, phaseNow);
    out.push(`- Now (${phaseNow ? `in a ${phaseName(phaseNow)} phase` : "outside phases"}): ${now.weight ? `weight ${weightText(now.weight)}` : "no weight goal"}${now.phaseId ? ` (the phase's own goals apply)` : ""}`);
  }

  const readings = loggedMetrics(src.dailyMetrics as DailyMetricEntry[]).filter((m) => m.metricId === BODYWEIGHT_METRIC_ID);
  if (readings.length) {
    const trend = weightTrend(readings);
    const day = toUtcDayIndex(today);
    const w4 = weightRate(pointsInWindow(trend, day, 28));
    const w13 = weightRate(pointsInWindow(trend, day, 91));
    const last = trend[trend.length - 1];
    const recent = pointsInWindow(trend, day, 28).length;
    out.push(`BODYWEIGHT (smoothed trend, so one heavy day doesn't move it): ${kg(last.trend)} on ${last.date}; last 4 weeks ${w4.ok ? rate(w4.kgPerWeek) : "too few weigh-ins"}; last 3 months ${w13.ok ? rate(w13.kgPerWeek) : "too few weigh-ins"}; ${recent} weigh-in${recent === 1 ? "" : "s"} in the last 4 weeks`);
  }

  if (src.mealPlans.length) {
    out.push("MEAL PLANS (a trip day without its own plan uses the training day's):");
    for (const m of [...src.mealPlans].sort((a, b) => a.id.localeCompare(b.id))) {
      const label = MEAL_DAY_TYPES.find((t) => t.id === m.dayType)?.label ?? m.dayType;
      out.push(`- ${m.phaseId ? phaseName(m.phaseId) : "Always"} · ${label}: ${m.meals.map((x) => `${x.name}: ${x.text}`).join(" | ")}${m.note ? ` (note: ${m.note})` : ""}`);
    }
  }

  const breakFrom = shiftIso(today, -27);
  const foodBreaks = (src.workouts ?? [])
    .filter((w) => w.status === "completed" && w.date && w.date.slice(0, 10) >= breakFrom && w.date.slice(0, 10) <= today)
    .flatMap((w) => (w.breaks ?? []).filter((b) => b.reason === "food").map((b) => `- ${w.date!.slice(0, 10)} ${w.notes || "session"}: ${breakSummary(b, w.plannedBreaks)}`));
  if (foodBreaks.length) {
    out.push("FOOD BREAKS IN MY SESSIONS (last 4 weeks):");
    out.push(...foodBreaks);
  }

  const from = shiftIso(today, -(foodDays - 1));
  const notes = src.foodNotes.filter((n) => n.date >= from && n.date <= today).sort((a, b) => a.date.localeCompare(b.date));
  if (notes.length) {
    out.push(`FOOD NOTES (what I wrote I ate, last ${foodDays} days):`);
    for (const n of notes) out.push(`- ${n.date}: ${n.text}`);
  }
  return out.join("\n");
}
