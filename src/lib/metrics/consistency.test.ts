import { describe, it, expect } from 'vitest';
import type { ExerciseSlot, Workout } from '../types';
import { toUtcDayIndex } from '../dateUtils';
import { doneShare as metricsDoneShare, countOutcomes as metricsCounts, planShare, shownLoad, shownMinutes, weekFacts, type MetricsContext } from './facts';
import { buildSessionReview } from '../analytics/sessionReview';
import { buildWeekRecap } from '../planning/weekRecap';
import { blockLoadTrend } from '../planning/blockOutlook';
import { buildWeeklyHistory } from '../analytics/weekSummary';
import { calculateWeeklyLoad } from '../analytics/loadAnalytics';
import { windowStats } from '../analytics/windowSummary';
import { countOutcomes as adherenceCounts, doneShare as adherenceDoneShare } from '../analytics/adherence';
import { weekDayStrip } from '../planning/weekStatus';
import { NO_LEARNED, sessionDuration } from "../planning/sessionDuration";

/*
 * One week, every screen's number for it from the functions those screens read, against `weekFacts` (§3 and item
 * 0.3 of docs/ux-overhaul-plan.md). What already agrees is asserted; what does not yet is `it.fails`, named after the
 * stage 1 item that switches that screen to the metrics layer - when the item lands the test starts passing, `it.fails`
 * turns red, and it becomes a plain `it`. Since stage 1 every screen here reads the metrics layer or a function that
 * agrees with it, so there is no expected failure left.
 */

// The week: Mon 9 - Sun 15 Nov 2026, looked at on Thursday the 12th.
const WEEK = '2026-W46';
const PREV = '2026-W45';
const TODAY = '2026-11-12';
const slot = (over: Partial<ExerciseSlot> = {}): ExerciseSlot =>
  ({ id: Math.random().toString(36).slice(2), typeId: 'boulder', prescribed: { duration: 60, plannedLoad: 5 }, logged: { duration: 60 }, ...over }) as ExerciseSlot;
const w = (over: Partial<Workout>): Workout =>
  ({ id: Math.random().toString(36).slice(2), notes: 'Session', weekId: WEEK, exercises: [slot()], status: 'planned', date: null, loadFactor: 0, plannedDuration: 90, ...over }) as Workout;

const week: Workout[] = [
  w({ id: 'mon', dayOfWeek: 'Monday', status: 'completed', date: '2026-11-09T18:00:00', actualDuration: 95, sessionRpe: 7, loadFactor: 665 }),
  // Rated before session RPE: the old formula's number.
  w({ id: 'tue', dayOfWeek: 'Tuesday', status: 'completed', date: '2026-11-10T18:00:00', actualDuration: 80, loadFactor: 910, fingers: 7, core: 5, systemic: 6 }),
  w({ id: 'wed', dayOfWeek: 'Wednesday', exercises: [slot({ logged: undefined })] }), // missed
  w({ id: 'wed2', dayOfWeek: 'Wednesday', exercises: [slot({ skipped: true, logged: undefined })] }), // skipped
  w({ id: 'run', dayOfWeek: 'Tuesday', plannedDuration: 45, exercises: [slot({ logged: undefined })] }), // an imported run took its place
  w({ id: 'sat', dayOfWeek: 'Saturday', exercises: [slot({ logged: undefined })] }), // upcoming
];
const prevWeek: Workout[] = [w({ id: 'p1', weekId: PREV, dayOfWeek: 'Monday', status: 'completed', date: '2026-11-02T18:00:00', actualDuration: 60, sessionRpe: 6, loadFactor: 360 })];

const doneByImport = new Set(['run']);
const ctx: MetricsContext = { today: toUtcDayIndex(TODAY), doneByImport, learned: new Map(), phases: [] };
const facts = weekFacts(WEEK, week, ctx);
const asOf = new Date(2026, 10, 12, 12);

describe('one week, the same numbers everywhere', () => {
  it('Home, This week / Recap: load and minutes done', () => {
    const recap = buildWeekRecap({ learned: NO_LEARNED, weekId: WEEK, workouts: week, prevWorkouts: prevWeek, ascents: [], painLogs: [], exerciseTypes: [], analyticsCategories: [], asOf, doneByImport });
    expect(recap.load).toBe(facts.load.done);
    expect(recap.minutes).toBe(facts.minutes.done);
  });

  it('Home, This week / Recap: done, missed, skipped and the total', () => {
    const recap = buildWeekRecap({ learned: NO_LEARNED, weekId: WEEK, workouts: week, prevWorkouts: prevWeek, ascents: [], painLogs: [], exerciseTypes: [], analyticsCategories: [], asOf, doneByImport });
    expect({ done: recap.done, missed: recap.missed, skipped: recap.skipped, total: recap.planned }).toEqual({
      done: facts.counts.done,
      missed: facts.counts.missed,
      skipped: facts.counts.skipped,
      total: facts.counts.total,
    });
  });

  it('Home, This week: the day strip says what the sessions say', () => {
    const strip = weekDayStrip(week, 'Thursday', doneByImport);
    const byDay = (dayName: string) => strip.find((c) => c.day === dayName)!.status;
    expect(byDay('Monday')).toBe('done');
    expect(byDay('Tuesday')).toBe('done');
    expect(byDay('Saturday')).toBe('planned');
  });

  it('Home, Phase card: the planned load of each week', () => {
    expect(blockLoadTrend([WEEK], () => facts)[0].planned).toBe(facts.load.planned);
  });

  it('Home, Phase card: the load done is the rated load (1.1, D2)', () => {
    expect(blockLoadTrend([WEEK], () => facts)[0].actual).toBe(facts.load.done);
    expect(facts.load.done).toBe(calculateWeeklyLoad(week, WEEK));
  });

  it('Home, This week: % of the plan is minutes done / planned (1.2, D3)', () => {
    // (95 + 80 done + 45 of the run an import replaced) / 6 sessions' planned minutes
    expect(planShare(week, ctx)).toBeCloseTo(facts.planShare!);
    expect(facts.planShare).toBeCloseTo((95 + 80 + 45) / (90 * 5 + 45));
  });

  it('Analytics: the week load and the summary strip', () => {
    expect(calculateWeeklyLoad(week, WEEK)).toBe(facts.load.done);
    const span = { startDay: toUtcDayIndex('2026-11-09'), endDay: toUtcDayIndex('2026-11-15') };
    const strip = windowStats({ learned: NO_LEARNED, workouts: week, dailyMetrics: [], outdoorAscents: [] }, span);
    expect(strip.load).toBe(facts.load.done);
    expect(Math.round(strip.minutes)).toBe(facts.minutes.done);
  });

  it('Analytics, Done vs Missed: the outcome of every session', () => {
    expect(adherenceCounts(week, ctx)).toEqual(metricsCounts(facts.sessions));
  });

  it('Analytics, Done vs Missed: skipped is in the denominator (1.3, D4)', () => {
    expect(adherenceDoneShare(adherenceCounts(week, ctx))).toBeCloseTo(metricsDoneShare(facts.counts)!);
  });

  it('AI weekly history: sessions, minutes and load', () => {
    const [line] = buildWeeklyHistory(week, [], [], [WEEK], undefined, { learned: NO_LEARNED });
    expect(line.sessions).toBe(facts.counts.done - facts.sessions.filter((s) => s.byImport).length);
    expect(line.minutes).toBe(facts.minutes.done);
    expect(line.load).toBe(facts.load.done);
  });

  it('Plan list: a done row shows its rated load (History\'s number), a planned row its planned load (1.1, D2)', () => {
    const mon = facts.sessions.find((f) => f.id === 'mon')!;
    const sat = facts.sessions.find((f) => f.id === 'sat')!;
    expect(shownLoad(mon)).toBe(week.find((x) => x.id === 'mon')!.loadFactor);
    expect(shownLoad(sat)).toBe(sat.load.planned);
    // The section total is the week's: rated load done, planned load of every session.
    expect(facts.sessions.reduce((t, f) => t + (f.minutes.actual !== undefined ? shownLoad(f) ?? 0 : 0), 0)).toBe(facts.load.done);
  });

  it('Plan list, History and the viewer: a done session shows what it took and its rating (1.7, 1.1)', () => {
    const mon = week.find((x) => x.id === 'mon')!;
    const f = facts.sessions.find((x) => x.id === 'mon')!;
    // Plan row: shownMinutes / shownLoad; History row and the viewer header: sessionDuration / loadFactor.
    expect(shownMinutes(f)).toBe(95);
    expect(shownMinutes(f)).toBe(Math.round(sessionDuration(mon, NO_LEARNED)));
    expect(shownLoad(f)).toBe(mon.loadFactor);
    // Not the planned length (90), which only the calendar shows, as a comparison.
    expect(f.minutes.planned).toBe(90);
  });

  it('Session viewer, "Against the plan": % of the planned time is the same rule as the week\'s (1.2)', () => {
    const mon = week.find((x) => x.id === 'mon')!;
    const review = buildSessionReview({ workout: mon, workouts: week, exerciseTypes: [], analyticsCategories: [], learned: NO_LEARNED });
    expect(review.planProgress).toBeCloseTo(planShare([mon], ctx)!);
    expect(review.planProgress).toBeCloseTo(95 / 90);
  });
});
