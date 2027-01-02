import type { Workout, DailyMetricEntry, PainLog } from "../types";
import { workoutPlannedLoad, workoutActualLoad } from "./load";
import { getWeekId, getWeekDates, toUtcDayIndex } from "../dateUtils";
import { loggedMetrics } from "./metricValues";

/**
 * Pure, independently-testable load-management analytics.
 * Most of this module still operates on week-buckets (`Workout.weekId`/
 * `loadFactor`) - the app's data model is week-oriented (periodization,
 * templates, the Analytics.svelte charts), and most of these metrics
 * (adherence, ramp rate) are inherently week-over-week comparisons anyway.
 *
 * The load ratio (ACWR) is the one exception: every completed
 * workout always has a real `date`, so a week-bucketed ratio isn't actually
 * forced by the data model for that specific metric, and a bucketed ratio
 * makes ACWR unusable as a *daily* readiness input (it would spuriously
 * swing every Monday/Sunday). `calculateRollingAcwr`/`calculateRollingAcwrSeries`
 * below are the canonical daily EWMA (7-day acute / 28-day chronic) definition;
 * `calculateAcwrForWeeks` samples them at each week's end date rather than
 * keeping its own separate bucketed ratio calculation.
 */

// A commonly cited rule of thumb: a >10% week-over-week jump in load. It has
// little evidence behind it (see Impellizzeri et al. 2020 on load ratios); the
// app only uses it to mark a "load spike" week as context, never as a risk score.
export const RAMP_RATE_SPIKE_THRESHOLD = 0.1;

// A ratio above ~1.5 (this week well above your usual) - "well above usual" in
// the app. Gabbett 2016 called it high risk; later work (Impellizzeri et al.
// 2020) found no evidence for using the ratio that way, so the app doesn't.
export const ACWR_HIGH_RISK_RATIO = 1.5;

// The edges of "about usual" (0.8-1.3, Gabbett 2016's "sweet spot") - below is
// less than usual, ACWR_CAUTION_RATIO..ACWR_HIGH_RISK_RATIO "above usual". Used by the merged Rolling Load/ACWR panel
// to render the three status bands - tunable defaults, same
// precedent as RAMP_RATE_SPIKE_THRESHOLD/ACWR_HIGH_RISK_RATIO above.
export const ACWR_SWEET_SPOT_MIN = 0.8;
export const ACWR_CAUTION_RATIO = 1.3;

// 6+ consecutive days of training with no rest day is a simple, commonly
// used heuristic for overtraining/recovery risk. Tunable default.
export const CONSECUTIVE_TRAINING_DAY_THRESHOLD = 6;

/** Total `loadFactor` of completed workouts in a given week. */
export function calculateWeeklyLoad(workouts: Workout[], weekId: string): number {
  return workouts
    .filter((w) => w.status === "completed" && w.weekId === weekId)
    .reduce((sum, w) => sum + (w.loadFactor || 0), 0);
}

export interface RollingAcwrResult {
  /** This week: the acute EWMA of daily load (lambda 2/(acuteDays+1)) as a weekly amount (x acuteDays), as of `asOf`. */
  acuteLoad: number;
  /** Your usual week: the chronic EWMA (lambda 2/(chronicDays+1)) as a weekly amount, directly comparable to `acuteLoad`. */
  chronicLoad: number;
  /** acuteLoad / chronicLoad, undefined when chronicLoad is 0 (no baseline load to compare against, regardless of `sufficient`). */
  ratio: number | undefined;
  /** Calendar days from the earliest completed workout through `asOf`, inclusive. 0 if there are no completed workouts. */
  daysCovered: number;
  /**
   * True once `daysCovered >= chronicDays` - i.e. the chronic window is
   * actually backed by that many days of real history, not padded with
   * zeros. Before that, `chronicLoad` is understated and `ratio` reads
   * alarmingly high; callers must degrade (skip a penalty, label it
   * "building history") rather than present the ratio as fact - see
   * Independent of whether `ratio` itself is defined:
   * a long-inactive athlete can have `sufficient: true` (plenty of history)
   * and `ratio: undefined` (literally zero load in the current window).
   */
  sufficient: boolean;
  /**
   * How many of the weeks in the chronic window (acute-length blocks, the
   * latest ending on `asOf` - four 7-day weeks by default) have at least
   * one logged session.
   */
  activeWeeks: number;
  /** Why it isn't `sufficient`: too little history ("new"), or weeks without training in it ("break"). */
  insufficientReason?: "new" | "break";
}

/**
 * ACWR only means something when the 28-day baseline is real training.
 * After a break (or with sessions not logged), the chronic load is tiny,
 * the ratio explodes and readiness lost points for coming back. So a
 * baseline needs sessions in at least this many of the last four weeks -
 * one holiday week doesn't switch it off, a real break does.
 */
export const ACWR_MIN_ACTIVE_WEEKS = 3;
/** The same rule for any window: all but one of its weeks. */
function minActiveWeeks(blocks: number): number {
  return blocks === 4 ? ACWR_MIN_ACTIVE_WEEKS : Math.max(1, blocks - 1);
}

/**
 * How far back the load ratio looks. The exponentially weighted averages below start from zero this many days before
 * the day asked about: by then a day's weight in the 28-day average is (1 - 2/29)^90 = 0.2 %, so nothing older matters,
 * and the ratio is a function of a fixed window (the readiness model relies on that to reuse unchanged days).
 */
export const ACWR_LOOKBACK_DAYS = 90;

/**
 * The acute:chronic load ratio as of any day: this week against your usual week, each an exponentially weighted moving
 * average of daily load (EWMA, Williams et al. 2017, Br J Sports Med, doi:10.1136/bjsports-2016-096589), acute with
 * lambda 2/(7+1), chronic 2/(28+1). Recent days count most and nothing drops off a cliff on day 8 or day 29, which made
 * the old rolling-sum ratio jump whenever one long session entered or left a window (on real data the week-to-week
 * jump fell from 0.75 to 0.53). It also avoids the rolling version's mathematical coupling (Lolli et al. 2019).
 *
 * What it is and isn't: context - "more than you are used to" - not an injury predictor; the evidence for steering
 * training by this ratio is weak (Impellizzeri et al. 2020, doi:10.1123/ijspp.2019-0864). `acuteLoad` and
 * `chronicLoad` are the two averages as weekly amounts (x 7), so they read like a week's load.
 *
 * Works in UTC calendar-day indices (`toUtcDayIndex`), not millisecond arithmetic on local dates, which drift across DST.
 */
export function calculateRollingAcwr(
  workouts: Workout[],
  asOf: Date,
  { acuteDays = 7, chronicDays = 28 }: { acuteDays?: number; chronicDays?: number } = {},
): RollingAcwrResult {
  const completed = workouts.filter((w) => w.status === "completed" && w.date);
  if (completed.length === 0) {
    return { acuteLoad: 0, chronicLoad: 0, ratio: undefined, daysCovered: 0, sufficient: false, activeWeeks: 0, insufficientReason: "new" };
  }

  const asOfDay = toUtcDayIndex(asOf.toISOString());
  const loadByDay = new Map<number, number>();
  let earliestDay = Infinity;
  for (const w of completed) {
    const day = toUtcDayIndex(w.date!);
    if (day < earliestDay) earliestDay = day;
    if (day > asOfDay || asOfDay - day >= ACWR_LOOKBACK_DAYS) continue;
    loadByDay.set(day, (loadByDay.get(day) ?? 0) + (w.loadFactor || 0));
  }

  const la = 2 / (acuteDays + 1);
  const lc = 2 / (chronicDays + 1);
  let acute = 0;
  let chronic = 0;
  for (let d = asOfDay - ACWR_LOOKBACK_DAYS + 1; d <= asOfDay; d++) {
    const load = loadByDay.get(d) ?? 0;
    acute = la * load + (1 - la) * acute;
    chronic = lc * load + (1 - lc) * chronic;
  }
  const acuteLoad = acute * acuteDays;
  const chronicLoad = chronic * acuteDays;
  // Below a thousandth of a point the usual week is nothing: no ratio, as with no load at all.
  const ratio = chronicLoad > 1e-3 ? acuteLoad / chronicLoad : undefined;
  const daysCovered = earliestDay > asOfDay ? 0 : asOfDay - earliestDay + 1;
  const blocks = Math.ceil(chronicDays / acuteDays);
  let activeWeeks = 0;
  for (let week = 0; week < blocks; week++) {
    const end = asOfDay - week * acuteDays;
    for (let d = end - acuteDays + 1; d <= end; d++) {
      if (loadByDay.has(d)) {
        activeWeeks++;
        break;
      }
    }
  }
  const enoughHistory = daysCovered >= chronicDays;
  const sufficient = enoughHistory && activeWeeks >= minActiveWeeks(blocks);
  return {
    acuteLoad,
    chronicLoad,
    ratio,
    daysCovered,
    sufficient,
    activeWeeks,
    ...(sufficient ? {} : { insufficientReason: enoughHistory ? ("break" as const) : ("new" as const) }),
  };
}

export interface RollingAcwrPoint extends RollingAcwrResult {
  /** ISO datetime of the sample point (the `asOf` passed in), for chart x-axes and week-end lookups. */
  date: string;
}

/** `calculateRollingAcwr` sampled at each of `sampleDates` - one code path so a chart and a same-day readiness score can never disagree. */
export function calculateRollingAcwrSeries(workouts: Workout[], sampleDates: Date[]): RollingAcwrPoint[] {
  return sampleDates.map((asOf) => ({ date: asOf.toISOString(), ...calculateRollingAcwr(workouts, asOf) }));
}

/** `calculateRollingAcwr` sampled at `weekId`'s UTC end date (Sunday), or zeroed fields for a malformed id rather than a nondeterministic "now" fallback. */
function rollingAcwrAtWeekEnd(workouts: Workout[], weekId: string): RollingAcwrResult {
  const dates = getWeekDates(weekId);
  if (!dates) return { acuteLoad: 0, chronicLoad: 0, ratio: undefined, daysCovered: 0, sufficient: false, activeWeeks: 0, insufficientReason: "new" };
  return calculateRollingAcwr(workouts, dates.end);
}

export interface AcwrResult {
  weekId: string;
  /** This week's load (EWMA, as a weekly amount) as of this week's end date - see `calculateRollingAcwr`. Not a week-bucket total. */
  acuteLoad: number;
  /** Your usual week (28-day EWMA, as a weekly amount) as of this week's end date. */
  chronicLoad: number;
  /** acuteLoad / chronicLoad, undefined when chronicLoad is 0. */
  ratio: number | undefined;
  /** Whether the rolling window above is backed by enough history to trust - see `RollingAcwrResult.sufficient`. */
  sufficient: boolean;
  /** Why not, when it isn't - see `RollingAcwrResult.insufficientReason`. */
  insufficientReason?: "new" | "break";
  /** Week-over-week % change in this week's *bucketed* completed load vs the previous week - a deliberately different, still week-bucketed metric from the rolling ratio above - a different metric from ACWR, not a bucketed version of it. 0 if there's no previous week or it had no load. */
  rampRate: number;
  /** rampRate exceeds RAMP_RATE_SPIKE_THRESHOLD. */
  spike: boolean;
}

/**
 * Computes the rolling ACWR ratio (sampled at each week's end date) plus
 * week-over-week ramp-rate for every week in `orderedWeekIds` (must be in
 * chronological order - ramp-rate looks backward from each entry's position
 * in this array, not by parsing the week id itself).
 */
export function calculateAcwrForWeeks(workouts: Workout[], orderedWeekIds: string[]): AcwrResult[] {
  return orderedWeekIds.map((weekId, i) => {
    const rolling = rollingAcwrAtWeekEnd(workouts, weekId);

    const weeklyLoad = calculateWeeklyLoad(workouts, weekId);
    const prevWeekId = i > 0 ? orderedWeekIds[i - 1] : undefined;
    const prevLoad = prevWeekId !== undefined ? calculateWeeklyLoad(workouts, prevWeekId) : undefined;
    const rampRate = prevLoad ? (weeklyLoad - prevLoad) / prevLoad : 0;

    return {
      weekId,
      acuteLoad: rolling.acuteLoad,
      chronicLoad: rolling.chronicLoad,
      ratio: rolling.ratio,
      sufficient: rolling.sufficient,
      ...(rolling.insufficientReason ? { insufficientReason: rolling.insufficientReason } : {}),
      rampRate,
      spike: rampRate > RAMP_RATE_SPIKE_THRESHOLD,
    };
  });
}

/**
 * `calculateAcwrForWeeks` for chart columns that may span several weeks
 * (the year view's months - see `range.ts`). The rolling ratio is sampled
 * at each column's last day; ramp rate compares each column's completed
 * load with the column before it. `id` becomes the result's `weekId`, so
 * existing consumers key it the same way they key the columns.
 */
export function calculateAcwrForBuckets(
  workouts: Workout[],
  buckets: { id: string; weekIds: string[]; startDay?: number; endDay: number }[],
  /**
   * Today's day index. A column still running is read as of today, not its last day - read at Sunday, this week's
   * ratio decayed through days that haven't happened and came out "low". Its load change is left out (a part of a
   * week against a whole one reads as a drop), and a column that hasn't started has no ratio at all.
   */
  todayDay?: number,
): AcwrResult[] {
  const loads = buckets.map((b) => b.weekIds.reduce((sum, weekId) => sum + calculateWeeklyLoad(workouts, weekId), 0));
  return buckets.map((b, i) => {
    if (todayDay !== undefined && b.startDay !== undefined && b.startDay > todayDay) {
      return { weekId: b.id, acuteLoad: 0, chronicLoad: 0, ratio: undefined, sufficient: false, rampRate: 0, spike: false };
    }
    const running = todayDay !== undefined && b.endDay > todayDay;
    const rolling = calculateRollingAcwr(workouts, new Date((running ? todayDay! : b.endDay) * 86400000));
    const prevLoad = i > 0 ? loads[i - 1] : undefined;
    const rampRate = prevLoad && !running ? (loads[i] - prevLoad) / prevLoad : 0;
    return {
      weekId: b.id,
      acuteLoad: rolling.acuteLoad,
      chronicLoad: rolling.chronicLoad,
      ratio: rolling.ratio,
      sufficient: rolling.sufficient,
      ...(rolling.insufficientReason ? { insufficientReason: rolling.insufficientReason } : {}),
      rampRate,
      spike: rampRate > RAMP_RATE_SPIKE_THRESHOLD,
    };
  });
}

export interface AdherenceResult {
  workoutId: string;
  weekId: string;
  totalSlots: number;
  loggedSlots: number;
  /** loggedSlots / totalSlots, 0 if there are no slots. */
  completionRate: number;
  plannedLoad: number;
  actualLoad: number;
  /** actualLoad - plannedLoad. */
  loadVariance: number;
}

/** Diffs a single workout's `prescribed` vs `logged` exercise slots. */
export function calculateWorkoutAdherence(workout: Workout): AdherenceResult {
  const totalSlots = workout.exercises.length;
  const loggedSlots = workout.exercises.filter((e) => e.logged !== undefined).length;
  const plannedLoad = workoutPlannedLoad(workout.exercises, workout.groups);
  const actualLoad = workoutActualLoad(workout.exercises, workout.groups);

  return {
    workoutId: workout.id,
    weekId: workout.weekId,
    totalSlots,
    loggedSlots,
    completionRate: totalSlots > 0 ? loggedSlots / totalSlots : 0,
    plannedLoad,
    actualLoad,
    loadVariance: actualLoad - plannedLoad,
  };
}

export interface WeeklyAdherence {
  weekId: string;
  completionRate: number;
  plannedLoad: number;
  actualLoad: number;
  loadVariance: number;
}

/** Aggregates `calculateWorkoutAdherence` across every completed workout in a week. */
export function calculateWeeklyAdherence(workouts: Workout[], weekId: string): WeeklyAdherence {
  const results = workouts
    .filter((w) => w.weekId === weekId && w.status === "completed")
    .map(calculateWorkoutAdherence);

  const totalSlots = results.reduce((sum, r) => sum + r.totalSlots, 0);
  const loggedSlots = results.reduce((sum, r) => sum + r.loggedSlots, 0);
  const plannedLoad = results.reduce((sum, r) => sum + r.plannedLoad, 0);
  const actualLoad = results.reduce((sum, r) => sum + r.actualLoad, 0);

  return {
    weekId,
    completionRate: totalSlots > 0 ? loggedSlots / totalSlots : 0,
    plannedLoad,
    actualLoad,
    loadVariance: actualLoad - plannedLoad,
  };
}

export interface RecoveryWarning {
  /** The week id (readiness-decline warnings) or the last date of the streak (consecutive-day warnings) this warning is anchored to. */
  date: string;
  reason: string;
}

function isNextCalendarDay(a: string, b: string): boolean {
  return new Date(b).getTime() - new Date(a).getTime() === 24 * 60 * 60 * 1000;
}

/** Flags runs of `thresholdDays`-or-more consecutive completed-workout calendar days with no rest day. */
export function findConsecutiveTrainingDayWarnings(
  workouts: Workout[],
  thresholdDays = CONSECUTIVE_TRAINING_DAY_THRESHOLD,
): RecoveryWarning[] {
  const dates = Array.from(
    new Set(
      workouts
        .filter((w) => w.status === "completed" && w.date)
        .map((w) => w.date!.split("T")[0]),
    ),
  ).sort();

  const warnings: RecoveryWarning[] = [];
  let streakStart = 0;
  for (let i = 1; i <= dates.length; i++) {
    const continuesStreak = i < dates.length && isNextCalendarDay(dates[i - 1], dates[i]);
    if (!continuesStreak) {
      const streakLength = i - streakStart;
      if (streakLength >= thresholdDays) {
        warnings.push({
          date: dates[i - 1],
          reason: `${streakLength} consecutive training days without a rest day`,
        });
      }
      streakStart = i;
    }
  }
  return warnings;
}

function averageMetricByWeek(entries: DailyMetricEntry[], metricId: string): Map<string, number> {
  const valuesByWeek = new Map<string, number[]>();
  // Zero entries are "not measured" (`isLoggedMetricValue`) - averaging them
  // in would make a week without a tracker look like a collapse in sleep/HRV.
  loggedMetrics(entries)
    .filter((e) => e.metricId === metricId)
    .forEach((e) => {
      const weekId = getWeekId(new Date(e.date));
      if (!valuesByWeek.has(weekId)) valuesByWeek.set(weekId, []);
      valuesByWeek.get(weekId)!.push(e.value);
    });

  const averages = new Map<string, number>();
  valuesByWeek.forEach((values, weekId) => {
    averages.set(weekId, values.reduce((a, b) => a + b, 0) / values.length);
  });
  return averages;
}

/**
 * Flags weeks where load spiked (per `calculateAcwrForWeeks`) while
 * readiness (sleep score / HRV down, or resting HR up, week-over-week)
 * declined - a combination commonly used as a signal that recovery is
 * being skipped - plus any run of consecutive training days with no rest.
 */
export function findRecoveryWarnings(
  workouts: Workout[],
  dailyMetrics: DailyMetricEntry[],
  orderedWeekIds: string[],
  restDays = CONSECUTIVE_TRAINING_DAY_THRESHOLD,
): RecoveryWarning[] {
  const warnings = findConsecutiveTrainingDayWarnings(workouts, restDays);

  const acwr = calculateAcwrForWeeks(workouts, orderedWeekIds);
  const sleepByWeek = averageMetricByWeek(dailyMetrics, "sleep-score");
  const hrvByWeek = averageMetricByWeek(dailyMetrics, "hrv");
  const rhrByWeek = averageMetricByWeek(dailyMetrics, "rhr");

  acwr.forEach((week, i) => {
    if (!week.spike || i === 0) return;
    const prevWeekId = orderedWeekIds[i - 1];

    const sleepNow = sleepByWeek.get(week.weekId);
    const sleepPrev = sleepByWeek.get(prevWeekId);
    const hrvNow = hrvByWeek.get(week.weekId);
    const hrvPrev = hrvByWeek.get(prevWeekId);
    const rhrNow = rhrByWeek.get(week.weekId);
    const rhrPrev = rhrByWeek.get(prevWeekId);

    const sleepDeclined = sleepNow !== undefined && sleepPrev !== undefined && sleepNow < sleepPrev;
    const hrvDeclined = hrvNow !== undefined && hrvPrev !== undefined && hrvNow < hrvPrev;
    const rhrRose = rhrNow !== undefined && rhrPrev !== undefined && rhrNow > rhrPrev;

    if (sleepDeclined || hrvDeclined || rhrRose) {
      const signals = [
        sleepDeclined && "sleep score down",
        hrvDeclined && "HRV down",
        rhrRose && "resting HR up",
      ].filter(Boolean);
      warnings.push({
        date: week.weekId,
        reason: `Load spiked ${Math.round(week.rampRate * 100)}% week-over-week while readiness declined (${signals.join(", ")})`,
      });
    }
  });

  return warnings;
}

export interface PainLoadCorrelation {
  painLogId: string;
  date: string;
  weekId: string;
  severity: number;
  bodyPart: string;
  /** True if this log's week (or the week before it) had a load spike or a high-risk ACWR ratio. */
  loadSpikeNearby: boolean;
}

/** Correlates logged pain/discomfort entries against nearby ACWR load spikes. */
export function correlatePainWithLoadSpikes(
  painLogs: PainLog[],
  acwr: AcwrResult[],
  highRiskRatio = ACWR_HIGH_RISK_RATIO,
): PainLoadCorrelation[] {
  const indexByWeek = new Map(acwr.map((a, i) => [a.weekId, i]));

  return painLogs.map((log) => {
    const i = indexByWeek.get(log.weekId);
    const week = i !== undefined ? acwr[i] : undefined;
    const prevWeek = i !== undefined && i > 0 ? acwr[i - 1] : undefined;

    // The high-ratio check additionally requires `sufficient` - an inflated
    // ratio from an understated chronic baseline (early history) isn't a
    // real signal, same reasoning as readiness's penalty skip. `spike` (rampRate-based) is unaffected - it's a distinct,
    // always-week-bucketed metric.
    const loadSpikeNearby = !!(
      week?.spike ||
      prevWeek?.spike ||
      (week && week.sufficient && week.ratio !== undefined && week.ratio > highRiskRatio)
    );

    return {
      painLogId: log.id,
      date: log.date,
      weekId: log.weekId,
      severity: log.severity,
      bodyPart: log.bodyPart,
      loadSpikeNearby,
    };
  });
}

export interface AcwrBlockSession {
  name: string;
  /** ISO date of the session. */
  date: string;
  load: number;
}

/** One 7-day block of the ACWR window, newest first - "the last 7 days", "7-13 days ago"... */
export interface AcwrBlock {
  /** 0 = the acute block (ending on `asOf`). */
  index: number;
  /** First and last calendar day of the block, as ISO dates (YYYY-MM-DD). */
  from: string;
  to: string;
  load: number;
  sessions: AcwrBlockSession[];
}

export interface AcwrBreakdown extends RollingAcwrResult {
  /** The acute block first, then the older ones - the same windows `calculateRollingAcwr` sums. */
  blocks: AcwrBlock[];
}

const DAY_MS = 86_400_000;

/**
 * What an ACWR number is made of: the same windows `calculateRollingAcwr`
 * uses, split into 7-day blocks with the sessions (and their load) in each,
 * so "acute 2870 vs chronic 1850" can be traced to the weeks behind it.
 */
export function calculateAcwrBreakdown(
  workouts: Workout[],
  asOf: Date,
  { acuteDays = 7, chronicDays = 28 }: { acuteDays?: number; chronicDays?: number } = {},
): AcwrBreakdown {
  const base = calculateRollingAcwr(workouts, asOf, { acuteDays, chronicDays });
  const asOfDay = toUtcDayIndex(asOf.toISOString());
  const completed = workouts.filter((w) => w.status === "completed" && w.date);
  const blocks: AcwrBlock[] = [];
  const iso = (dayIndex: number) => new Date(dayIndex * DAY_MS).toISOString().slice(0, 10);
  for (let i = 0; i < Math.ceil(chronicDays / acuteDays); i++) {
    const to = asOfDay - i * acuteDays;
    const from = to - acuteDays + 1;
    const sessions = completed
      .filter((w) => {
        const d = toUtcDayIndex(w.date!);
        return d >= from && d <= to;
      })
      .sort((a, b) => a.date!.localeCompare(b.date!))
      .map((w) => ({ name: w.notes || "Session", date: w.date!, load: w.loadFactor || 0 }));
    blocks.push({ index: i, from: iso(from), to: iso(to), load: sessions.reduce((s, x) => s + x.load, 0), sessions });
  }
  return { ...base, blocks };
}
