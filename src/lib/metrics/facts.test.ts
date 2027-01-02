import { describe, it, expect } from 'vitest';
import type { ExerciseSlot, TrainingBlock, Workout } from '../types';
import { toUtcDayIndex } from '../dateUtils';
import { adherenceOf, countOutcomes, doneShare, isLegacyLoad, showsLegacyLoad, planShare, recentAdherence, sessionFacts, sessionOutcome, shownLoad, shownMinutes, weekFacts, type MetricsContext } from './facts';

// 2026-W46 runs Mon 9 Nov - Sun 15 Nov.
const WEEK = '2026-W46';
const day = (iso: string) => toUtcDayIndex(iso);
const slot = (over: Partial<ExerciseSlot> = {}): ExerciseSlot =>
  ({ id: Math.random().toString(36).slice(2), typeId: 'boulder', prescribed: { duration: 60, plannedLoad: 5 }, ...over }) as ExerciseSlot;
const w = (over: Partial<Workout> = {}): Workout =>
  ({ id: Math.random().toString(36).slice(2), notes: 'Limit', weekId: WEEK, dayOfWeek: 'Tuesday', exercises: [slot()], status: 'planned', date: null, loadFactor: 0, ...over }) as Workout;
const done = (over: Partial<Workout> = {}) => w({ status: 'completed', date: '2026-11-10T18:00:00.000Z', actualDuration: 75, loadFactor: 600, sessionRpe: 8, ...over });
const ctx = (over: Partial<MetricsContext> = {}): MetricsContext => ({ today: day('2026-11-12'), doneByImport: new Set(), learned: new Map(), phases: [], ...over });

describe('outcome', () => {
  it('tells done, skipped, missed and upcoming apart', () => {
    expect(sessionOutcome(done(), ctx())).toBe('done');
    expect(sessionOutcome(w({ exercises: [slot({ skipped: true })] }), ctx())).toBe('skipped');
    expect(sessionOutcome(w({ dayOfWeek: 'Tuesday' }), ctx())).toBe('missed');
    expect(sessionOutcome(w({ dayOfWeek: 'Thursday' }), ctx())).toBe('upcoming');
    expect(sessionOutcome(w({ dayOfWeek: 'Friday' }), ctx())).toBe('upcoming');
  });

  it('counts a planned session an import took the place of as done', () => {
    const planned = w({ id: 'run' });
    expect(sessionOutcome(planned, ctx({ doneByImport: new Set(['run']) }))).toBe('done');
    expect(sessionFacts(planned, ctx({ doneByImport: new Set(['run']) })).byImport).toBe(true);
  });

  it('misses a session with no day once its week is over', () => {
    expect(sessionOutcome(w({ dayOfWeek: undefined }), ctx({ today: day('2026-11-15') }))).toBe('upcoming');
    expect(sessionOutcome(w({ dayOfWeek: undefined }), ctx({ today: day('2026-11-16') }))).toBe('missed');
  });
});

describe('skipped counts as not done (D4)', () => {
  it('is in the denominator of the done share', () => {
    const c = countOutcomes([done(), w({ exercises: [slot({ skipped: true })] }), w({ dayOfWeek: 'Monday' }), w({ dayOfWeek: 'Sunday' })].map((x) => sessionFacts(x, ctx())));
    expect(c).toEqual({ done: 1, skipped: 1, missed: 1, upcoming: 1 });
    expect(doneShare(c)).toBeCloseTo(1 / 3);
    expect(doneShare({ done: 0, missed: 0, skipped: 0 })).toBeUndefined();
  });
});

describe('load (D2)', () => {
  it('is the rating for a done session and the planned load for a planned one, on one scale', () => {
    const f = sessionFacts(done(), ctx());
    expect(f.load.rated).toBe(600);
    expect(f.load.planned).toBe(300); // 60 min x intensity 5
    expect(f.load.legacy).toBe(false);
    const p = sessionFacts(w(), ctx());
    expect(p.load.rated).toBeUndefined();
    expect(p.load.planned).toBe(300);
  });

  it('marks a session rated before session RPE as legacy, and an unrated one has no rated load', () => {
    expect(sessionFacts(done({ sessionRpe: undefined, loadFactor: 900, fingers: 6 }), ctx()).load.legacy).toBe(true);
    const unrated = sessionFacts(done({ loadFactor: 0, sessionRpe: undefined }), ctx());
    expect(unrated.load.rated).toBeUndefined();
    expect(unrated.load.legacy).toBe(false);
  });

  it('shows one load per session: the rating when logged, the planned load otherwise, nothing for an unrated one', () => {
    expect(shownLoad(sessionFacts(done(), ctx()))).toBe(600);
    expect(shownLoad(sessionFacts(w(), ctx()))).toBe(300);
    expect(shownLoad(sessionFacts(done({ loadFactor: 0, sessionRpe: undefined }), ctx()))).toBeUndefined();
    expect(shownLoad(sessionFacts(w({ exercises: [] }), ctx()))).toBeUndefined();
  });
});

describe('minutes', () => {
  it('has the actual time for a done session and the planned time for every session', () => {
    const f = sessionFacts(done({ plannedDuration: 90 }), ctx());
    expect(f.minutes).toEqual({ actual: 75, planned: 90 });
    expect(sessionFacts(w({ plannedDuration: 90 }), ctx()).minutes).toEqual({ planned: 90 });
  });

  it('estimates planned minutes with what the context learned, not a hidden registry', () => {
    const drill = w({ exercises: [slot({ typeId: 'pullups', prescribed: { sets: 3 } as never })] });
    const without = sessionFacts(drill, ctx()).minutes.planned;
    const learned = sessionFacts(drill, ctx({ learned: new Map([['pullups', 25]]) })).minutes.planned;
    expect(learned).toBe(25);
    expect(without).not.toBe(25);
  });
});

describe('day and phase', () => {
  it('puts a done session on its completion day, and keeps the planned day', () => {
    const f = sessionFacts(done({ dayOfWeek: 'Tuesday', date: '2026-11-14T10:00:00' }), ctx());
    expect(f.day).toBe('2026-11-14');
    expect(f.plannedDay).toBe('2026-11-10');
  });

  it('reads the phase from the day, not a stored blockId', () => {
    const phases = [
      { id: 'b1', name: 'Power', phaseId: 'power', startDate: '2026-11-09', endDate: '2026-11-12' },
      { id: 'b2', name: 'Deload', phaseId: 'deload', startDate: '2026-11-13', endDate: '2026-11-15' },
    ] as TrainingBlock[];
    expect(sessionFacts(done({ blockId: 'b2', date: '2026-11-10T18:00:00' } as Partial<Workout>), ctx({ phases })).phaseId).toBe('power');
    expect(sessionFacts(done({ date: '2026-11-14T18:00:00' }), ctx({ phases })).phaseId).toBe('deload');
    expect(sessionFacts(done({ blockId: 'b2', date: '2026-11-10T18:00:00' } as Partial<Workout>), ctx({ phases })).blockId).toBe('b1');
    expect(sessionFacts(done({ blockId: 'b1', date: '2026-11-20T18:00:00' } as Partial<Workout>), ctx({ phases })).blockId).toBeUndefined();
  });
});

describe('a week', () => {
  const sessions = [
    done({ plannedDuration: 90 }), // 75 min done of 90 planned, rated 600
    w({ dayOfWeek: 'Monday', plannedDuration: 60 }), // missed
    w({ dayOfWeek: 'Wednesday', exercises: [slot({ skipped: true })], plannedDuration: 60 }), // skipped
    w({ dayOfWeek: 'Saturday', plannedDuration: 90 }), // upcoming
  ];

  it('counts, sums minutes and load, and gives the % of the plan as minutes (D3)', () => {
    const f = weekFacts(WEEK, sessions, ctx());
    expect(f.counts).toEqual({ done: 1, skipped: 1, missed: 1, upcoming: 1, total: 4 });
    expect(f.minutes).toEqual({ done: 75, planned: 300 });
    expect(f.planShare).toBeCloseTo(75 / 300);
    expect(f.load.done).toBe(600);
    expect(f.load.planned).toBe(4 * 300);
  });

  it("credits a session an import took the place of with its planned minutes in the % of the plan", () => {
    const run = w({ id: 'run', dayOfWeek: 'Monday', plannedDuration: 60 });
    const f = weekFacts(WEEK, [run, w({ dayOfWeek: 'Saturday', plannedDuration: 60 })], ctx({ doneByImport: new Set(['run']) }));
    expect(f.counts.done).toBe(1);
    expect(f.minutes.done).toBe(0);
    expect(f.planShare).toBeCloseTo(0.5);
  });

  it('has no % of the plan when nothing is planned', () => {
    expect(weekFacts(WEEK, [], ctx()).planShare).toBeUndefined();
  });
});

describe('% of the plan (D3)', () => {
  it('is training minutes done / minutes planned over the sessions given, whatever their load or rating', () => {
    // 75 of 60 planned (the done one, its plannedDuration) + 90 planned: 75 / 150.
    const sessions = [done({ plannedDuration: 60, loadFactor: 9999 }), w({ plannedDuration: 90 })];
    expect(planShare(sessions, ctx())).toBeCloseTo(0.5);
    expect(planShare(sessions, ctx())).toBeCloseTo(weekFacts(WEEK, sessions, ctx()).planShare!);
  });

  it('credits a session an import took the place of with its planned minutes, and is undefined with nothing planned', () => {
    const run = w({ id: 'run', plannedDuration: 45 });
    expect(planShare([run], ctx({ doneByImport: new Set(['run']) }))).toBe(1);
    expect(planShare([run], ctx())).toBe(0);
    expect(planShare([], ctx())).toBeUndefined();
  });
});

describe('adherence (D4)', () => {
  it('counts skipped as due and not done, upcoming not at all', () => {
    const a = adherenceOf([done(), w({ exercises: [slot({ skipped: true })] }), w({ dayOfWeek: 'Monday' }), w({ dayOfWeek: 'Sunday' })].map((x) => sessionFacts(x, ctx())));
    expect(a).toMatchObject({ done: 1, skipped: 1, missed: 1, upcoming: 1, due: 3 });
    expect(a.share).toBeCloseTo(1 / 3);
    expect(adherenceOf([]).share).toBeUndefined();
  });

  it('looks at the last four full weeks before this one, and says which', () => {
    const byWeek: Record<string, Workout[]> = {
      '2026-W46': [done({ weekId: '2026-W46' })], // this week: left out
      '2026-W45': [done({ weekId: '2026-W45' }), w({ weekId: '2026-W45' })],
      '2026-W42': [w({ weekId: '2026-W42', exercises: [slot({ skipped: true })] })],
      '2026-W41': [done({ weekId: '2026-W41' })], // five weeks back: left out
    };
    const a = recentAdherence((id) => byWeek[id] ?? [], WEEK, ctx());
    expect(a.weekIds).toEqual(['2026-W42', '2026-W43', '2026-W44', '2026-W45']);
    expect(a).toMatchObject({ done: 1, missed: 1, skipped: 1, due: 3 });
  });
});

describe('what a list shows for a done session (1.7)', () => {
  it('is the minutes it took and its real start, not the plan', () => {
    const start = new Date(2026, 10, 10, 14, 20).toISOString();
    const f = sessionFacts(done({ plannedDuration: 90, startTime: '14:00', actualDuration: 75, segments: [{ kind: 'warmup', start, minutes: 10 }] }), ctx());
    expect(shownMinutes(f)).toBe(75);
    expect(f.minutes.planned).toBe(90);
    expect(f.startTime).toBe('14:20');
  });

  it('keeps the time it has when no clock ran, and a planned one shows its planned length', () => {
    expect(sessionFacts(done({ startTime: '18:00' }), ctx()).startTime).toBe('18:00');
    const p = sessionFacts(w({ plannedDuration: 90, startTime: '10:00' }), ctx());
    expect(shownMinutes(p)).toBe(90);
    expect(p.startTime).toBe('10:00');
    expect(sessionFacts(w({ startTime: '' }), ctx()).startTime).toBeUndefined();
  });
});

describe('old-formula load (1.9)', () => {
  it('a rated session without session RPE is old-formula; unrated, planned or with RPE is not', () => {
    expect(isLegacyLoad(done({ sessionRpe: undefined }))).toBe(true);
    expect(isLegacyLoad(done())).toBe(false);
    expect(isLegacyLoad(done({ sessionRpe: undefined, loadFactor: 0 }))).toBe(false);
    expect(isLegacyLoad(w({ loadFactor: 300 }))).toBe(false);
  });

  it('a chart needs the note once one old-formula load is in it', () => {
    expect(showsLegacyLoad([done(), w()])).toBe(false);
    expect(showsLegacyLoad([done(), done({ sessionRpe: undefined })])).toBe(true);
    expect(showsLegacyLoad([])).toBe(false);
    // A chart wholly before 2 Jan 2027 keeps the note too (Nathan, Stage 2): its done bars sit beside planned load worked out the new way.
    expect(showsLegacyLoad([done({ sessionRpe: undefined }), done({ sessionRpe: undefined })])).toBe(true);
  });

  it('week facts mark it the same way', () => {
    expect(weekFacts(WEEK, [done({ sessionRpe: undefined })], ctx()).load.legacy).toBe(true);
    expect(weekFacts(WEEK, [done()], ctx()).load.legacy).toBe(false);
  });
});
