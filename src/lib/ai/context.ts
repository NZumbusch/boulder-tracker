import { sessionWeek } from "../planning/sessionDay";
import { describePattern, neverDonePatterns, sessionKey } from "../planning/neverDone";
import { segmentTotals } from "../session/phases";
import type {
  SessionBreak,
  PlannedBreak,
  AnalyticsCategory,
  Benchmark,
  BenchmarkTypeDef,
  GoalEvent,
  DailyMetricEntry,
  ExerciseTypeDef,
  ExerciseValues,
  OutdoorAscent,
  PainLog,
  PainIssue,
  ParameterBlock,
  PhaseDef,
  TrainingBlock,
  ValueDef,
  WeekNote,
  Workout,
} from "../types";
import { sessionOutcome } from "../analytics/adherence";
import { sessionDay } from "../planning/calendarEvents";
import type { Place } from "../places/places";
import type { CalendarEntry } from "../calendar/aiCalendar";
import { slotTypeName, slotValues, logNote } from "../exerciseSlot";
import { otherValuesText, resolveFields } from "../benchmarks/model";
import { isWeighInType } from "../benchmarks/bodyweight";
import { DEFAULT_RETEST_WEEKS, plannedTestsByType, testStatuses } from "../benchmarks/testSlot";
import { repsRepresentative } from "../exercise/reps";
import { hasPerSet, PER_SET_KEYS, setRows } from "../exercise/setRows";
import { getWeekId, decrementWeekId, incrementWeekId, toUtcDayIndex, localIsoDate, weekMondayIso, weekSundayIso } from "../dateUtils";
import { BODYWEIGHT_METRIC_ID } from "../constants";
import { exerciseGroup } from "../exercise/library";
import { customValuesReference } from "./valueSpec";
import { painLevelOn, groupLogsIntoIssues, checkInsFor, issueState, daysBetween, STATUS_LABELS, KIND_LABELS, TIMING_LABELS } from "../pain/issues";
import { buildWeeklyHistory, type WeekHistorySummary } from "../analytics/weekSummary";
import { workoutDay } from "../planning/weekStatus";
export { buildWeeklyHistory, type WeekHistorySummary } from "../analytics/weekSummary";
import {
  computeFatigueDecay,
  computeHrvBaseline,
  computeReadiness,
  type ReadinessConfig,
  type FatigueModel,
  type ReadinessStatus,
} from "../analytics/readiness";
import { calculateRollingAcwr } from "../analytics/loadAnalytics";
import { loggedMetrics } from "../analytics/metricValues";
import { parseFontGrade } from "../analytics/grades";
import { normalizeGrade } from "../sends/matching";
import { aiFields, DEFAULT_AI_DETAIL, DEFAULT_AI_HISTORY, type AIDetail, type AIHistoryWindow, type AISharingPreferences } from "../preferences/migrate";
import { buildOtherTrainingContext, buildRecoveryContext, type OtherTrainingContext, type RecoveryContext } from "./wellnessContext";
import { describeFinding, predictBestSessions } from "../analytics/sessionPredictors";
import { recentReviews, weeklyReview } from "../analytics/weeklyReview";
import { ReadingsModel } from "../analytics/daily/readingsModel";
import type { ExternalActivity } from "../types";
import type { ExternalLoadConfig } from "../activity/externalLoad";
import { getDominantBlockForWeek, blockFirstWeekId, blockLastWeekId } from "../planning/trainingBlocks";
import { type LearnedDurations } from "../planning/sessionDuration";

/**
 * Builds the condensed training-profile data embedded in every AI prompt
 * (`AICoachModal.svelte`: "Change plan" / "Analyze" / "Context").
 * Extracted out of the component - pure and independently testable,
 * matching this project's standing "pure data-shaping logic gets tests"
 * convention (`loadAnalytics.ts` is the precedent).
 *
 * Before this module, the prompts predated blocks, goals, metrics and
 * ascents entirely: they sent
 * exercise type names + default parameters, the last 20 workouts reduced to
 * `{date, status, exercise names}` (no duration/sets/reps/load/fatigue), and
 * phase names + benchmarks. Nothing from `TrainingBlock`s, competitions,
 * readiness/daily metrics, pain logs, or outdoor ascents ever reached the
 * AI. This module fills every one of those gaps, gated by two independent
 * axes:
 *
 * - **Mode** (`AIPromptMode`) - "Analyze Past" already scopes itself to a
 *   user-picked week range and doesn't need the full exercise/phase catalog
 *   (it evaluates what *did* happen, not what modalities exist to plan
 *   with) - see `buildAIContextProfile`'s `includeCatalog` branch.
 * - **Sharing preference** (`AISharingPreferences`, `src/lib/preferences/
 *   migrate.ts`) - training-blocks/competitions/readiness-metrics/pain-logs/
 *   outdoor-ascents are each independently opt-in/opt-out, a genuinely
 *   separate privacy decision from "does the AI have enough context" (health-
 *   adjacent data like sleep/HRV/pain logs especially). A disabled category
 *   is simply omitted from the built profile - never sent-but-redacted.
 */

const BLOCK_WINDOW_MARGIN_WEEKS = 4;
const COMPETITION_LOOKAHEAD_LIMIT = 5;
const PAIN_LOG_LIMIT = 10;
const OUTDOOR_ASCENT_LIMIT = 6;
/** A compact prompt: only the latest few - the summary carries the grade history. */
const COMPACT_ASCENT_LIMIT = 4;
const METRIC_TREND_DAYS = 14;
/** Analyze: how many of the target weeks get a weekly review line block. */
const MAX_ANALYZE_REVIEWS = 6;
/** Lines of a weekly review that Recovery's weekly rows repeat. */
const REVIEW_LINES_IN_RECOVERY = /^(Sleep score|Sleep:|Resting heart rate|Weight)/;

/** The moment "Analyze Past" looks from: the end of the last target week, or now when that week is not over. */
export function analysisAsOf(targetWeekIds: string[], now: Date): Date {
  if (targetWeekIds.length === 0) return now;
  const last = [...targetWeekIds].sort().at(-1)!;
  const [y, m, d] = weekSundayIso(last).split("-").map(Number);
  const end = new Date(y, m - 1, d, 12);
  return end < now ? end : now;
}

export type AIPromptMode = "generate" | "analyze" | "context";

// --- Exercise catalog / phases -------------------------------------------

export interface ExerciseModalitySummary {
  name: string;
  category: string;
  /** The library group it's filed under. */
  group: string;
  params: ParameterBlock[];
  /** Only present (true) when it has no how-to yet - the text itself isn't sent, it would cost more than it tells. */
  noHowTo?: true;
}

/** Archived types are excluded - nothing the AI should be offered as a modality to plan with, mirroring how the existing phase list already excludes archived phases. */
export function buildExerciseModalities(exerciseTypes: ExerciseTypeDef[]): ExerciseModalitySummary[] {
  return exerciseTypes
    .filter((t) => !t.archived)
    .map((t) => ({ name: t.name, category: t.category, group: exerciseGroup(t), params: t.parameters, ...(t.description?.trim() ? {} : { noHowTo: true as const }) }));
}

/**
 * Archived exercises by name only - enough for the AI to re-add one (which
 * restores it) instead of inventing a near-duplicate, without spending
 * the space a full entry would.
 */
export function buildArchivedExerciseNames(exerciseTypes: ExerciseTypeDef[]): string[] {
  const active = new Set(exerciseTypes.filter((t) => !t.archived).map((t) => t.name.trim().toLowerCase()));
  return [...new Set(exerciseTypes.filter((t) => t.archived && !active.has(t.name.trim().toLowerCase())).map((t) => t.name))].sort();
}

export interface AnalyticsCategorySummary {
  name: string;
}

/** The list an AI-invented exercise type's optional `categoryName` (`schema.ts`) should be chosen from. */
export function buildAnalyticsCategorySummaries(categories: AnalyticsCategory[]): AnalyticsCategorySummary[] {
  return categories.filter((c) => !c.archived).map((c) => ({ name: c.name }));
}

// --- Workouts --------------------------------------------------------------

export interface RecentWorkoutExerciseSummary {
  name: string;
  /** Minutes the live session measured on it (`ExerciseSlot.minutesSpent`). */
  minutesSpent?: number;
  /** The circuit/superset it was done in, e.g. "Core A (3 rounds)". */
  circuit?: string;
  duration?: number;
  sets?: number;
  reps?: number;
  /** Added weight in kg, when there was one. */
  weightKg?: number;
  /** Per-set numbers, when the sets differed (`exerciseDetails` adds the rest: hang time, hold, grades, board...). */
  perSet?: Record<string, number>[];
  plannedLoad?: number;
  /** The athlete's own value types, by id - see `customValuesReference`. */
  custom?: Record<string, number | string>;
}

export interface RecentWorkoutSummary {
  /** The day, "YYYY-MM-DD". */
  date: string | null;
  /** The weekday, "Tue". */
  day?: string;
  /** Left out for a completed session: a history list is all completed ones. */
  status?: Workout["status"];
  weekId: string;
  /** The session name (`Workout.notes` - see its own doc comment: "Used as the session name"). */
  name?: string;
  /** Planned/actual start time of day, "HH:mm" - omitted when the session isn't pinned to one. */
  startTime?: string;
  /** Where it was (a place's name, or any text) - when set. */
  place?: string;
  /** Planned wall-clock length of the session in minutes, where one was prescribed. */
  plannedDuration?: number;
  /** How long a completed session really took, in minutes (`Workout.actualDuration`) - next to `plannedDuration`, so the AI sees sessions running long. */
  actualMinutes?: number;
  /** Load: session RPE x training minutes (older sessions: the legacy formula) - only meaningful once `status` is "completed". */
  loadFactor?: number;
  /** "How hard was the session, overall?" (CR-10, 0-10) - absent on sessions rated before it was asked. */
  sessionRpe?: number;
  fingers?: number;
  arms?: number;
  core?: number;
  systemic?: number;
  /** "How it went" (`Workout.logNotes`) - only when sharing it is on. */
  howItWent?: string;
  /** The plan-side note (`Workout.description`) - only when sharing it for past sessions is on. */
  planNote?: string;
  /** Breaks taken in it, in order ("after 2 items: food 32 min (planned 30) - pasta"), with the "how it went" notes switch. */
  breaks?: string[];
  /** Where a live session's time went: "warm-up 14m, exercises 98m, changeovers 11m, breaks 30m" (`Workout.segments`). */
  timeSplit?: string;
  exercises: RecentWorkoutExerciseSummary[];
}

/** Which of a past session's notes go into the prompt. */
export interface WorkoutNoteSharing {
  logNotes: boolean;
  planNotes: boolean;
}

/** The notes switches as `AISharingPreferences` stores them: "how it went" defaults on, the plan note off. */
export function workoutNoteSharing(sharing: Pick<AISharingPreferences, "sessionNotes" | "planNotesInHistory">): WorkoutNoteSharing {
  return { logNotes: sharing.sessionNotes !== false, planNotes: sharing.planNotesInHistory === true };
}

/** A taken break in a line: where, why, how long (against the plan), its note. */
export function breakSummary(b: SessionBreak, planned: PlannedBreak[] | undefined): string {
  const plan = b.plannedId ? planned?.find((p) => p.id === b.plannedId) : undefined;
  const where = b.at === 0 ? "before the first item" : `after ${b.at} item${b.at === 1 ? "" : "s"}`;
  const time = new Date(b.startedAt);
  const clock = Number.isNaN(time.getTime()) ? "" : ` at ${String(time.getHours()).padStart(2, "0")}:${String(time.getMinutes()).padStart(2, "0")}`;
  return `${where}${clock}: ${b.reason ?? "no reason given"} ${Math.round(b.minutes)} min${plan ? ` (planned ${plan.minutes})` : " (unplanned)"}${b.note ? ` - ${b.note}` : ""}`;
}

/** "warm-up 14m, exercises 98m, changeovers 11m, breaks 30m" - the parts over half a minute. */
export function timeSplitOf(w: Pick<Workout, "segments">): string {
  const t = segmentTotals(w);
  return (["warmup", "exercise", "changeover", "break"] as const)
    .filter((k) => t[k] >= 0.5)
    .map((k) => `${k === "warmup" ? "warm-up" : k === "exercise" ? "exercises" : k === "changeover" ? "changeovers" : "breaks"} ${Math.round(t[k])}m`)
    .join(", ");
}

export function summarizeWorkout(w: Workout, exerciseTypes: ExerciseTypeDef[], notes: WorkoutNoteSharing = { logNotes: true, planNotes: false }): RecentWorkoutSummary {
  return {
    date: w.date ? w.date.slice(0, 10) : null,
    ...(workoutDay(w) ? { day: workoutDay(w)!.slice(0, 3) } : {}),
    ...(w.status === "completed" ? {} : { status: w.status }),
    weekId: sessionWeek(w),
    name: w.notes || undefined,
    startTime: w.startTime,
    place: w.location || undefined,
    plannedDuration: w.plannedDuration,
    ...(w.status === "completed" && w.actualDuration ? { actualMinutes: w.actualDuration } : {}),
    loadFactor: w.status === "completed" ? w.loadFactor : undefined,
    ...(w.status === "completed" && typeof w.sessionRpe === "number" ? { sessionRpe: w.sessionRpe } : {}),
    fingers: w.fingers,
    arms: w.arms,
    core: w.core,
    systemic: w.systemic,
    ...(notes.logNotes && w.logNotes?.trim() ? { howItWent: w.logNotes.trim() } : {}),
    ...(notes.planNotes && w.description?.trim() ? { planNote: w.description.trim() } : {}),
    ...(notes.logNotes && w.breaks?.length ? { breaks: w.breaks.map((b) => breakSummary(b, w.plannedBreaks)) } : {}),
    ...(w.segments?.length ? { timeSplit: timeSplitOf(w) } : {}),
    exercises: w.exercises.map((e) => {
      const v = slotValues(e);
      const group = e.groupId ? w.groups?.find((g) => g.id === e.groupId) : undefined;
      return {
        name: slotTypeName(e, exerciseTypes),
        ...(group ? { circuit: `${group.name || "circuit"} (${group.rounds} rounds)` } : {}),
        duration: v.duration,
        sets: v.sets,
        // Reps per set, as before - `sets` is sent beside it, so the total
        // would double-count. Routed through the helper only because the
        // field may now hold one number or one per set.
        reps: repsRepresentative(v.reps),
        // What was lifted: the weight, and the sets one by one when they differed.
        ...(typeof v.weight === "number" ? { weightKg: v.weight } : {}),
        ...(hasPerSet(v) ? { perSet: setRows(v) } : {}),
        ...exerciseDetails(v),
        plannedLoad: v.plannedLoad,
        ...(v.custom && Object.keys(v.custom).length ? { custom: v.custom } : {}),
        ...(typeof e.minutesSpent === "number" ? { minutesSpent: e.minutesSpent } : {}),
        ...(notes.logNotes && logNote(e) ? { howItWent: logNote(e) } : {}),
      };
    }),
  };
}

/**
 * The values of an exercise beyond duration, sets, reps and weight - hang time,
 * rest, hold, edge, grades, board, style... - as they were set, with empty ones
 * left out. A field that differs per set is in `perSet` already, so it isn't
 * repeated here.
 */
const DETAIL_KEYS = [
  "timeOn", "timeOff", "timeBetweenSets", "holdType", "holdSize", "bodyweightPercent", "maxWeightPercent",
  "minGrade", "maxGrade", "cadence", "movesPerRoute", "climbingStyle", "boulderKind", "boardType", "boardAngle", "leadStyle", "campusType",
  "routeDifficulty", "difficulty", "mobilityType", "distance",
] as const satisfies readonly (keyof ExerciseValues)[];

export function exerciseDetails(v: ExerciseValues): Record<string, number | string | (number | string)[]> {
  const perSet = hasPerSet(v);
  const out: Record<string, number | string | (number | string)[]> = {};
  for (const key of DETAIL_KEYS) {
    if (perSet && (PER_SET_KEYS as string[]).includes(key)) continue;
    const value = v[key];
    if (value === undefined || value === "" || (Array.isArray(value) && value.length === 0)) continue;
    out[key] = value as number | string | (number | string)[];
  }
  return out;
}

/** The `count` week ids ending with `lastWeekId`, oldest first. */
function weeksEndingWith(lastWeekId: string, count: number): string[] {
  const ids: string[] = [];
  let id = lastWeekId;
  for (let i = 0; i < count; i++) {
    ids.unshift(id);
    id = decrementWeekId(id);
  }
  return ids;
}

/**
 * The history window around `asOf`: the `fullWeeks` weeks ending with the
 * current one (sent session by session), and the `summaryWeeks` weeks
 * before those (sent one line per week).
 */
export function historyWeekIds(asOf: Date, history: AIHistoryWindow): { full: string[]; summary: string[] } {
  const full = weeksEndingWith(getWeekId(asOf), history.fullWeeks);
  const summary = history.summaryWeeks > 0 ? weeksEndingWith(decrementWeekId(full[0]), history.summaryWeeks) : [];
  return { full, summary };
}

/**
 * Completed sessions from the last `fullWeeks` weeks, oldest first, in full.
 * Planned sessions are left out: upcoming ones are in the plan context
 * already, and a past one that never happened isn't history.
 */
export function buildRecentWorkouts(
  workouts: Workout[],
  exerciseTypes: ExerciseTypeDef[],
  asOf: Date,
  fullWeeks: number,
  notes?: WorkoutNoteSharing,
): RecentWorkoutSummary[] {
  const weeks = new Set(historyWeekIds(asOf, { fullWeeks, summaryWeeks: 0 }).full);
  return workouts
    .filter((w) => w.status === "completed" && weeks.has(sessionWeek(w)))
    .sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""))
    .map((w) => summarizeWorkout(w, exerciseTypes, notes));
}

/**
 * The planned sessions of `weekIds` that weren't done and whose day is over, skipped ones too, marked (D4: skipped is
 * not done), one short line each, oldest first: "2026-W45 Tue: Board session", "2026-W45 Thu: Hangboard (skipped)".
 * A session never done the last four times or more is told once, as a pattern ("Campus: not done the last 6 times it
 * was planned (Mon, Thu)"), in place of its single misses.
 */
export function missedSessionsAndPatterns(workouts: Workout[], weekIds: string[], asOf: Date, doneByImport: ReadonlySet<string>): { sessions: string[]; patterns: string[] } {
  const weeks = new Set(weekIds);
  const today = toUtcDayIndex(localIsoDate(asOf));
  const missed = workouts
    .map((w) => ({ w, outcome: w.status === "planned" && weeks.has(w.weekId) ? sessionOutcome(w, { today, doneByImport }) : undefined }))
    .filter((x) => x.outcome === "missed" || x.outcome === "skipped")
    .map((x) => ({ ...x, day: sessionDay(x.w) ?? Infinity }))
    .sort((a, b) => a.day - b.day || a.w.weekId.localeCompare(b.w.weekId));
  // As it was then: what came after the last of these weeks neither adds to a run nor ends it.
  const last = [...weekIds].sort().at(-1) ?? "";
  const upTo = workouts.filter((w) => (w.status === "completed" ? sessionWeek(w) : w.weekId) <= last);
  const inWindow = new Set(missed.map(({ w }) => sessionKey(w)));
  const patterns = neverDonePatterns(upTo, { today, doneByImport }).filter((p) => inWindow.has(p.key));
  const told = new Set<string | null>(patterns.map((p) => p.key));
  const sessions = missed
    .filter(({ w }) => !told.has(sessionKey(w)))
    .map(({ w, outcome }) => `${w.weekId}${w.dayOfWeek ? ` ${w.dayOfWeek.slice(0, 3)}` : ""}: ${w.notes?.trim() || "Session"}${outcome === "skipped" ? " (skipped)" : ""}`);
  return { sessions, patterns: patterns.map(describePattern) };
}

/** Completed workouts done in one of `weekIds` - "Analyze Past"'s own scoped window, full detail (not just names). */
export function buildWorkoutsInWeeks(
  workouts: Workout[],
  exerciseTypes: ExerciseTypeDef[],
  weekIds: string[],
  notes?: WorkoutNoteSharing,
): RecentWorkoutSummary[] {
  const targetSet = new Set(weekIds);
  return workouts
    .filter((w) => w.status === "completed" && targetSet.has(sessionWeek(w)))
    .map((w) => summarizeWorkout(w, exerciseTypes, notes));
}

/** Benchmarks recorded within `weekIds` - "Analyze Past"'s own scoped window. */
export function buildBenchmarksInWeeks(benchmarks: Benchmark[], weekIds: string[]): Benchmark[] {
  const targetSet = new Set(weekIds);
  return benchmarks.filter((b) => b.weekId && targetSet.has(b.weekId));
}

// --- Training blocks ---------------------------------------------------

export interface TrainingBlockSummary {
  name: string;
  phaseName: string;
  startWeekId: string;
  endWeekId: string;
  /** Only for a block that starts or ends mid-week: its exact first and last day. */
  startDate?: string;
  endDate?: string;
  /** Only when note sharing is on and the block has one. */
  notes?: string;
}

/** `weekIds`' first and last week, each pushed `BLOCK_WINDOW_MARGIN_WEEKS` further out - the "near the target weeks" window. */
function widenedWindow(weekIds: string[]): { start: string; end: string } {
  const sorted = [...weekIds].sort();
  let start = sorted[0];
  let end = sorted[sorted.length - 1];
  for (let i = 0; i < BLOCK_WINDOW_MARGIN_WEEKS; i++) {
    start = decrementWeekId(start);
    end = incrementWeekId(end);
  }
  return { start, end };
}

/**
 * `TrainingBlock`s covering `weekIds`, or within `BLOCK_WINDOW_MARGIN_WEEKS`
 * weeks either side of it - "covering or near the target weeks" per
 * on purpose, so a block that's about to end or about to start
 * still gives the AI useful context even without literally overlapping.
 * Returns `[]` for an empty `weekIds` (nothing to window around).
 */
export function buildTrainingBlockContext(
  blocks: TrainingBlock[],
  phaseDefs: PhaseDef[],
  weekIds: string[],
  includeNotes = false,
): TrainingBlockSummary[] {
  if (weekIds.length === 0) return [];
  const { start: windowStart, end: windowEnd } = widenedWindow(weekIds);
  const phaseName = (phaseId: string) => phaseDefs.find((p) => p.id === phaseId)?.name ?? "Unknown";
  return blocks
    .filter((b) => blockFirstWeekId(b) <= windowEnd && windowStart <= blockLastWeekId(b))
    .map((b) => ({
      name: b.name,
      phaseName: phaseName(b.phaseId),
      startWeekId: blockFirstWeekId(b),
      endWeekId: blockLastWeekId(b),
      ...(b.startDate !== weekMondayIso(blockFirstWeekId(b)) || b.endDate !== weekSundayIso(blockLastWeekId(b)) ? { startDate: b.startDate, endDate: b.endDate } : {}),
      ...(includeNotes && b.notes ? { notes: b.notes } : {}),
    }))
    .sort((a, b) => (a.startWeekId < b.startWeekId ? -1 : a.startWeekId > b.startWeekId ? 1 : 0));
}

/**
 * Week notes for the target weeks and the `BLOCK_WINDOW_MARGIN_WEEKS` either
 * side - the same "near the timeframe" window as blocks, so a note about
 * last week's tweaked elbow or next month's trip reaches the plan. Sorted
 * by week.
 */
export function buildWeekNoteContext(weekNotes: WeekNote[], weekIds: string[]): WeekNote[] {
  if (weekIds.length === 0) return [];
  const { start, end } = widenedWindow(weekIds);
  return weekNotes
    .filter((n) => n.weekId >= start && n.weekId <= end && n.text.trim())
    .map((n) => ({ weekId: n.weekId, text: n.text }))
    .sort((a, b) => (a.weekId < b.weekId ? -1 : a.weekId > b.weekId ? 1 : 0));
}

// --- Competitions --------------------------------------------------------

export interface GoalSummary {
  name: string;
  kind: GoalEvent["kind"];
  /** Start day. */
  date: string;
  /** Trips longer than a day. */
  endDate?: string;
  location?: string;
  /** Trip projects, e.g. "Big Boss 7C", "any 7B (flash)". */
  projects?: string[];
  daysAway: number;
}

/** A project as one readable line for the prompt. */
function projectLabel(p: NonNullable<GoalEvent["projects"]>[number]): string {
  if (p.name) return p.grade ? `${p.name} ${p.grade}` : p.name;
  return `any ${p.grade ?? "grade"}${p.flash ? " (flash)" : ""}`;
}

/**
 * Upcoming goals - competitions and outdoor trips, including one under way
 * - soonest first, capped at `limit`. Trips carry their dates, place and
 * projects so a plan can peak for the trip and train for its problems.
 */
export function buildGoalContext(goals: GoalEvent[], asOf: Date, limit = COMPETITION_LOOKAHEAD_LIMIT): GoalSummary[] {
  const asOfDay = toUtcDayIndex(asOf.toISOString());
  return goals
    .filter((g) => toUtcDayIndex(g.endDate && g.endDate > g.date ? g.endDate : g.date) >= asOfDay)
    .map((g): GoalSummary => ({
      name: g.name,
      kind: g.kind,
      date: g.date,
      ...(g.endDate && g.endDate > g.date ? { endDate: g.endDate } : {}),
      ...(g.location ? { location: g.location.name } : {}),
      ...(g.projects && g.projects.length > 0 ? { projects: g.projects.map(projectLabel) } : {}),
      daysAway: toUtcDayIndex(g.date) - asOfDay,
    }))
    .sort((a, b) => a.daysAway - b.daysAway)
    .slice(0, limit);
}

/** The user's Training model settings, so the prompt's readiness matches the app's. */
export interface ModelOptions {
  readiness?: ReadinessConfig;
  fatigueHalfLife?: number;
  /** Half-life and softening together; wins over `fatigueHalfLife`. */
  fatigueModel?: Partial<FatigueModel>;
  /** A test is due after this many weeks (Settings); default 6. */
  retestWeeks?: number;
  /** A shorter profile: fewer outdoor ascents. */
  compact?: boolean;
  /** How much recovery data and other training the prompt carries (Settings -> What the AI sees). */
  detail?: AIDetail;
}

// --- Readiness / daily metrics --------------------------------------------

export interface MetricTrendPoint {
  date: string;
  value: number;
}

export interface ReadinessSnapshot {
  score?: number;
  status: ReadinessStatus;
  confidence: string;
  advice: string;
  /** The 14-day trends are left out when the Recovery section carries the same readings. */
  sleepTrend?: MetricTrendPoint[];
  /** Hours asleep per night (Health Connect), next to the score - a different unit, so its own series. */
  sleepHoursTrend?: MetricTrendPoint[];
  hrvTrend?: MetricTrendPoint[];
  rhrTrend?: MetricTrendPoint[];
  bodyweightTrend?: MetricTrendPoint[];
}

/** The snapshot without its trends - for a prompt whose Recovery section already has them. */
export function withoutTrends({ score, status, confidence, advice }: ReadinessSnapshot): ReadinessSnapshot {
  return { score, status, confidence, advice };
}

function trendFor(
  dailyMetrics: DailyMetricEntry[],
  metricId: string,
  asOf: Date,
  days = METRIC_TREND_DAYS,
): MetricTrendPoint[] {
  const asOfDay = toUtcDayIndex(asOf.toISOString());
  return loggedMetrics(dailyMetrics)
    .filter((m) => m.metricId === metricId)
    .filter((m) => {
      const day = toUtcDayIndex(m.date);
      return day <= asOfDay && asOfDay - day < days;
    })
    .map((m) => ({ date: m.date, value: m.value }))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/**
 * The same readiness computation Home's hero renders (`computeReadiness`,
 * one source of truth - see `readiness.ts`'s own doc comment), plus trailing
 * 14-day sleep/HRV/RHR/bodyweight trends so the AI can see direction, not
 * just a single snapshot value.
 */
export function buildReadinessSnapshot(
  workouts: Workout[],
  allDailyMetrics: DailyMetricEntry[],
  asOf: Date,
  model: ModelOptions = {},
  /** The open pain for readiness - only passed when pain is shared with the AI. */
  pain?: { level: number; label: string },
): ReadinessSnapshot {
  const dailyMetrics = loggedMetrics(allDailyMetrics);
  const todayIso = localIsoDate(asOf);
  const fatigueDecay = computeFatigueDecay(workouts, asOf, model.fatigueModel ?? model.fatigueHalfLife);
  const acwr = calculateRollingAcwr(workouts, asOf);
  const hrvBaseline = computeHrvBaseline(dailyMetrics, asOf);
  const todaysMetric = (metricId: string): number | undefined =>
    dailyMetrics.find((m) => m.metricId === metricId && m.date === todayIso)?.value;
  const readiness = computeReadiness({
    fatigue: { fingers: fatigueDecay.fingers, arms: fatigueDecay.arms, core: fatigueDecay.core, systemic: fatigueDecay.systemic },
    acwr,
    sleep: todaysMetric("sleep-score"),
    sleepHours: todaysMetric("sleep-duration"),
    napHours: todaysMetric("nap-duration"),
    hrv: todaysMetric("hrv"),
    hrvBaseline,
    pain,
  }, model.readiness);
  return {
    score: readiness.score === undefined ? undefined : Math.round(readiness.score),
    status: readiness.status,
    confidence: readiness.confidence,
    advice: readiness.advice,
    sleepTrend: trendFor(dailyMetrics, "sleep-score", asOf),
    sleepHoursTrend: trendFor(dailyMetrics, "sleep-duration", asOf),
    hrvTrend: trendFor(dailyMetrics, "hrv", asOf),
    rhrTrend: trendFor(dailyMetrics, "rhr", asOf),
    bodyweightTrend: trendFor(dailyMetrics, BODYWEIGHT_METRIC_ID, asOf),
  };
}

// --- Pain logs / outdoor ascents ------------------------------------------

export interface PainIssueSummary {
  bodyPart: string;
  status: "open" | "resolved";
  since: string;
  until?: string;
  days: number;
  /** Latest check-in, 0-10. */
  now?: number;
  /** The check-ins' severities in order, e.g. "6 → 4 → 3" (the last few). */
  course?: string;
  trend?: string;
  feels?: string[];
  hurts?: string[];
  aggravatedBy?: string[];
  note?: string;
}

/** Resolved issues older than this aren't sent - a healed niggle from last year is noise. */
const PAIN_RESOLVED_DAYS = 90;

/**
 * Pain for the AI as issues, not raw entries: every open one, and those
 * resolved in the last 90 days - each with its dates, where it stands,
 * its course, what it feels like, when it hurts and what aggravates it.
 * Entries without issues (a source from before 3.33) are grouped first.
 */
export function buildPainIssueContext(painLogs: PainLog[], painIssues: PainIssue[] | undefined, asOf: Date, limit = PAIN_LOG_LIMIT): PainIssueSummary[] {
  const grouped = painIssues ? { issues: painIssues, logs: painLogs } : groupLogsIntoIssues(painLogs);
  const today = localIsoDate(asOf);
  return grouped.issues
    .filter((i) => !i.endDate || daysBetween(i.endDate, today) <= PAIN_RESOLVED_DAYS)
    .sort((a, b) => Number(!!a.endDate) - Number(!!b.endDate) || b.startDate.localeCompare(a.startDate))
    .slice(0, limit)
    .map((issue) => {
      const own = checkInsFor(issue.id, grouped.logs);
      const st = issueState(issue, grouped.logs, today);
      const latestWith = <K extends "kinds" | "timing">(k: K) => [...own].reverse().find((l) => l[k]?.length)?.[k];
      const note = [...own].reverse().find((l) => l.notes)?.notes ?? issue.notes;
      return {
        bodyPart: issue.bodyPart,
        status: issue.endDate ? "resolved" as const : "open" as const,
        since: issue.startDate,
        ...(issue.endDate ? { until: issue.endDate } : {}),
        days: st.durationDays + 1,
        ...(st.severity !== undefined ? { now: st.severity } : {}),
        ...(own.length > 1 ? { course: own.slice(-6).map((l) => l.severity).join(" → ") } : {}),
        ...(!issue.endDate ? { trend: STATUS_LABELS[st.status].toLowerCase() } : {}),
        ...(latestWith("kinds") ? { feels: latestWith("kinds")!.map((k) => KIND_LABELS[k].toLowerCase()) } : {}),
        ...(latestWith("timing") ? { hurts: latestWith("timing")!.map((t) => TIMING_LABELS[t].toLowerCase()) } : {}),
        ...(issue.watchCategories?.length ? { aggravatedBy: issue.watchCategories } : {}),
        ...(note ? { note } : {}),
      };
    });
}

export interface OutdoorAscentSummary {
  date: string;
  grade: string;
  style?: string;
  crag?: string;
}

/** Most recent `limit` outdoor ascents, newest first - a grade-history snapshot, not the full log. */
export function buildOutdoorAscentContext(ascents: OutdoorAscent[], limit = OUTDOOR_ASCENT_LIMIT): OutdoorAscentSummary[] {
  return [...ascents]
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .slice(0, limit)
    .map((a) => ({ date: a.date, grade: a.grade, style: a.style, crag: a.crag }));
}

export interface OutdoorSummary {
  total: number;
  /** The earliest ascent on record, "YYYY-MM". */
  since?: string;
  /** Ascents in the last 12 months by grade, hardest first. */
  last12Months: Record<string, number>;
  /** The hardest grade sent in each style, all time. */
  hardest: Record<string, { grade: string; date: string }>;
}

const STYLE_KEYS = ["onsight", "flash", "redpoint"] as const;
const rank = (grade: string) => parseFontGrade(normalizeGrade(grade)) ?? -1;

/** The grade picture of the outdoor log in one object: counts per grade lately, and the hardest per style. */
export function buildOutdoorSummary(ascents: OutdoorAscent[], asOf: Date): OutdoorSummary | undefined {
  if (ascents.length === 0) return undefined;
  const cutoff = new Date(asOf.getTime() - 365 * 86_400_000).toISOString().slice(0, 10);
  const recent = ascents.filter((a) => a.date.slice(0, 10) >= cutoff);
  const counts = new Map<string, number>();
  for (const a of recent) counts.set(normalizeGrade(a.grade) || a.grade, (counts.get(normalizeGrade(a.grade) || a.grade) ?? 0) + 1);
  const hardest: OutdoorSummary["hardest"] = {};
  for (const key of STYLE_KEYS) {
    const best = ascents.filter((a) => a.style?.toLowerCase().includes(key)).reduce<OutdoorAscent | undefined>((x, y) => (!x || rank(y.grade) > rank(x.grade) ? y : x), undefined);
    if (best && rank(best.grade) >= 0) hardest[key] = { grade: best.grade, date: best.date.slice(0, 10) };
  }
  return {
    total: ascents.length,
    since: [...ascents].map((a) => a.date).sort()[0].slice(0, 7),
    last12Months: Object.fromEntries([...counts].sort((a, b) => rank(b[0]) - rank(a[0]))),
    hardest,
  };
}

// --- Orchestrator ----------------------------------------------------------

export interface AIContextSource {
  exerciseTypes: ExerciseTypeDef[];
  analyticsCategories: AnalyticsCategory[];
  phaseDefs: PhaseDef[];
  workouts: Workout[];
  benchmarks: Benchmark[];
  trainingBlocks: TrainingBlock[];
  goals: GoalEvent[];
  dailyMetrics: DailyMetricEntry[];
  painLogs: PainLog[];
  /** Optional so callers from before pain issues keep compiling; trainingState has it. */
  painIssues?: PainIssue[];
  outdoorAscents: OutdoorAscent[];
  weekNotes: WeekNote[];
  /** The athlete's own value types - optional so callers from before them keep compiling. */
  valueDefs?: ValueDef[];
  /** The benchmark tests: with them, results are described by their conditions ("Edge depth 20 mm"). */
  benchmarkTypes?: BenchmarkTypeDef[];
  /** The places the athlete trains at (`lib/places`) - optional so callers from before them keep compiling. */
  places?: Place[];
  /** Runs, rides, walks and workouts imported from Strava/Garmin - optional so older callers keep compiling. */
  externalActivities?: ExternalActivity[];
  /** How those count as load (Settings -> Training model -> Other training). */
  externalLoadConfig?: ExternalLoadConfig;
  /** `workouts` plus the imported activities that count as load - what fatigue and the load ratio are computed from. */
  loadWorkouts?: Workout[];
  /** Planned sessions an imported activity took the place of: done, not missed. */
  doneByImportIds: ReadonlySet<string>;
  /** How long each exercise type takes you, for sessions logged without a length. */
  learnedDurations: LearnedDurations;
}

/** A place for a prompt: what the coach can use - never the coordinates. */
export interface PlaceSummary {
  name: string;
  kind: string;
  price?: string;
  hours?: string;
  notes?: string;
}

export function buildPlaceContext(places: readonly Place[] | undefined): PlaceSummary[] {
  return (places ?? []).map((p) => ({ name: p.name, kind: p.kind, ...(p.price ? { price: p.price } : {}), ...(p.hours ? { hours: p.hours } : {}), ...(p.notes ? { notes: p.notes } : {}) }));
}

/** A benchmark result for a prompt: the stored result, with the names its values lack. */
export type AIBenchmark = Omit<Benchmark, "values"> & {
  /** The other values it was recorded with ("Edge depth 20 mm"), named. */
  conditions?: string;
  /** Present when a lower result is the better one. */
  better?: "lower";
};

/** The results with their conditions spelled out (the ids in `values` mean nothing to a reader). */
export function describeBenchmarks(results: Benchmark[], types: BenchmarkTypeDef[] | undefined, defs: ValueDef[] | undefined): AIBenchmark[] {
  return results.map(({ values, ...b }) => {
    const type = types?.find((t) => t.id === b.typeId);
    if (!type) return b;
    const conditions = values ? otherValuesText({ ...b, values }, resolveFields(type, defs ?? [])) : "";
    return { ...b, ...(conditions ? { conditions } : {}), ...(type.direction === "lower" ? { better: "lower" as const } : {}) };
  });
}

/** How many of a test's latest results go into a prompt (the best of each set-up is added when it is older). */
const BENCHMARK_LATEST = 4;

/** A result for a prompt: what a reader needs, without ids. */
export interface AIBenchmarkLine {
  type: string;
  value: number;
  unit: string;
  /** "YYYY-MM-DD". */
  date: string;
  conditions?: string;
  notes?: string;
  better?: "lower";
  /** The best result of its set-up so far, when it isn't one of the latest. */
  best?: true;
}

/**
 * The results as the AI reads them: per test the latest few, plus the best
 * of each set-up (same conditions) - a grade history, not the log, so the
 * prompt stops growing with the years.
 */
export function condenseBenchmarks(results: Benchmark[], types: BenchmarkTypeDef[] | undefined, defs: ValueDef[] | undefined, latest = BENCHMARK_LATEST): AIBenchmarkLine[] {
  const described = describeBenchmarks(results, types, defs);
  const byType = new Map<string, AIBenchmark[]>();
  for (const b of described) byType.set(b.typeId, [...(byType.get(b.typeId) ?? []), b]);
  const picked = new Set<AIBenchmark>();
  const bests = new Set<AIBenchmark>();
  for (const list of byType.values()) {
    const sorted = [...list].sort((a, b) => a.date.localeCompare(b.date));
    for (const b of sorted.slice(-latest)) picked.add(b);
    const bySetup = new Map<string, AIBenchmark[]>();
    for (const b of sorted) bySetup.set(b.conditions ?? "", [...(bySetup.get(b.conditions ?? "") ?? []), b]);
    for (const group of bySetup.values()) {
      const best = group.reduce((x, y) => (y.better === "lower" ? y.value < x.value : y.value > x.value) ? y : x);
      if (!picked.has(best)) bests.add(best);
    }
  }
  return described
    .filter((b) => picked.has(b) || bests.has(b))
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((b) => ({
      type: b.type,
      value: b.value,
      unit: b.unit,
      date: b.date.slice(0, 10),
      ...(b.conditions ? { conditions: b.conditions } : {}),
      ...(b.notes?.trim() ? { notes: b.notes.trim().slice(0, 120) } : {}),
      ...(b.better ? { better: b.better } : {}),
      ...(bests.has(b) ? { best: true as const } : {}),
    }));
}

/**
 * A benchmark test as the AI is told about it: what it records, when it was
 * last done and whether it is due, and where it is already scheduled - so it
 * can plan the next one at a sensible time and not twice.
 */
export interface TestSummary {
  name: string;
  /** The result as "Added weight (kg)". */
  result: string;
  /** Everything it records, by the names the AI uses under "conditions" when scheduling it: any of these can be set beforehand, the rest is what the test finds. "usually" = the set-up fields results are compared by. */
  fields?: { name: string; unit?: string; options?: string[]; usuallySame?: true }[];
  better?: "lower";
  protocol?: string;
  last?: { date: string; value: string; conditions?: string };
  weeksSince?: number;
  /** Done before and not for the retest interval. */
  due: boolean;
  /** No result yet: optional, schedule it only if I ask for it. */
  neverDone?: true;
  /** Already planned, not yet done: where. */
  plannedIn?: { week: string; session?: string; day?: string }[];
}

/** The tests on offer for a prompt, with their status as of `asOf`. */
export function buildTestSummaries(source: AIContextSource, asOf: Date, retestWeeks = DEFAULT_RETEST_WEEKS): TestSummary[] {
  const defs = source.valueDefs ?? [];
  // A weigh-in is the Bodyweight metric, not a test: the AI is never offered one to schedule.
  const types = (source.benchmarkTypes ?? []).filter((t) => !isWeighInType(t, defs));
  if (types.length === 0) return [];
  const today = toUtcDayIndex(localIsoDate(asOf));
  const planned = plannedTestsByType(source.workouts, source.benchmarks, (w) => sessionOutcome(w, { today, doneByImport: source.doneByImportIds }) === "missed");
  return testStatuses(types, source.benchmarks, asOf, new Set(planned.keys()), retestWeeks).map(({ type, last, weeksSince, due, never }) => {
    const fields = resolveFields(type, defs);
    const primary = fields.find((f) => f.role === "result");
    const settable = fields.filter((f) => f.fixed === undefined).map((f) => ({
      name: f.label,
      ...(f.unit ? { unit: f.unit } : {}),
      ...(f.options.length ? { options: f.options } : {}),
      ...(f.role === "condition" ? { usuallySame: true as const } : {}),
    }));
    const lastDescribed = last ? describeBenchmarks([last], types, defs)[0] : undefined;
    return {
      name: type.name,
      result: `${primary?.label ?? "Result"}${primary?.unit || type.unit ? ` (${primary?.unit || type.unit})` : ""}`,
      ...(settable.length > 1 ? { fields: settable } : {}),
      ...(type.direction === "lower" ? { better: "lower" as const } : {}),
      ...(type.protocol ? { protocol: type.protocol.replace(/\s+/g, " ").slice(0, 240) } : {}),
      ...(lastDescribed ? { last: { date: lastDescribed.date.slice(0, 10), value: `${lastDescribed.value} ${lastDescribed.unit}`.trim(), ...(lastDescribed.conditions ? { conditions: lastDescribed.conditions } : {}) } } : {}),
      ...(weeksSince !== undefined ? { weeksSince } : {}),
      due,
      ...(never ? { neverDone: true as const } : {}),
      ...(planned.get(type.id) ? { plannedIn: planned.get(type.id) } : {}),
    };
  });
}

export interface AIContextProfile {
  exerciseModalities?: ExerciseModalitySummary[];
  /** Names only - see `buildArchivedExerciseNames`. */
  archivedExercises?: string[];
  analyticsCategories?: AnalyticsCategorySummary[];
  /** `customValuesReference` text - only when there are value types of the athlete's own. */
  customValues?: string;
  phases?: string[];
  /** Completed sessions in full: the history window's recent weeks, or (analyze) the chosen weeks. */
  recentWorkouts: RecentWorkoutSummary[];
  /** Planned sessions left undone in the same weeks as `recentWorkouts` (`missedSessionsAndPatterns`). */
  missedSessions?: string[];
  /** Sessions never done the last four times or more, told as a pattern instead (`missedSessionsAndPatterns`). */
  neverDoneSessions?: string[];
  /** One line per older week - not for analyze, which is scoped to its own weeks. */
  weeklyHistory?: WeekHistorySummary[];
  benchmarks: AIBenchmarkLine[];
  /** The tests that can be scheduled, with when each was last done (not for analyze). */
  tests?: TestSummary[];
  trainingBlocks?: TrainingBlockSummary[];
  goals?: GoalSummary[];
  /** Where I train, with what it costs, when it is open and what to know - when sharing it is on. */
  places?: PlaceSummary[];
  /** What else is on in the target weeks, from the phone calendar - only with the opt-in sharing switch (`buildCalendarContext`). */
  calendar?: { entries: CalendarEntry[]; more: number };
  readiness?: ReadinessSnapshot;
  /** Sleep, HRV, resting heart rate, Body Battery... at the chosen detail - only with "Readiness and daily metrics" on. */
  recovery?: RecoveryContext;
  /** Training that isn't climbing, at the chosen detail. */
  otherTraining?: OtherTrainingContext;
  /** What your own data says about your best sessions (needs "Readiness and daily metrics" on). */
  patterns?: string[];
  /** The last few weeks in plain lines. */
  weeklyReviews?: { week: string; lines: string[]; remark?: string }[];
  painIssues?: PainIssueSummary[];
  outdoorAscents?: OutdoorAscentSummary[];
  /** The grade picture of the whole outdoor log; the latest few are in `outdoorAscents`. */
  outdoorSummary?: OutdoorSummary;
  weekNotes?: WeekNote[];
}

/**
 * Builds the full condensed profile for one AI prompt, gated by `mode` and
 * `sharing`. Pure - the caller (`lib/ai/coachPrompt.ts`) owns the
 * surrounding prompt text (goal, framing, output instructions) and just
 * `JSON.stringify`s whichever fields of this profile it renders.
 *
 * `targetWeekIds` is the modal's own selected week range - required
 * (non-empty) for "generate"/"analyze" (both are always built from an
 * explicit range in the UI); omitted for "context", which has no range to
 * scope to, so training-block/competition windowing there uses the single
 * current week instead - the profile still surfaces the athlete's *current*
 * block/upcoming events rather than nothing.
 */
export function buildAIContextProfile(
  mode: AIPromptMode,
  source: AIContextSource,
  sharing: AISharingPreferences,
  asOf: Date,
  targetWeekIds: string[] = [],
  model: ModelOptions = {},
  history: AIHistoryWindow = DEFAULT_AI_HISTORY,
): AIContextProfile {
  // "Analyze Past" already scopes itself to the picked week range and
  // doesn't need the full exercise/phase catalog.
  const includeCatalog = mode !== "analyze";

  const noteSharing = workoutNoteSharing(sharing);
  const recentWorkouts =
    mode === "analyze"
      ? buildWorkoutsInWeeks(source.workouts, source.exerciseTypes, targetWeekIds, noteSharing)
      : buildRecentWorkouts(source.workouts, source.exerciseTypes, asOf, history.fullWeeks, noteSharing);

  const benchmarks =
    mode === "analyze" ? buildBenchmarksInWeeks(source.benchmarks, targetWeekIds) : source.benchmarks;

  const windowWeekIds = mode === "context" ? [getWeekId(asOf)] : targetWeekIds;
  // "Analyze Past" looks at what the body and the week were like then, not today.
  const lookAsOf = mode === "analyze" ? analysisAsOf(targetWeekIds, asOf) : asOf;

  const profile: AIContextProfile = { recentWorkouts, benchmarks: condenseBenchmarks(benchmarks, source.benchmarkTypes, source.valueDefs, mode === "analyze" ? Infinity : undefined) };
  const missed = missedSessionsAndPatterns(source.workouts, mode === "analyze" ? targetWeekIds : historyWeekIds(asOf, history).full, asOf, source.doneByImportIds);
  if (missed.sessions.length) profile.missedSessions = missed.sessions;
  if (missed.patterns.length) profile.neverDoneSessions = missed.patterns;

  if (mode !== "analyze") {
    const tests = buildTestSummaries(source, asOf, model.retestWeeks);
    if (tests.length) profile.tests = tests;
  }

  if (mode !== "analyze" && history.summaryWeeks > 0) {
    const phaseOf = sharing.trainingBlocks
      ? (weekId: string) => source.phaseDefs.find((p) => p.id === getDominantBlockForWeek(source.trainingBlocks, weekId)?.phaseId)?.name
      : undefined;
    profile.weeklyHistory = buildWeeklyHistory(source.workouts, source.exerciseTypes, source.analyticsCategories, historyWeekIds(asOf, history).summary, phaseOf, { missed: { doneByImport: source.doneByImportIds }, learned: source.learnedDurations });
  }

  if (includeCatalog) {
    profile.exerciseModalities = buildExerciseModalities(source.exerciseTypes);
    const archived = buildArchivedExerciseNames(source.exerciseTypes);
    if (archived.length) profile.archivedExercises = archived;
    profile.analyticsCategories = buildAnalyticsCategorySummaries(source.analyticsCategories);
    const customValues = customValuesReference(source.valueDefs ?? []);
    if (customValues) profile.customValues = customValues;
    profile.phases = source.phaseDefs.filter((p) => !p.archived).map((p) => p.name);
  }
  if (sharing.trainingBlocks) {
    profile.trainingBlocks = buildTrainingBlockContext(source.trainingBlocks, source.phaseDefs, windowWeekIds, sharing.notes);
  }
  if (sharing.competitions) {
    profile.goals = buildGoalContext(source.goals, asOf);
  }
  // "places" is a newer sharing switch - absent in older saved preferences means on.
  if (sharing.places !== false && source.places?.length) {
    profile.places = buildPlaceContext(source.places);
  }
  if (sharing.readinessMetrics) {
    profile.readiness = buildReadinessSnapshot(source.loadWorkouts ?? source.workouts, source.dailyMetrics, lookAsOf, model,
      sharing.painLogs ? painLevelOn(source.painIssues ?? [], source.painLogs, localIsoDate(lookAsOf)) : undefined);
  }
  {
    const detail = model.detail ?? DEFAULT_AI_DETAIL;
    const analyze = mode === "analyze";
    // Analyze: the target weeks only; the rest: the history window.
    const weeks = analyze ? Math.min(12, Math.max(1, targetWeekIds.length)) : Math.min(12, Math.max(1, history.fullWeeks + history.summaryWeeks));
    if (sharing.readinessMetrics) {
      const recovery = buildRecoveryContext(source.dailyMetrics, lookAsOf, detail.recovery, weeks, aiFields(detail));
      if (recovery) profile.recovery = recovery;
    }
    const otherOn = sharing.otherTraining !== false && !!source.externalActivities?.length;
    if (otherOn) {
      const other = buildOtherTrainingContext(source.externalActivities!, lookAsOf, detail.otherTraining, analyze ? { fullWeeks: weeks, summaryWeeks: 0 } : history, source.externalLoadConfig, aiFields(detail));
      if (other) profile.otherTraining = other;
    }
    if (sharing.patterns !== false) {
      // Patterns and reviews are made from health data too, so they use it only when it is shared.
      const metrics = sharing.readinessMetrics ? source.dailyMetrics : [];
      if (sharing.readinessMetrics && !analyze) {
        const report = predictBestSessions(source.workouts, new ReadingsModel(source.dailyMetrics), source.loadWorkouts ?? source.workouts, asOf);
        if (report.findings.length) profile.patterns = [`${report.sessions} sessions compared with the day before; findings are patterns, not proof of cause`, ...report.findings.slice(0, 3).map(describeFinding)];
      }
      const reviewInput = { workouts: source.workouts, activities: otherOn ? source.externalActivities! : [], dailyMetrics: metrics, loadConfig: source.externalLoadConfig, hrvDip: model.readiness?.hrvDip };
      const reviewed = analyze
        ? [...targetWeekIds].sort().slice(-MAX_ANALYZE_REVIEWS).map((id) => weeklyReview(id, reviewInput))
        : recentReviews(asOf, model.compact ? 2 : 4, reviewInput);
      const reviews = reviewed
        .filter((r) => r.lines.length > 1 || r.lines[0] !== "No training logged this week.")
        .map((r) => ({ week: r.weekId, lines: r.lines, ...(r.remark ? { remark: r.remark } : {}) }));
      if (reviews.length) profile.weeklyReviews = reviews;
    }
  }
  // One home for each reading: with the Recovery section there, the snapshot keeps the score only, and the weekly lines drop the
  // averages Recovery's weekly rows already give (HRV stays: its line also compares with your usual).
  if (profile.recovery) {
    if (profile.readiness) profile.readiness = withoutTrends(profile.readiness);
    if (profile.recovery.weekly && profile.weeklyReviews) {
      profile.weeklyReviews = profile.weeklyReviews.map((r) => ({ ...r, lines: r.lines.filter((l) => !REVIEW_LINES_IN_RECOVERY.test(l)) }));
    }
  }
  if (sharing.painLogs) {
    profile.painIssues = buildPainIssueContext(source.painLogs, source.painIssues, asOf);
  }
  if (sharing.outdoorAscents) {
    profile.outdoorAscents = buildOutdoorAscentContext(source.outdoorAscents, model.compact ? COMPACT_ASCENT_LIMIT : undefined);
    const outdoor = buildOutdoorSummary(source.outdoorAscents, lookAsOf);
    if (outdoor) profile.outdoorSummary = outdoor;
  }
  if (sharing.notes) {
    profile.weekNotes = buildWeekNoteContext(source.weekNotes, windowWeekIds);
  }
  return profile;
}
