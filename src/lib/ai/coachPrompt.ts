import { buildSinceLastPlan } from "./sinceLastPlan";
import type { AiChangeEntry } from "./changeLog";
import type { InsightInputs } from "../analytics/insights";
import { buildAIContextProfile, type AIContextProfile, type AIContextSource, type AIPromptMode, type ModelOptions } from "./context";
import { buildPlanContext, type PlanContextInput } from "./planContext";
import type { AISharingPreferences } from "../preferences/migrate";
import type { AIHistoryWindow } from "../preferences/migrate";
import { buildChangeSetInstructions, type ChangeSetPromptOptions } from "./changeSetPrompt";
import { renderCoachMemory, COACH_MEMORY_READ_ONLY } from "./coachNotes";
import type { AthleteProfile, CoachNote } from "../types";
import type { DayOfWeek } from "../types";
import { weekDatesText, weekLabel, localIsoDate } from "../dateUtils";
import { buildNutritionContext, type NutritionSource } from "./nutritionContext";
import { buildCalendarContext } from "../calendar/aiCalendar";
import type { DeviceEvent } from "../calendar/deviceEvents";
import type { ExerciseModalitySummary } from "./context";

/**
 * The plan-level AI prompts, as text: "generate" (change the plan - the
 * reply comes back as a change set), "analyze" (feedback on a past window,
 * read in the chat) and "context" (just the profile, for the user's own
 * questions). Pure; the AI Coach modal gathers the inputs and copies it.
 */

/**
 * One JSON object per line, no indentation. The same data as pretty-printed
 * JSON at roughly 60% of the size, and just as readable to a model.
 */
function lines(items: unknown[], dates = true): string {
  return items.length ? items.map((i) => JSON.stringify(dates ? withDates(i) : i)).join("\n") : "(none)";
}

/**
 * The exercise list with its repeated parts said once: a field list shared by
 * two or more exercises is named ("P1") and defined on the first line, and a
 * library group equal to the category is left out.
 */
export function exerciseModalityLines(items: ExerciseModalitySummary[]): string {
  if (items.length === 0) return "(none)";
  const key = (params: unknown) => JSON.stringify(params);
  const uses = new Map<string, number>();
  for (const m of items) uses.set(key(m.params), (uses.get(key(m.params)) ?? 0) + 1);
  const names = new Map<string, string>();
  for (const m of items) if (uses.get(key(m.params))! > 1 && !names.has(key(m.params))) names.set(key(m.params), `P${names.size + 1}`);
  const sets = Object.fromEntries([...names].map(([k, id]) => [id, JSON.parse(k)]));
  const rows = items.map((m) => JSON.stringify({ name: m.name, category: m.category, ...(m.group !== m.category ? { group: m.group } : {}), params: names.get(key(m.params)) ?? m.params, ...(m.noHowTo ? { noHowTo: true } : {}) }));
  return `${names.size ? `${JSON.stringify({ fieldLists: sets })}\n` : ""}${rows.join("\n")}`;
}

/** An item that names a week or a run of weeks also gets the calendar dates, so the model needn't work them out from "2026-W40". */
function withDates(item: unknown): unknown {
  if (!item || typeof item !== "object") return item;
  const o = item as Record<string, unknown>;
  if (typeof o.weekId === "string") {
    const dates = weekDatesText(o.weekId);
    return dates ? { ...o, weekDates: dates } : item;
  }
  if (typeof o.startWeekId === "string" && typeof o.endWeekId === "string") {
    const dates = weekDatesText(o.startWeekId, o.endWeekId);
    return dates ? { ...o, dates } : item;
  }
  return item;
}

/** What a session line's numbers mean - without it "load" and the four ratings are guesswork. */
const SESSION_LEGEND = "; load = sessionRpe x training minutes (session RPE: how hard the whole session felt, CR-10 0-10; breaks excluded; sessions without sessionRpe were scored by an older formula from the area ratings, roughly the same size), fingers/arms/core/systemic = what the session added per area 1-10, exercise values as logged; actualMinutes = how long the session really took (against plannedDuration), minutesSpent = time measured on that exercise in the live session (from its start to its finish), timeSplit = where the session's time went (warm-up, exercises, changeovers between them, breaks) - plan session lengths, warm-ups and changeovers from these";

/** Renders every present field of `profile` as a "- Label:" section, joined with blank lines. */
export function renderProfileSections(profile: AIContextProfile, mode: AIPromptMode, history?: AIHistoryWindow): string {
  const sections: string[] = [];
  if (profile.exerciseModalities) {
    sections.push(`- Custom Exercise Modalities (name, analytics category, library group - same as the category when not given, tracked fields - "params" is a list or the name of one of the "fieldLists"; "noHowTo" = it has no how-to text yet):\n${exerciseModalityLines(profile.exerciseModalities)}`);
  }
  if (profile.customValues) {
    sections.push(`- ${profile.customValues}`);
  }
  if (profile.archivedExercises?.length) {
    sections.push(`- Archived Exercises (names only - to use one again, "add" it with this exact name and it is restored; don't add a near-duplicate): ${profile.archivedExercises.join(", ")}`);
  }
  if (profile.analyticsCategories) {
    sections.push(`- Analytics Categories (pick one for a new exercise's "categoryName" if you invent one - see the rules below): ${profile.analyticsCategories.map((c) => c.name).join(", ")}`);
  }
  // In "generate" the current-plan section already lists phases and blocks in full.
  if (profile.phases && mode !== "generate") {
    sections.push(`- Available Phases: ${profile.phases.join(", ")}.`);
  }
  if (mode === "analyze") {
    sections.push(`- Completed Workouts (Target Timeframe${SESSION_LEGEND}):\n${lines(profile.recentWorkouts, false)}`);
  } else {
    const weeks = history?.fullWeeks;
    sections.push(`- Completed Sessions${weeks ? ` (last ${weeks} week${weeks === 1 ? "" : "s"}, in full${SESSION_LEGEND})` : ` (${SESSION_LEGEND.slice(2)})`}:\n${lines(profile.recentWorkouts, false)}`);
  }
  if (profile.missedSessions?.length || profile.neverDoneSessions?.length) {
    const single = profile.missedSessions?.length ? ` ${profile.missedSessions.join("; ")}.` : "";
    const pattern = profile.neverDoneSessions?.length ? ` Planned again and again but never done (this does not fit my week as it is - say so, and drop, move or shorten it rather than planning it the same way again): ${profile.neverDoneSessions.join("; ")}.` : "";
    sections.push(`- Missed Sessions (planned in the same weeks but not done; "(skipped)" = I marked it skipped, also not done):${single}${pattern}`);
  }
  if (profile.weeklyHistory?.length) {
    sections.push(`- Weekly History before that (one line per week, oldest first: sessions, total minutes, summed load, logged minutes per category, average post-session ratings 1-10, "missed" = planned sessions left undone):\n${lines(profile.weeklyHistory)}`);
  }
  sections.push(
    mode === "analyze"
      ? `- Test Results Recorded (Target Timeframe):\n${lines(profile.benchmarks, false)}`
      : `- My Test Results (the latest few of each test and the best of each set-up, "best" = older than those; the conditions it was done under):\n${lines(profile.benchmarks, false)}`,
  );
  if (profile.tests?.length) {
    sections.push(`- Tests (benchmark tests I repeat - what each records, when it was last done, and whether it is due ("neverDone" = no result yet, optional). "plannedIn" = already scheduled, don't add it again. In a "Change plan" you may schedule one inside a session; see TEST in the rules below):\n${lines(profile.tests)}`);
  }
  if (profile.trainingBlocks && mode !== "generate") {
    sections.push(`- Training Blocks (covering or near the timeframe):\n${lines(profile.trainingBlocks)}`);
  }
  if (profile.goals?.length) {
    sections.push(`- Upcoming Goals (competitions and outdoor trips I'm peaking for; trips list the problems I want to send there):\n${lines(profile.goals)}`);
  }
  if (profile.places?.length) {
    sections.push(`- My Places (where I train, with what it costs, when it is open and what to know; a session can say where it is with "place": <one of these names>, and the "places" section adds, edits or removes places - pick the place that suits the session: boards, outdoor or not, opening hours against its start time):\n${lines(profile.places)}`);
  }
  if (profile.calendar && profile.calendar.entries.length > 0) {
    sections.push(`- My Calendar (what else is on in the target weeks, from my phone calendar - title and time only. Plan around it: no session on top of an event, rest before something big, a lighter day after a late night; "allDay" entries block the day only when the title says it matters (a trip, a flight) - a birthday does not):\n${lines(profile.calendar.entries)}${profile.calendar.more ? `\n(and ${profile.calendar.more} more, not shown)` : ""}`);
  }
  if (profile.readiness) {
    sections.push(`- Readiness Snapshot:\n${JSON.stringify(profile.readiness)}`);
  }
  if (profile.recovery) {
    sections.push(`- Recovery Data (from my watch and my own entries; use it to judge how hard to train and when to rest):\n${JSON.stringify(profile.recovery)}`);
  }
  if (profile.otherTraining) {
    sections.push(`- Other Training (not climbing - count it as real load when planning rest and intensity):\n${JSON.stringify(profile.otherTraining)}`);
  }
  if (profile.patterns?.length) {
    sections.push(`- Patterns In My Own Data (hints from my history, not proof):\n${profile.patterns.map((p) => `- ${p}`).join("\n")}`);
  }
  if (profile.weeklyReviews?.length) {
    sections.push(`- My Last Weeks In Brief (climbing, other training, recovery; oldest first):\n${profile.weeklyReviews.map((r) => `${r.week}: ${r.lines.join(" ")}${r.remark ? ` Note: ${r.remark}` : ""}`).join("\n")}`);
  }
  if (profile.painIssues?.length) {
    sections.push(`- Pain Issues (open ones, and any resolved in the last 90 days; severity 0-10; "course" is the check-ins in order; plan around open ones - especially what they're "aggravatedBy"):\n${lines(profile.painIssues)}`);
  }
  if (profile.outdoorAscents?.length || profile.outdoorSummary) {
    sections.push(`- Outdoor Ascents (${profile.outdoorSummary ? "the grade picture of my whole log, then " : ""}the latest):\n${profile.outdoorSummary ? `${JSON.stringify(profile.outdoorSummary)}\n` : ""}${lines(profile.outdoorAscents ?? [], false)}`);
  }
  if (profile.weekNotes && profile.weekNotes.length > 0) {
    sections.push(`- My Week Notes (circumstances and ideas I wrote down for specific weeks - take them into account):\n${lines(profile.weekNotes)}`);
  }
  return sections.join("\n\n");
}

/**
 * A rough token count for display ("~14k tokens"). Models split text into
 * tokens differently; ~3.5 characters per token is a fair average for
 * this mix of English and JSON. Only ever shown as an estimate.
 */
export function estimateTokens(text: string): number {
  return Math.round(text.length / 3.5);
}

export function formatTokens(tokens: number): string {
  return tokens >= 1000 ? `~${(tokens / 1000).toFixed(tokens < 10000 ? 1 : 0)}k tokens` : `~${tokens} tokens`;
}

export interface CoachPromptInput {
  mode: AIPromptMode;
  profile: AIContextProfile;
  /** The weeks the AI may change ("generate") or should review ("analyze"). */
  targetWeekIds: string[];
  goal: string;
  /** `buildPlanContext` output - "generate" only. */
  planContext?: string;
  /** The history window the profile was built with, for the section labels. */
  history?: AIHistoryWindow;
  /** About me, standing goal and coach notes (`renderCoachMemory`) - empty when there are none or sharing is off. */
  coachMemory?: string;
  /** What happened since the plan was last changed (`buildSinceLastPlan`) - empty when there's nothing yet. */
  sinceLast?: string;
  /** Which optional parts of the reply contract to spell out ("generate" only); all of them when absent. */
  contract?: ChangeSetPromptOptions;
  /** Habits, goals and food (`nutritionContext.ts`) - "" or absent when there is none or it isn't shared. */
  nutrition?: string;
}

const PLAN_B_ASKED = /plan\s*b|uncertain|either way|depending on (the )?weather|if it rains|rain|weather|dry\b/i;
const PLACE_ASKED = /\b(places?|gyms?|crags?|venues?|locations?|boulderwelt)\b/i;
/** A session already done, told after the fact: "I did", "yesterday", "last Thursday", "log a session" (and the German). */
const LOGGED_ASKED = /\b(i|we) (did|went|climbed|bouldered|trained|had|was|were|ran)\b|\b(yesterday|this morning|earlier today|already did)\b|\blast (mon|tues|wednes|thurs|fri|satur|sun)day\b|\b(on|this) (mon|tues|wednes|thurs|fri|satur|sun)day,? (i|we)\b|\b(log|logged|add|record)\b.{0,30}\b(session|sessions|did|done|past)\b|\b(gestern|vorgestern|letzten? (montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)|war ich|habe ich|hab ich)\b/i;
const NUTRITION_ASKED = /\b(food|meals?|diet|nutrition|eat(ing)?|protein|calories|kcal|creatine|supplements?|habits?|bodyweight|weight (gain|loss)|bulk(ing)?|cut(ting)?|hypertrophy)\b|\b(gain|gaining|lose|losing|put on|drop)\b.{0,20}\b(weight|kg|kilos|mass)\b/i;

/**
 * The parts of the reply contract this request can use: Plan B only with
 * uncertain days, a Plan B already in the plan or a request that mentions
 * one; tests only with a Tests section; coach notes when sharing them is
 * on; places when I have some or the request names one; logging a
 * session already done when the request tells of one.
 */
export function contractFor(input: { profile: AIContextProfile; goal: string; planContext?: string; uncertainDays?: DayOfWeek[]; coachNotes: boolean; nutrition?: string }): ChangeSetPromptOptions {
  const { profile, goal, planContext, uncertainDays, coachNotes, nutrition } = input;
  return {
    planB: !!uncertainDays?.length || !!planContext?.includes("PLAN B -") || PLAN_B_ASKED.test(goal),
    tests: !!profile.tests?.length,
    coachNotes,
    places: !!profile.places?.length || PLACE_ASKED.test(goal),
    // Habits and goals when there are some, or the request is about food, weight or habits - or a phase change may call for new goals.
    nutrition: !!nutrition || NUTRITION_ASKED.test(goal),
    logged: LOGGED_ASKED.test(goal),
  };
}

export function buildCoachPrompt(input: CoachPromptInput): string {
  const { mode, profile, targetWeekIds, goal, planContext, history, coachMemory, sinceLast, contract, nutrition } = input;
  const profileText = renderProfileSections(profile, mode, history) + (nutrition ? `\n\n- My Habits, Goals and Food:\n${nutrition}` : "");
  // The coaching memory comes first: it's what every AI coach should know
  // before reading the data. Only a change set can update it.
  const memory = coachMemory?.trim()
    ? `My coaching memory:\n${coachMemory.trim()}\n${mode === "generate" ? 'Use it throughout. You may update the coach notes - see "coachNotes" below.' : COACH_MEMORY_READ_ONLY}\n\n`
    : "";

  if (mode === "context") {
    return `${memory}Here is my condensed training profile (no specific question attached - I'll ask you directly after pasting this):

${profileText}${sinceLast ? `\n\n${sinceLast}` : ""}`;
  }

  if (mode === "generate") {
    return `You are an elite climbing coach managing my training plan in an app. Based on my goal, my training history and my current plan below, decide what to change - from building a whole new plan to adjusting a single session - and reply with a change set.

Target Timeframe (the weeks you may change): ${targetWeekIds.map(weekLabel).join(", ")}

${memory}My Goal & Notes for this cycle:
${goal.trim() || "No specific goals provided. Optimize for general climbing performance."}

My training profile:
${profileText}
${sinceLast ? `\n${sinceLast}\n` : ""}
My current plan:
${planContext ?? ""}

${buildChangeSetInstructions(contract)}`;
  }

  return `You are an elite climbing coach. Please analyze my training data and performance from the specified timeframe and give me detailed feedback.

Target Timeframe Analysed:
${targetWeekIds.map(weekLabel).join(", ")}

${memory}My Goal & Notes for this cycle:
${goal.trim() || "No specific goals provided. Just tell me what I did well and what I should change."}

Here is the data for the weeks in question:
${profileText}

Based on this data, please evaluate:
1. Did I train the right things for my goals?
2. Was my training load and frequency appropriate?
3. What are my apparent strengths and weaknesses?
4. What actionable changes should I make for my next training cycle?`;
}

/** Everything `buildCoachPromptFor` reads - `trainingState` satisfies it as is. */
export type CoachPromptSource = AIContextSource & Omit<PlanContextInput, "targetWeekIds" | "uncertainDays"> & {
  aiSharing: AISharingPreferences;
  athleteProfile?: AthleteProfile;
  coachNotes?: CoachNote[];
  readinessConfig?: ModelOptions["readiness"];
  fatigueHalfLife?: number;
  fatigueModel?: ModelOptions["fatigueModel"];
  retestWeeks?: number;
  /** How much recovery data and other training the prompt carries. */
  aiDetail?: ModelOptions["detail"];
  /** The same inputs the Insights tab reads - with them (and a change log) the prompt carries "since the last plan". */
  insightInputs?: () => InsightInputs;
} & Partial<NutritionSource>;

/**
 * Builds the whole prompt from app data: the profile, the plan context
 * ("generate" only) and the text around them. One path for the AI Coach's
 * copy button and every size preview, so a preview is the prompt's size.
 */
export function buildCoachPromptFor(
  source: CoachPromptSource,
  opts: { mode: AIPromptMode; targetWeekIds: string[]; goal: string; history: AIHistoryWindow; asOf?: Date; uncertainDays?: DayOfWeek[]; changeLog?: AiChangeEntry[]; compact?: boolean; calendar?: DeviceEvent[] },
): string {
  const { mode, goal, history } = opts;
  const targetWeekIds = mode === "context" ? [] : opts.targetWeekIds;
  const profile = buildAIContextProfile(
    mode,
    source,
    source.aiSharing,
    opts.asOf ?? new Date(),
    mode === "context" ? undefined : targetWeekIds,
    { readiness: source.readinessConfig, fatigueHalfLife: source.fatigueHalfLife, fatigueModel: source.fatigueModel, retestWeeks: source.retestWeeks, compact: opts.compact, detail: source.aiDetail },
    history,
  );
  // The phone calendar: only when sharing it is switched on (it is off by default) and there are weeks to plan.
  if (mode !== "context" && source.aiSharing.phoneCalendar === true && opts.calendar) {
    const calendar = buildCalendarContext(opts.calendar);
    if (calendar.entries.length > 0) profile.calendar = calendar;
  }
  // Fields named one by one, never spread: `trainingState` exposes them as
  // getters on its prototype, and a spread copies none of those.
  const planContext = mode === "generate"
    ? buildPlanContext({
        exerciseTypes: source.exerciseTypes,
        phaseDefs: source.phaseDefs,
        templates: source.templates,
        trainingBlocks: source.trainingBlocks,
        workouts: source.workouts,
        dismissedSessions: source.dismissedSessions,
        weekNotes: source.weekNotes,
        planAlternatives: source.planAlternatives,
        circuits: source.circuits,
        benchmarkTypes: source.benchmarkTypes,
        valueDefs: source.valueDefs,
        targetWeekIds,
        uncertainDays: opts.uncertainDays,
        compact: opts.compact,
      })
    : undefined;
  // "coachNotes" is a newer sharing switch - absent in older saved preferences means on.
  const coachMemory = source.aiSharing.coachNotes !== false ? renderCoachMemory(source.athleteProfile, source.coachNotes ?? [], source.analyticsCategories) : "";
  const sinceLast = (mode === "generate" || mode === "context") && source.insightInputs
    ? buildSinceLastPlan({
        inputs: source.insightInputs(),
        changeLog: opts.changeLog ?? [],
        share: { readinessMetrics: source.aiSharing.readinessMetrics, outdoorAscents: source.aiSharing.outdoorAscents },
      })
    : "";
  const nutrition = nutritionFor(source, opts.asOf ?? new Date());
  const contract = mode === "generate" ? contractFor({ profile, goal, planContext, uncertainDays: opts.uncertainDays, coachNotes: source.aiSharing.coachNotes !== false, nutrition }) : undefined;
  return buildCoachPrompt({ mode, profile, targetWeekIds, goal, planContext, history, coachMemory, sinceLast, contract, nutrition });
}

/** The habits-and-food block for a prompt, or "" when sharing it is off or there is nothing. Fields named one by one (getters). */
export function nutritionFor(source: Partial<NutritionSource> & { aiSharing: AISharingPreferences; workouts?: readonly import('../types').Workout[] }, asOf: Date): string {
  if (source.aiSharing.nutrition === false || !source.habitDefs) return "";
  return buildNutritionContext({
    habitDefs: source.habitDefs ?? [],
    habitEntries: source.habitEntries ?? [],
    goalSets: source.goalSets ?? [],
    mealPlans: source.mealPlans ?? [],
    foodNotes: source.foodNotes ?? [],
    dailyMetrics: source.dailyMetrics ?? [],
    phaseDefs: source.phaseDefs ?? [],
    trainingBlocks: source.trainingBlocks ?? [],
    workouts: source.workouts ?? [],
  }, localIsoDate(asOf));
}
