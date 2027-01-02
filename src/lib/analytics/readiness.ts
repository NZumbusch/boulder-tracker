import { inSentence } from "../pain/issues";
import type { Workout, DailyMetricEntry } from "../types";
import { toUtcDayIndex } from "../dateUtils";
import { formatDay } from "../format";
import { loggedMetrics } from "./metricValues";
import { ACWR_HIGH_RISK_RATIO, type RollingAcwrResult } from "./loadAnalytics";
import { EXTERNAL_WORKOUT_PREFIX } from "../activity/externalLoad";

/**
 * Pure, independently-testable readiness/fatigue engine. Home's readiness hero and fatigue bars, and later the Analytics
 * fatigue panel, all render values computed here rather than each deriving
 * their own - one source of truth, so they can never disagree.
 */

const FATIGUE_AXES = ["fingers", "arms", "core", "systemic"] as const;
type FatigueAxis = (typeof FATIGUE_AXES)[number];

export interface FatigueCoverage {
  /** Completed workouts considered (whatever `workouts` array was passed in - see the function doc). */
  total: number;
  fingers: number;
  arms: number;
  core: number;
  systemic: number;
}

export interface FatigueDecayResult {
  fingers: number | undefined;
  arms: number | undefined;
  core: number | undefined;
  systemic: number | undefined;
  coverage: FatigueCoverage;
}

/**
 * How accumulated fatigue is turned into a 0-10 reading (Settings ->
 * Training model -> Fatigue).
 *
 * `halfLifeDays` - every session's rating halves over this many days.
 * `stacking` - how sessions combine. "capacity" (the default): a session
 * uses up its rating's share of the capacity that is still free, so two
 * medium sessions (5 + 5) read 7.5, not 10, a lone session reads exactly
 * its rating, and the reading only approaches 10 as sessions pile up -
 * a ceiling that eases in rather than a cliff, as with any fatigue that
 * can't exceed "can't do more". "sum": ratings simply add (the earlier
 * behaviour), which `soften` / `softKnee` then act on.
 * `soften` / `softKnee` - (sum only) stacked sessions add up, and without softening
 * the sum is simply capped at 10. With it, readings up to `softKnee` are
 * left exactly as they are and everything above bends smoothly towards 10
 * (a hard session on its own reads about what it was rated; a third hard
 * day in a row no longer slams into the ceiling).
 */
export interface FatigueModel {
  halfLifeDays: number;
  /**
   * Fingers' own half-life (days); absent = `halfLifeDays`. Longer by default: finger load is largely tendon and pulley
   * load, and tendon collagen turnover after loading peaks at about a day and stays raised for about 3 (Miller et al.
   * 2005, doi:10.1113/jphysiol.2005.093690; Magnusson et al. 2010, doi:10.1038/nrrheum.2010.43) - slower than the
   * general tiredness the other areas track. Indirect evidence (patellar tendon, not finger pulleys), hence a setting.
   */
  fingerHalfLifeDays?: number;
  soften: boolean;
  softKnee: number;
  stacking: "capacity" | "sum";
}

export const DEFAULT_FATIGUE_MODEL: FatigueModel = { halfLifeDays: 3, fingerHalfLifeDays: 4, soften: false, softKnee: 6, stacking: "capacity" };
export const FATIGUE_MAX = 10;

/** A decayed sum mapped onto 0-10: capped, or with the soft knee above. */
export function fatigueReading(sum: number, model: Pick<FatigueModel, "soften" | "softKnee"> = DEFAULT_FATIGUE_MODEL): number {
  if (sum <= 0) return 0;
  if (!model.soften) return Math.min(FATIGUE_MAX, sum);
  const knee = Math.min(FATIGUE_MAX - 0.5, Math.max(0, model.softKnee));
  if (sum <= knee) return sum;
  const room = FATIGUE_MAX - knee;
  return knee + room * Math.tanh((sum - knee) / room);
}

/**
 * Accumulated fatigue per axis, now. Each session's rating is what that
 * session *added*; it fades by half every `halfLifeDays`, and the faded
 * ratings add up - so rest days bring the reading down, and back-to-back
 * sessions stack. The sum becomes a 0-10 reading through `fatigueReading`.
 *
 * A workout with no value for an axis (arms is the common case for any
 * workout logged before its slider existed) adds nothing to that axis. An
 * axis with zero workouts carrying it anywhere in `workouts` comes back
 * `undefined`, not 0 - "never rated" is not "fresh".
 *
 * `coverage` reports, out of your own sessions passed in, how many carried
 * each axis - callers use this for a coverage note (e.g. "arms: 4 of 27
 * sessions"). Imported activities (`ext:` ids) count toward fatigue but not
 * here: they are never rated by hand, so "43 of 374" read as if you had
 * skipped rating 330 sessions. A plain number for `model` is the half-life, with the
 * default softening.
 */
export function computeFatigueDecay(workouts: Workout[], asOf: Date, model: number | Partial<FatigueModel> = DEFAULT_FATIGUE_MODEL): FatigueDecayResult {
  // A plain number is one half-life for every area (as before the fingers had their own).
  const m: FatigueModel = typeof model === "number"
    ? { ...DEFAULT_FATIGUE_MODEL, halfLifeDays: model, fingerHalfLifeDays: undefined }
    : { ...DEFAULT_FATIGUE_MODEL, ...model };
  const halfLife = (axis: FatigueAxis) => (axis === "fingers" ? m.fingerHalfLifeDays ?? m.halfLifeDays : m.halfLifeDays);
  const completed = workouts.filter((w) => w.status === "completed" && w.date);
  const asOfDay = toUtcDayIndex(asOf.toISOString());

  const own = (w: Workout) => !w.id.startsWith(EXTERNAL_WORKOUT_PREFIX);
  const coverage: FatigueCoverage = { total: completed.filter(own).length, fingers: 0, arms: 0, core: 0, systemic: 0 };
  /** Values seen per axis, imported ones included: an axis with none has no reading. */
  const seen: Record<FatigueAxis, number> = { fingers: 0, arms: 0, core: 0, systemic: 0 };
  const sum: Record<FatigueAxis, number> = { fingers: 0, arms: 0, core: 0, systemic: 0 };
  /** Capacity not yet used on each axis, 0-1: every session leaves (1 - its share) of what was free. */
  const free: Record<FatigueAxis, number> = { fingers: 1, arms: 1, core: 1, systemic: 1 };

  for (const w of completed) {
    const daysAgo = Math.max(0, asOfDay - toUtcDayIndex(w.date!));
    for (const axis of FATIGUE_AXES) {
      const value = w[axis];
      if (value === undefined) continue;
      const weight = Math.pow(0.5, daysAgo / halfLife(axis));
      seen[axis]++;
      if (own(w)) coverage[axis]++;
      sum[axis] += weight * value;
      free[axis] *= 1 - Math.min(1, Math.max(0, (weight * value) / FATIGUE_MAX));
    }
  }

  const axisValue = (axis: FatigueAxis): number | undefined =>
    seen[axis] === 0 ? undefined : m.stacking === "sum" ? fatigueReading(sum[axis], m) : FATIGUE_MAX * (1 - free[axis]);

  return {
    fingers: axisValue("fingers"),
    arms: axisValue("arms"),
    core: axisValue("core"),
    systemic: axisValue("systemic"),
    coverage,
  };
}

/**
 * Average of the `hrv` `DailyMetricEntry` values over the trailing `days`
 * window ending at `asOf` (inclusive of both ends), or `undefined` if none
 * were logged in that window - readiness treats "no baseline yet" as a
 * missing input, not a 0. Zero entries are not readings (`isLoggedMetricValue`)
 * and are skipped, so a week without a tracker leaves the baseline alone.
 *
 * After a break - fewer than `HRV_BREAK_MIN_READINGS` in the window - the
 * baseline is the last `days` readings instead, from at most a year back:
 * otherwise the first reading back is its own baseline, every day reads
 * "±0 %", and a real dip never costs readiness anything.
 */
export const HRV_BREAK_MIN_READINGS = 3;
export function computeHrvBaseline(dailyMetrics: DailyMetricEntry[], asOf: Date, days = 14): number | undefined {
  return hrvBaselineAt(hrvReadings(dailyMetrics), toUtcDayIndex(asOf.toISOString()), days);
}

/** The real HRV readings as (day, value), oldest first - built once by a caller that asks for many days' baselines (the recovery chart). */
export function hrvReadings(dailyMetrics: DailyMetricEntry[]): { day: number; value: number }[] {
  return loggedMetrics(dailyMetrics)
    .filter((m) => m.metricId === "hrv")
    .map((m) => ({ day: toUtcDayIndex(m.date), value: m.value }))
    .sort((a, b) => a.day - b.day);
}

/** `computeHrvBaseline` for one day, from `hrvReadings`' output: a binary search instead of reading every entry again. */
export function hrvBaselineAt(readings: { day: number; value: number }[], asOfDay: number, days = 14): number | undefined {
  // The readings up to and including the day (the sort is by day, so they are a prefix).
  let lo = 0;
  let hi = readings.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (readings[mid].day <= asOfDay) lo = mid + 1;
    else hi = mid;
  }
  const upTo = lo;
  // ...and within a year of it.
  let from = upTo;
  while (from > 0 && asOfDay - readings[from - 1].day < 365) from--;
  const inYear = readings.slice(from, upTo);
  let values = inYear.filter((r) => asOfDay - r.day < days).map((r) => r.value);
  if (values.length < HRV_BREAK_MIN_READINGS) values = inYear.slice(-days).map((r) => r.value);
  if (values.length === 0) return undefined;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export type ReadinessStatus = "good" | "caution" | "risk" | "neutral";

export interface ReadinessInputs {
  fatigue: { fingers?: number; arms?: number; core?: number; systemic?: number };
  acwr: RollingAcwrResult;
  /** Today's `sleep-score` DailyMetricEntry value, assumed 0-100 ("pts") - see SLEEP_SCORE_LOW_THRESHOLD's doc comment for why that range is this stage's own assumption. */
  sleep?: number;
  /**
   * Hours asleep last night (`sleep-duration`, from Health Connect). Only
   * used when there's no sleep score for the day - the score, where a
   * wearable gives one, already weighs duration and quality.
   */
  sleepHours?: number;
  /**
   * Hours of naps today (`nap-duration`). A boost on top of `sleepHours`:
   * a nap between two sessions lifts readiness for the second. Only with a
   * night to add to, and not when there's a sleep score.
   */
  napHours?: number;
  /** Today's `hrv` DailyMetricEntry value (ms). */
  hrv?: number;
  /** `computeHrvBaseline`'s output - required alongside `hrv` for the HRV signal to be usable at all. */
  hrvBaseline?: number;
  /**
   * The worst open pain issue (`painLevelOn`): its current level 0-10 and
   * name. Absent with nothing open - no pain isn't missing data.
   */
  pain?: { level: number; label: string };
  /**
   * The day ("YYYY-MM-DD") of the latest sleep (score or hours) and HRV reading there is, today's or older. With one,
   * a missing reading today is stale ("no sleep since Mon, Dec 28"), not "never had" ("no sleep yet").
   */
  lastSeen?: { sleep?: string; hrv?: string };
}

/** The latest day with a sleep reading (score or hours) and an HRV reading, on or before `todayIso` (`lastSeen`). */
export function lastSeenReadings(dailyMetrics: DailyMetricEntry[], todayIso: string): NonNullable<ReadinessInputs["lastSeen"]> {
  const latest = (ids: string[]) =>
    loggedMetrics(dailyMetrics).reduce<string | undefined>((best, m) => (ids.includes(m.metricId) && m.date <= todayIso && (!best || m.date > best) ? m.date : best), undefined);
  const sleep = latest(["sleep-score", "sleep-duration"]);
  const hrv = latest(["hrv"]);
  return { ...(sleep ? { sleep } : {}), ...(hrv ? { hrv } : {}) };
}

export interface ReadinessResult {
  /** 0-100, or `undefined` when literally no input was usable (a brand-new install with nothing logged). */
  score: number | undefined;
  status: ReadinessStatus;
  /**
   * What cost the most points, in two or three words ("fingers tired", "short sleep"), for the one-line form on Home
   * (`lib/home/readinessLine`). The same clause that leads `advice`. Absent when nothing stands out.
   */
  cause?: string;
  /** Readings that exist but have none today, by the day of the last one ("sleep or HRV", "2026-12-28"). Never-logged ones are only in `confidence`. */
  stale?: { names: string; day: string }[];
  /** Describes state and its implication; deliberately never issues a training instruction - the athlete has context the app doesn't. */
  advice: string;
  inputsUsed: { fatigue: boolean; acwr: boolean; sleep: boolean; hrv: boolean; pain: boolean };
  /** Names which inputs fed the score and what is missing, and since when: "Fatigue, load ratio only - no sleep or HRV since Mon, Dec 28". */
  confidence: string;
  /**
   * Points each input took off `READINESS_BASE_SCORE`, before clamping -
   * the breakdown Home shows when the ring is tapped. 0 for an input that
   * was missing or cost nothing.
   */
  penalties: { fatigue: number; acwr: number; sleep: number; hrv: number; pain: number; area: number };
}

// Tunable weights/thresholds - named rules of thumb documented at their
// definition, same precedent as loadAnalytics.ts's RAMP_RATE_SPIKE_THRESHOLD/
// ACWR_HIGH_RISK_RATIO: not derived from this codebase, adjustable later.
export const READINESS_BASE_SCORE = 100;
/** Fatigue (1-10 RPE-like scale) can cost up to this many points, scaled linearly from 1 (fresh, 0 cost) to 10 (max cost). */
export const MAX_FATIGUE_PENALTY = 45;
/**
 * A load ratio at/above ACWR_HIGH_RISK_RATIO costs this many points (capped); below 1 costs nothing. 10, down from 25
 * (2027-01): the ratio has weak evidence as a warning sign (Impellizzeri et al. 2020, doi:10.1123/ijspp.2019-0864) and
 * how you rate your sessions tracks load better than derived numbers do (Saw et al. 2016, doi:10.1136/bjsports-2015-094758),
 * so the ratings-based fatigue keeps the weight and the ratio only nudges.
 */
export const MAX_ACWR_PENALTY = 10;
/** Sleep score costs up to this many points, scaled linearly from SLEEP_SCORE_LOW_THRESHOLD (0 cost) down to 0 (max cost). No UI wrote the `sleep-score` metric before Home's quick-entry, so this 0-100 range is that feature's own assumption (matching common wearable sleep-score scales), not a pre-existing app convention. */
export const MAX_SLEEP_PENALTY = 15;
export const SLEEP_SCORE_LOW_THRESHOLD = 60;
/** Without a score, sleep shorter than this costs points, up to MAX_SLEEP_PENALTY at SLEEP_SHORT_RANGE_HOURS less. */
export const SLEEP_SHORT_HOURS = 7;
export const SLEEP_SHORT_RANGE_HOURS = 3;
/** HRV costs up to this many points once its dip below the 14-day baseline exceeds HRV_DIP_THRESHOLD_PCT, scaling to max cost at a 100% dip. */
export const MAX_HRV_PENALTY = 15;
/** An open pain issue at 10/10 costs this much; at 1/10, nothing. */
export const MAX_PAIN_PENALTY = 15;
/** One area this tired or more (any of fingers, arms, core, systemic, 0-10) is named in the advice. */
export const TIRED_AREA = 7;
/** What the most tired area can cost when "Lower the score for one tired area" is on (`ReadinessConfig.tiredArea`). */
export const MAX_AREA_PENALTY = 15;
export const HRV_DIP_THRESHOLD_PCT = 0.1;
export const READINESS_GOOD_THRESHOLD = 70;
/** Fatigue that costs this many points is named in the advice even when it is not "elevated" (7/10 or more). */
export const MODERATE_FATIGUE_COST = 10;

/**
 * The user-adjustable parts of the readiness model (Settings -> Training
 * model). Defaults are the constants above, so passing nothing keeps the
 * model exactly as documented.
 */
export interface ReadinessConfig {
  /** Inputs switched off never feed the score and aren't reported as missing. */
  use: { fatigue: boolean; acwr: boolean; sleep: boolean; hrv: boolean; pain?: boolean };
  sleepLow: number;
  /** Sleep duration below which sleep costs points, when there's no score. */
  sleepShortHours: number;
  /** As a fraction: 0.1 = 10% below baseline. */
  hrvDip: number;
  /** The ACWR ratio at which the load penalty reaches its maximum. */
  acwrHighRisk: number;
  /**
   * One tired area lowers the score too, not just the advice: the most tired area from `TIRED_AREA` up costs up to
   * `MAX_AREA_PENALTY` (arms are not in the weighted fatigue at all, so without this a 9/10 arm costs nothing).
   */
  tiredArea?: boolean;
}

export const DEFAULT_READINESS_CONFIG: ReadinessConfig = {
  use: { fatigue: true, acwr: true, sleep: true, hrv: true, pain: true },
  sleepLow: SLEEP_SCORE_LOW_THRESHOLD,
  sleepShortHours: SLEEP_SHORT_HOURS,
  hrvDip: HRV_DIP_THRESHOLD_PCT,
  acwrHighRisk: ACWR_HIGH_RISK_RATIO,
};
export const READINESS_CAUTION_THRESHOLD = 40;

// How the areas mix into one fatigue number for the score. Fingers and whole
// body lead (what limits climbing), core a little; arms are left out of the mix
// and count through the tired-area penalty instead (`tiredArea`). A rule of
// thumb, not a published weighting - the load number no longer uses it at all.
const FATIGUE_WEIGHTS: Record<"fingers" | "core" | "systemic", number> = { fingers: 0.45, systemic: 0.45, core: 0.1 };

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

type FatigueAxisKey = "fingers" | "arms" | "core" | "systemic";
const AREA_LABEL: Record<FatigueAxisKey, string> = { fingers: "fingers", arms: "arms", core: "core", systemic: "whole body" };
const AREA_HINT: Record<FatigueAxisKey, string> = { fingers: "go easy on hangs and crimps", arms: "go easy on pulling", core: "go easy on core and steep work", systemic: "keep it short and easy" };

export interface TiredArea { axis: FatigueAxisKey; label: string; value: number }

/** The areas at `TIRED_AREA` or more, most tired first. */
export function tiredAreas(fatigue: ReadinessInputs["fatigue"]): TiredArea[] {
  return (Object.keys(AREA_LABEL) as FatigueAxisKey[])
    .map((axis) => ({ axis, label: AREA_LABEL[axis], value: (fatigue as Partial<Record<FatigueAxisKey, number>>)[axis] }))
    .filter((t): t is TiredArea => typeof t.value === "number" && t.value >= TIRED_AREA)
    .sort((a, b) => b.value - a.value);
}

function compositeFatigue(fatigue: ReadinessInputs["fatigue"]): number | undefined {
  let weightedSum = 0;
  let weightTotal = 0;
  (Object.keys(FATIGUE_WEIGHTS) as Array<keyof typeof FATIGUE_WEIGHTS>).forEach((axis) => {
    const value = fatigue[axis];
    if (value === undefined) return;
    weightedSum += FATIGUE_WEIGHTS[axis] * value;
    weightTotal += FATIGUE_WEIGHTS[axis];
  });
  return weightTotal > 0 ? weightedSum / weightTotal : undefined;
}

/** "sleep", "sleep or HRV", "a, b or c". */
function orList(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`;
}

/** "fingers", "fingers and arms", "fingers, arms and core". */
function andList(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}

function capitalize(s: string): string {
  return s.length > 0 ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}

/** The advice, its clauses led by the one that cost the most points (the headline is the biggest deduction). */
function buildAdvice(config: ReadinessConfig, args: {
  fatigueUsed: boolean;
  fatigueComposite: number | undefined;
  /** Whether finger fatigue is rated at all; without it (only imported activities) the text says "whole-body". */
  fatigueFingers?: boolean;
  acwrUsed: boolean;
  acwr: RollingAcwrResult;
  sleepUsed: boolean;
  sleep: number | undefined;
  sleepHours: number | undefined;
  napHours: number;
  hrvUsed: boolean;
  hrvDipPct: number;
  painUsed?: boolean;
  pain?: { level: number; label: string };
  tired?: TiredArea[];
  penalties: ReadinessResult["penalties"];
}): { advice: string; cause?: string } {
  const p = args.penalties;
  // Each clause with the points it stands for; the sort is stable, so equal ones keep this order.
  const weighted: { text: string; short: string; cost: number }[] = [];
  const clauses = { push: (text: string, short: string, cost = 0) => weighted.push({ text, short, cost }) };

  // One area still tired is worth saying even when the whole reads fine: "arms are still tired (7.1): go easy on pulling".
  if (args.tired && args.tired.length > 0) {
    const names = args.tired.map((t) => `${t.label} (${t.value.toFixed(1)})`);
    const list = names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
    clauses.push(`${list} ${args.tired.length === 1 && (args.tired[0].axis === "core" || args.tired[0].axis === "systemic") ? "is" : "are"} still tired: ${args.tired.map((t) => AREA_HINT[t.axis]).join(", ")}`, `${andList(args.tired.map((t) => t.label))} tired`, Math.max(p.area, p.fatigue));
  }

  if (args.fatigueUsed && args.fatigueComposite! >= 7) {
    clauses.push(args.fatigueFingers === false ? "whole-body fatigue is elevated" : "finger and whole-body fatigue are elevated", "fatigue high", p.fatigue);
  } else if (args.fatigueUsed && p.fatigue >= MODERATE_FATIGUE_COST && !(args.tired && args.tired.length > 0)) {
    // Not "elevated", but it is what the score lost most to: say so rather than lead with something that cost nothing.
    clauses.push(`fatigue from recent sessions is moderate (${args.fatigueComposite!.toFixed(1)}/10)`, "some fatigue left", p.fatigue);
  } else if (args.fatigueUsed && args.fatigueComposite! <= 3) {
    clauses.push(args.fatigueFingers === false ? "fatigue is low - you feel fresh" : "fatigue is low - fingers and whole body feel fresh", "fresh");
  }

  if (args.acwrUsed && args.acwr.ratio! > config.acwrHighRisk) {
    clauses.push("the last week was well above your usual load", "load well above usual", p.acwr);
  } else if (args.acwrUsed && args.acwr.ratio! < 0.8) {
    clauses.push("the last week was well below your usual load", "load well below usual");
  }

  if (args.sleepUsed && args.sleep !== undefined && args.sleep < config.sleepLow) {
    clauses.push("sleep score is below usual", "poor sleep", p.sleep);
  } else if (args.sleepUsed && args.sleep === undefined && args.sleepHours! < config.sleepShortHours) {
    clauses.push(`sleep was short (${args.sleepHours!.toFixed(1)} h${args.napHours > 0 ? " with naps" : ""})`, "short sleep", p.sleep);
  }

  if (args.hrvUsed && args.hrvDipPct > config.hrvDip) {
    clauses.push("HRV is down from your 14-day baseline", "HRV down", p.hrv);
  }

  if (args.painUsed && args.pain && args.pain.level >= 3) {
    clauses.push(`your ${inSentence(args.pain.label)} is still at ${Math.round(args.pain.level)}/10`, `${inSentence(args.pain.label)} ${Math.round(args.pain.level)}/10`, p.pain);
  }

  if (weighted.length === 0) return { advice: "Fatigue and load look manageable." };

  const sorted = [...weighted].sort((a, b) => b.cost - a.cost);
  return { advice: `${capitalize(sorted.map((c) => c.text).join("; "))}.`, cause: sorted[0].short };
}

function buildConfidence(
  inputsUsed: ReadinessResult["inputsUsed"],
  acwr: RollingAcwrResult,
  use: ReadinessConfig["use"],
  lastSeen: ReadinessInputs["lastSeen"] = {},
  hrvToday = false,
): Pick<ReadinessResult, "confidence" | "stale"> {
  const present: string[] = [];
  const missing: string[] = [];
  /** Inputs that had readings, just none today: by the day of the last one. */
  const stale = new Map<string, string[]>();
  const staleOr = (name: string, day: string | undefined) => {
    if (!day) return missing.push(name);
    stale.set(day, [...(stale.get(day) ?? []), name]);
  };

  // An input switched off in Settings is neither present nor missing.
  if (inputsUsed.fatigue) present.push("fatigue");
  else if (use.fatigue) missing.push("fatigue");

  if (inputsUsed.acwr) present.push("load ratio");
  else if (!use.acwr) { /* off */ }
  else if (acwr.ratio !== undefined && !acwr.sufficient) {
    missing.push(acwr.insufficientReason === "break" ? "load ratio (building up again after a break - needs 3 of the last 4 weeks logged)" : "load ratio (still building a 28-day history)");
  }
  else missing.push("load ratio");

  if (inputsUsed.sleep) present.push("sleep");
  else if (use.sleep) staleOr("sleep", lastSeen.sleep);

  if (inputsUsed.hrv) present.push("HRV");
  // A reading today without 14 days to compare it with is "no baseline yet", however old the last one is.
  else if (use.hrv) hrvToday ? missing.push("HRV baseline") : staleOr("HRV", lastSeen.hrv);

  // Pain only ever adds to the picture: nothing open isn't "missing".
  if (inputsUsed.pain) present.push("open pain");

  const allOn = use.fatigue && use.acwr && use.sleep && use.hrv;
  const none = missing.length === 0 && stale.size === 0;
  if (none && allOn) return { confidence: "Full picture - fatigue, load ratio, sleep and HRV all available." };
  if (none && present.length > 0) return { confidence: `${capitalize(present.join(", "))} - everything you've switched on.` };
  if (present.length === 0 && stale.size === 0) return { confidence: "No inputs available yet." };
  const since = [...stale].sort(([a], [b]) => a.localeCompare(b)).map(([day, names]) => ({ names: orList(names), day }));
  const gaps = [...since.map((g) => `no ${g.names} since ${formatDay(g.day, { weekday: "short" })}`), ...(missing.length ? [`no ${missing.join(", ")} yet`] : [])];
  return {
    confidence: present.length === 0 ? `${capitalize(gaps.join("; "))}.` : `${capitalize(present.join(", "))} only - ${gaps.join("; ")}.`,
    ...(since.length ? { stale: since } : {}),
  };
}

function readinessStatus(score: number): ReadinessStatus {
  if (score >= READINESS_GOOD_THRESHOLD) return "good";
  if (score >= READINESS_CAUTION_THRESHOLD) return "caution";
  return "risk";
}

/**
 * Combines rolling fatigue decay, the rolling ACWR ratio, sleep score and
 * HRV-vs-baseline into a single 0-100 readiness score.
 * Every input is optional and independently gated - a missing or
 * not-yet-trustworthy input (e.g. an ACWR window that isn't `sufficient`
 * yet) contributes nothing to the score rather than a fabricated default,
 * and `inputsUsed`/`confidence` say plainly what actually fed the number so
 * the UI never presents a partially-informed score as complete.
 */
export function computeReadiness(inputs: ReadinessInputs, config: ReadinessConfig = DEFAULT_READINESS_CONFIG): ReadinessResult {
  const { fatigue, acwr, sleep, hrv, hrvBaseline } = inputs;
  const napHours = inputs.sleepHours !== undefined ? Math.max(0, inputs.napHours ?? 0) : 0;
  const sleepHours = inputs.sleepHours !== undefined ? inputs.sleepHours + napHours : undefined;
  const { use, sleepLow, hrvDip, acwrHighRisk } = config;
  const sleepShortHours = config.sleepShortHours ?? SLEEP_SHORT_HOURS;

  const fatigueComposite = use.fatigue ? compositeFatigue(fatigue) : undefined;
  const fatigueUsed = fatigueComposite !== undefined;
  // 1 is the lowest rating there is ("barely anything"), so fatigue at or
  // below it costs nothing - and a fully faded reading can't give points back.
  const fatiguePenalty = fatigueUsed ? clamp((fatigueComposite! - 1) / 9, 0, 1) * MAX_FATIGUE_PENALTY : 0;

  const acwrUsed = use.acwr && acwr.sufficient && acwr.ratio !== undefined;
  const acwrPenalty = acwrUsed
    ? clamp((acwr.ratio! - 1) / (acwrHighRisk - 1), 0, 1) * MAX_ACWR_PENALTY
    : 0;

  // A sleep score when there is one, else hours asleep.
  const sleepUsed = use.sleep && (sleep !== undefined || sleepHours !== undefined);
  const sleepPenalty = !sleepUsed
    ? 0
    : sleep !== undefined
      ? sleep < sleepLow ? ((sleepLow - sleep) / sleepLow) * MAX_SLEEP_PENALTY : 0
      : clamp((sleepShortHours - sleepHours!) / SLEEP_SHORT_RANGE_HOURS, 0, 1) * MAX_SLEEP_PENALTY;

  const hrvUsed = use.hrv && hrv !== undefined && hrvBaseline !== undefined && hrvBaseline > 0;
  const hrvDipPct = hrvUsed ? (hrvBaseline! - hrv!) / hrvBaseline! : 0;
  const hrvPenalty =
    hrvUsed && hrvDipPct > hrvDip
      ? clamp((hrvDipPct - hrvDip) / (1 - hrvDip), 0, 1) * MAX_HRV_PENALTY
      : 0;

  // Level 1 is "barely anything" - it costs nothing, 10 costs the maximum.
  const painUsed = use.pain !== false && !!inputs.pain && inputs.pain.level > 0;
  const painPenalty = painUsed ? clamp((inputs.pain!.level - 1) / 9, 0, 1) * MAX_PAIN_PENALTY : 0;

  const tired = use.fatigue ? tiredAreas(fatigue) : [];
  const areaPenalty = config.tiredArea && tired.length > 0 ? clamp((tired[0].value - 5) / 5, 0, 1) * MAX_AREA_PENALTY : 0;

  const inputsUsed = { fatigue: fatigueUsed, acwr: acwrUsed, sleep: sleepUsed, hrv: hrvUsed, pain: painUsed };
  const penalties = { fatigue: fatiguePenalty, acwr: acwrPenalty, sleep: sleepPenalty, hrv: hrvPenalty, pain: painPenalty, area: areaPenalty };
  const anyInputUsed = fatigueUsed || acwrUsed || sleepUsed || hrvUsed || painUsed;

  if (!anyInputUsed) {
    return {
      score: undefined,
      status: "neutral",
      advice: "No data yet - log a session or today's metrics to see your readiness.",
      inputsUsed,
      confidence: "No inputs available yet.",
      penalties,
    };
  }

  const score = clamp(READINESS_BASE_SCORE - fatiguePenalty - acwrPenalty - sleepPenalty - hrvPenalty - painPenalty - areaPenalty, 0, 100);

  return {
    score,
    status: readinessStatus(score),
    ...buildAdvice({ ...config, sleepShortHours }, { penalties, tired, fatigueUsed, fatigueComposite, fatigueFingers: fatigue.fingers !== undefined, acwrUsed, acwr, sleepUsed, sleep, sleepHours, napHours, hrvUsed, hrvDipPct, painUsed, pain: inputs.pain }),
    inputsUsed,
    ...buildConfidence(inputsUsed, acwr, use, inputs.lastSeen, hrv !== undefined),
    penalties,
  };
}
