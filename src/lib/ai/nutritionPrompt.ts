import type { AthleteProfile, PhaseDef, TrainingBlock, Workout } from "../types";
import { buildNutritionContext, type NutritionSource } from "./nutritionContext";
import { AI_NUTRITION_INSTRUCTIONS } from "./nutritionChanges";
import { JSON_REPLY_RULE } from "./promptDelivery";
import { shiftIso } from "../habits/days";
import { sessionIsoDay } from "../activity/overlap";

/**
 * The Nutrition coach: a prompt only about food, bodyweight and daily habits.
 * It carries the habits and how they were kept, the goals, the weight trend,
 * the meal plans and food notes (`nutritionContext.ts`), the phases ahead and
 * how much I train - and asks for a change set with only the nutrition
 * sections, so the reply goes through the same tickable review and undo as
 * any plan change. Pure; the AI Coach modal gathers the inputs.
 */
export interface NutritionPromptSource extends NutritionSource {
  workouts: readonly Workout[];
  athleteProfile?: readonly AthleteProfile[] | AthleteProfile;
}

export const NUTRITION_PRESETS: { label: string; text: string }[] = [
  { label: "Set me up", text: "Set up a few daily habits and goals that fit my training now - only what is worth tracking." },
  { label: "Gain for a hypertrophy phase", text: "I want to build muscle in my hypertrophy phases without getting heavy for the rest: set the weight and protein goals per phase." },
  { label: "Meal plans", text: "Write simple meal plans for training and rest days that fit my goals and what I usually eat." },
  { label: "Check how it goes", text: "Look at my weight trend and how I kept my habits, and adjust the goals or habits if something isn't working." },
];

const DEFAULT_REQUEST = "look at my habits, goals and what I eat, and change what would help my climbing - or nothing if it is fine.";

function phasesPart(src: NutritionPromptSource, today: string): string {
  const name = (id: string) => src.phaseDefs.find((p) => p.id === id)?.name ?? id;
  const ahead = shiftIso(today, 120);
  const blocks = [...src.trainingBlocks].filter((b) => b.endDate >= today && b.startDate <= ahead).sort((a, b) => a.startDate.localeCompare(b.startDate));
  const types = (src.phaseDefs as PhaseDef[]).filter((p) => !p.archived).map((p) => p.name);
  return [
    `PHASE TYPES (for "phase" in bodyGoals and mealPlans): ${types.join(", ") || "none"}`,
    blocks.length ? `MY PHASES NOW AND AHEAD (next 4 months):\n${blocks.map((b: TrainingBlock) => `- ${name(b.phaseId)}: ${b.startDate} to ${b.endDate}${b.startDate <= today ? " (running now)" : ""}${b.notes ? ` - ${b.notes.split("\n")[0].slice(0, 120)}` : ""}`).join("\n")}` : "MY PHASES: none planned",
  ].join("\n");
}

function trainingPart(src: NutritionPromptSource, today: string): string {
  const from = shiftIso(today, -27);
  const to = shiftIso(today, 13);
  let done = 0;
  let minutes = 0;
  let planned = 0;
  for (const w of src.workouts) {
    const d = sessionIsoDay(w);
    if (!d || d < from || d > to) continue;
    if (w.status === "completed" && d <= today) { done++; minutes += w.actualDuration ?? w.plannedDuration ?? 0; }
    else if (w.status === "planned" && d > today) planned++;
  }
  return `HOW MUCH I TRAIN: ${done} session${done === 1 ? "" : "s"} done in the last 4 weeks (about ${Math.round(minutes / 60)} hours), ${planned} planned in the next 2 weeks.`;
}

function aboutPart(src: NutritionPromptSource): string {
  const p = Array.isArray(src.athleteProfile) ? (src.athleteProfile as AthleteProfile[])[0] : (src.athleteProfile as AthleteProfile | undefined);
  if (!p) return "";
  const bits = [
    p.heightCm ? `height ${p.heightCm} cm` : "",
    p.longTermGoals?.trim() ? `long-term goals: ${p.longTermGoals.trim().slice(0, 300)}` : "",
    p.standingGoal?.trim() ? `standing goal: ${p.standingGoal.trim().slice(0, 300)}` : "",
    p.other?.trim() ? `also: ${p.other.trim().slice(0, 300)}` : "",
  ].filter(Boolean);
  return bits.length ? `ABOUT ME: ${bits.join("; ")}` : "";
}

/** `share`: the "Habits, goals and food" switch; `about`: the "Coach notes and about me" switch (What the AI sees). */
export function buildNutritionPrompt(src: NutritionPromptSource, request: string, today: string, share: { nutrition: boolean; about: boolean } = { nutrition: true, about: true }): string {
  const context = share.nutrition ? buildNutritionContext(src, today) : "";
  const parts = [share.about ? aboutPart(src) : "", phasesPart(src, today), trainingPart(src, today), context || (share.nutrition ? "I have no habits, goals, meal plans or food notes in the app yet." : "(My habits, goals and food are not shared.)")].filter(Boolean);
  return `You are a sports nutrition-minded climbing coach helping me with food, bodyweight and daily habits in my training app. Only these - not my training plan.

What I want: ${request.trim() || DEFAULT_REQUEST}

${parts.join("\n\n")}

${JSON_REPLY_RULE} The JSON is a CHANGE SET with only these sections (all optional, give only what changes):
{
  "summary": "One short paragraph: what you changed and why, and anything I should know.",
  "habits": [ ...daily habit changes... ],
  "bodyGoals": [ ...weight and habit goals, always or per phase... ],
  "mealPlans": [ ...meal plans per kind of day... ]
}
Applied in this order: "habits", then "bodyGoals", then "mealPlans". A goal may name a habit added in the same answer.

${AI_NUTRITION_INSTRUCTIONS}

RULES
- Climbing is a strength-to-weight sport: gain slowly and only where a phase is for it, and keep the weight steady or slightly down only when a performance phase or a trip calls for it - never crash diets, never below what fuels the training.
- Base targets on my bodyweight trend and what I actually log; change one or two things at a time and say in the summary what to watch.
- Supplements: only well-supported ones (creatine, vitamin D in winter, caffeine before hard sessions); nothing else unless I ask.
- Nothing is applied until I have reviewed and ticked each change. Zero changes is a fine answer if things are working.
- This is coaching, not medical advice: for an eating disorder, a medical condition or rapid unexplained weight change, tell me to see a doctor or dietitian instead of planning around it.
`;
}
