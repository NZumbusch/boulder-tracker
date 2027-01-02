import { describe, it, expect } from 'vitest';
import { migratePreferences, defaultPreferences, CURRENT_PREFERENCES_VERSION, HOME_SECTION_IDS, ANALYTICS_SECTION_IDS, QUICK_LOG_ACTION_IDS, aiSharingOn } from './migrate';
import { defaultTunables } from './tunables';

const DEFAULT_HOME_SECTIONS = HOME_SECTION_IDS.map((id) => ({ id, visible: true }));
const DEFAULT_AI_SHARING = {
  trainingBlocks: true,
  competitions: true,
  readinessMetrics: false,
  painLogs: false,
  outdoorAscents: true,
  notes: true,
};

describe('defaultPreferences', () => {
  it('returns the current version and sane defaults', () => {
    expect(defaultPreferences()).toEqual({
      version: CURRENT_PREFERENCES_VERSION,
      textScale: 'md',
      motion: 'system',
      theme: 'system',
      notificationsEnabled: false,
      addedExerciseTarget: 'none',
      navLabels: false,
      navMode: 'auto',
      navAccent: 'blue',
      helpButtons: true,
      widgetShowReadiness: true,
      widgetReadinessDetail: 'factors',
      welcomeDone: false,
      hiddenFindings: [],
      dailyMetricsReminderEnabled: true,
      dailyMetricsReminderTime: '20:00',
      planBReminderEnabled: true,
      planBReminderTime: '19:00',
      places: [],
      analyticsRange: '3m',
      timerVibrateEnabled: true,
      timerBeepEnabled: true,
      timerKeepAwakeEnabled: false,
      timerBackgroundAlerts: true,
      timerCountdownTicks: true,
      timerWarnBeforeEnd: false,
      timerPillHidden: false,
      timerPresets: [],
      timerCues: { volume: 1, volumeSetsMedia: false, sound: 'classic', otherAudio: 'lower', speech: { engine: null, voice: null, rate: 1, pitch: 1 }, announce: { enabled: true, mode: 'auto', work: true, workLead: 0, restStart: true, restStartDelay: 0, restEnd: 0 } },
      sessionKeepAwake: true,
      painCheckIns: { home: true, session: true, staleDays: 10, reminder: true, reminderDays: 3, reminderTime: '19:00' },
      hapticsEnabled: true,
      sessionNotification: true,
      homeSections: DEFAULT_HOME_SECTIONS,
      sendsChartCounts: true,
      recoveryChartMode: 'overlay',
      fingerCategoryIds: null,
      benchmarkTotalTypeIds: [],
      tunables: defaultTunables(),
      units: { temperature: 'C', weight: 'kg', wind: 'kmh', grades: 'font' },
      analyticsSections: ANALYTICS_SECTION_IDS.map((id) => ({ id, visible: true })),
      quickLogActions: QUICK_LOG_ACTION_IDS.map((id) => ({ id, visible: true })),
      aiSharing: DEFAULT_AI_SHARING,
      aiHistory: { fullWeeks: 2, summaryWeeks: 8 },
      aiDetail: { recovery: 'standard', otherTraining: 'summary', fields: { pace: true, zones: true, effect: true, terrain: false, vo2max: true, sleepStages: true } },
      autoBackup: true,
    });
  });
});

describe('migratePreferences', () => {
  it('never throws on garbage input', () => {
    expect(() => migratePreferences(undefined)).not.toThrow();
    expect(() => migratePreferences(null)).not.toThrow();
    expect(() => migratePreferences('not an object')).not.toThrow();
    expect(() => migratePreferences(42)).not.toThrow();
    expect(() => migratePreferences([1, 2, 3])).not.toThrow();
  });

  it('returns defaults for corrupt/missing input with no legacy values', () => {
    expect(migratePreferences(undefined)).toEqual(defaultPreferences());
    expect(migratePreferences(null)).toEqual(defaultPreferences());
    expect(migratePreferences('garbage')).toEqual(defaultPreferences());
  });

  it('folds legacy theme/notifications values into defaults when no blob exists', () => {
    const result = migratePreferences(undefined, { theme: 'light', notificationsEnabled: true });
    expect(result.theme).toBe('light');
    expect(result.notificationsEnabled).toBe(true);
    expect(result.textScale).toBe('md');
    expect(result.motion).toBe('system');
  });

  it('ignores an invalid legacy theme rather than folding it in', () => {
    const result = migratePreferences(undefined, { theme: 'neon' as any });
    expect(result.theme).toBe('system');
  });

  it('round-trips a valid current-version blob unchanged', () => {
    const valid = {
      version: CURRENT_PREFERENCES_VERSION,
      textScale: 'lg' as const,
      motion: 'reduced' as const,
      theme: 'contrast' as const,
      notificationsEnabled: true,
      dailyMetricsReminderEnabled: false,
      dailyMetricsReminderTime: '07:30',
      planBReminderEnabled: false,
      planBReminderTime: '18:30',
      places: [{ name: 'Munich, DE', kind: 'home', latitude: 48.1374, longitude: 11.5755 }],
      analyticsRange: '1y' as const,
      timerVibrateEnabled: false,
      timerBeepEnabled: false,
      timerKeepAwakeEnabled: true,
      timerBackgroundAlerts: false,
      timerCountdownTicks: false,
      timerWarnBeforeEnd: true,
      timerPillHidden: true,
      timerPresets: [],
      timerCues: { volume: 0.6, volumeSetsMedia: true, sound: 'soft', otherAudio: 'mix', speech: { engine: 'e.tts', voice: 'v1', rate: 1.2, pitch: 0.9 }, announce: { enabled: true, mode: 'custom', work: false, workLead: 3, restStart: true, restStartDelay: 2, restEnd: 10 } },
      sessionKeepAwake: false,
      painCheckIns: { home: false, session: true, staleDays: 14, reminder: false, reminderDays: 5, reminderTime: '08:30' },
      hapticsEnabled: false,
      sessionNotification: false,
      homeSections: [...DEFAULT_HOME_SECTIONS.slice(0, 2), ...DEFAULT_HOME_SECTIONS.slice(2).reverse()],
      sendsChartCounts: false,
      recoveryChartMode: 'lanes' as const,
      fingerCategoryIds: ['cat-3'],
      benchmarkTotalTypeIds: ['bm-1'],
      tunables: { ...defaultTunables(), 'fatigue.halfLifeDays': 4 },
      units: { temperature: 'F' as const, weight: 'lb' as const, wind: 'mph' as const, grades: 'v' as const },
      analyticsSections: [...ANALYTICS_SECTION_IDS].reverse().map((id, i) => ({ id, visible: i % 2 === 0 })),
      quickLogActions: [{ id: 'send' as const, visible: true }, { id: 'pain' as const, visible: true }, { id: 'bodyweight' as const, visible: false }, { id: 'benchmark' as const, visible: true }],
      aiSharing: { trainingBlocks: false, competitions: true, readinessMetrics: true, painLogs: true, outdoorAscents: false, notes: false },
      aiHistory: { fullWeeks: 4, summaryWeeks: 16 },
      aiDetail: { recovery: 'full', otherTraining: 'list', fields: { pace: false, zones: true, effect: false, terrain: true, vo2max: true, sleepStages: false } },
      autoBackup: false,
      addedExerciseTarget: 'mirror' as const,
      navLabels: true,
      navMode: 'bar',
      navAccent: 'green' as const,
      helpButtons: false,
      widgetShowReadiness: false,
      widgetReadinessDetail: 'metrics' as const,
      welcomeDone: true,
      hiddenFindings: ['acwr', 'stale-Fingers'],
    };
    expect(migratePreferences(valid)).toEqual(valid);
  });

  it('defaults analyticsRange for a blob written before the setting existed, keeping every other field', () => {
    const result = migratePreferences({
      version: CURRENT_PREFERENCES_VERSION,
      textScale: 'lg',
      motion: 'reduced',
      recoveryChartMode: 'lanes',
    });
    expect(result.analyticsRange).toBe('3m');
    expect(result.textScale).toBe('lg');
    expect(result.recoveryChartMode).toBe('lanes');
  });

  it('rejects an unknown analyticsRange rather than storing it', () => {
    const result = migratePreferences({ version: CURRENT_PREFERENCES_VERSION, analyticsRange: 'decade' });
    expect(result.analyticsRange).toBe('3m');
  });

  it('drops unknown extra keys', () => {
    const result = migratePreferences({
      version: CURRENT_PREFERENCES_VERSION,
      textScale: 'sm',
      motion: 'full',
      theme: 'dark',
      notificationsEnabled: false,
      dailyMetricsReminderEnabled: true,
      dailyMetricsReminderTime: '20:00',
      someFutureField: 'nonsense',
    });
    expect(result).not.toHaveProperty('someFutureField');
  });

  it('defaults an individual invalid field without discarding the rest of the object', () => {
    const result = migratePreferences({
      version: CURRENT_PREFERENCES_VERSION,
      textScale: 'xl', // invalid
      motion: 'full',
      theme: 'light',
      notificationsEnabled: true,
      dailyMetricsReminderEnabled: true,
      dailyMetricsReminderTime: '20:00',
    });
    expect(result.textScale).toBe('md'); // fell back to default
    expect(result.motion).toBe('full'); // valid fields preserved
    expect(result.theme).toBe('light');
    expect(result.notificationsEnabled).toBe(true);
  });

  it('defaults missing individual fields on a partial current-version object', () => {
    const result = migratePreferences({ version: CURRENT_PREFERENCES_VERSION, textScale: 'lg' });
    expect(result.textScale).toBe('lg');
    expect(result.motion).toBe('system');
    expect(result.theme).toBe('system');
    expect(result.notificationsEnabled).toBe(false);
    expect(result.dailyMetricsReminderEnabled).toBe(true);
    expect(result.dailyMetricsReminderTime).toBe('20:00');
    expect(result.analyticsRange).toBe('3m');
    expect(result.timerVibrateEnabled).toBe(true);
    expect(result.timerBeepEnabled).toBe(true);
    expect(result.timerKeepAwakeEnabled).toBe(false);
    expect(result.homeSections).toEqual(DEFAULT_HOME_SECTIONS);
    expect(result.aiSharing).toEqual(DEFAULT_AI_SHARING);
  });

  it('backward compat: an early blob with none of the newer fields at all gets them all defaulted, without resetting textScale/motion (no version bump was needed for this addition)', () => {
    const stage0Blob = {
      version: CURRENT_PREFERENCES_VERSION,
      textScale: 'lg',
      motion: 'reduced',
      theme: 'light',
      notificationsEnabled: true,
      // no dailyMetricsReminderEnabled / dailyMetricsReminderTime / weather / timer* / homeSections keys at all
    };
    const result = migratePreferences(stage0Blob);
    expect(result.textScale).toBe('lg');
    expect(result.motion).toBe('reduced');
    expect(result.theme).toBe('light');
    expect(result.notificationsEnabled).toBe(true);
    expect(result.dailyMetricsReminderEnabled).toBe(true);
    expect(result.dailyMetricsReminderTime).toBe('20:00');
    expect(result.analyticsRange).toBe('3m');
    expect(result.timerVibrateEnabled).toBe(true);
    expect(result.timerBeepEnabled).toBe(true);
    expect(result.timerKeepAwakeEnabled).toBe(false);
    expect(result.homeSections).toEqual(DEFAULT_HOME_SECTIONS);
    expect(result.aiSharing).toEqual(DEFAULT_AI_SHARING);
  });

  it('rejects a malformed dailyMetricsReminderTime and falls back to the default', () => {
    for (const bad of ['8pm', '25:00', '20:60', '2000', '', 42]) {
      const result = migratePreferences({
        version: CURRENT_PREFERENCES_VERSION,
        dailyMetricsReminderTime: bad,
      });
      expect(result.dailyMetricsReminderTime).toBe('20:00');
    }
  });

  it('accepts valid HH:mm times, including midnight and single-digit-looking edges', () => {
    for (const good of ['00:00', '09:05', '23:59']) {
      const result = migratePreferences({
        version: CURRENT_PREFERENCES_VERSION,
        dailyMetricsReminderTime: good,
      });
      expect(result.dailyMetricsReminderTime).toBe(good);
    }
  });

  it('treats an unrecognised version (including a future one) as corrupt and returns defaults', () => {
    const futureShape = { version: CURRENT_PREFERENCES_VERSION + 1, textScale: 'lg', someNewField: true };
    expect(migratePreferences(futureShape)).toEqual(defaultPreferences());

    const legacyUnversioned = { textScale: 'lg' };
    expect(migratePreferences(legacyUnversioned)).toEqual(defaultPreferences());
  });

  it('still folds legacy values even when the stored blob itself is an unrecognised version', () => {
    const result = migratePreferences(
      { version: 0, textScale: 'lg' },
      { theme: 'light', notificationsEnabled: true },
    );
    expect(result.theme).toBe('light');
    expect(result.notificationsEnabled).toBe(true);
    expect(result.textScale).toBe('md'); // the corrupt blob's data is not trusted
  });
});

describe('places', () => {
  it('default to none - the whole weather feature is off until a place with coordinates is set', () => {
    expect(defaultPreferences().places).toEqual([]);
  });

  it('turns the old home location and crags into places', () => {
    const home = { name: 'Munich, DE', latitude: 48.1374, longitude: 11.5755 };
    const font = { name: 'Fontainebleau, FR', latitude: 48.4042, longitude: 2.7017 };
    const result = migratePreferences({ version: CURRENT_PREFERENCES_VERSION, homeLocation: home, crags: [font] });
    expect(result.places).toEqual([{ ...home, kind: 'home' }, { ...font, kind: 'crag' }]);
    expect('homeLocation' in result).toBe(false);
    expect('crags' in result).toBe(false);
  });

  it('turns an old single trip location into the first crag', () => {
    const trip = { name: 'Fontainebleau, FR', latitude: 48.4042, longitude: 2.7017 };
    const result = migratePreferences({ version: CURRENT_PREFERENCES_VERSION, tripLocation: trip });
    expect(result.places).toEqual([{ ...trip, kind: 'crag' }]);
    expect('tripLocation' in result).toBe(false);
  });

  it('keeps stored places as they are - the old keys no longer count once places exist', () => {
    const places = [{ name: 'Steinbock', kind: 'gym', price: 'CHF 22', hours: 'Mon-Fri 9-22' }];
    const result = migratePreferences({ version: CURRENT_PREFERENCES_VERSION, places, homeLocation: { name: 'Old', latitude: 1, longitude: 1 } });
    expect(result.places).toEqual(places);
  });

  it('drops invalid and duplicate old crags without throwing', () => {
    const c = (name: string) => ({ name, latitude: 47, longitude: 8 });
    const result = migratePreferences({
      version: CURRENT_PREFERENCES_VERSION,
      crags: [c('A'), { name: 'Bad', latitude: 99, longitude: 0 }, c('A'), c('B'), 'not an object', 42],
    });
    expect(result.places.map((x) => x.name)).toEqual(['A', 'B']);
  });

  it('an old home location that is not a valid place is simply not a home', () => {
    const badShapes = [{ latitude: 48, longitude: 11 }, { name: 'Nowhere', latitude: 95, longitude: 11 }, { name: 'Nowhere', latitude: 48, longitude: 200 }, { name: '', latitude: 48, longitude: 11 }, 'not an object', 42, null];
    for (const bad of badShapes) expect(migratePreferences({ version: CURRENT_PREFERENCES_VERSION, homeLocation: bad }).places).toEqual([]);
  });

  it('accepts boundary-valid coordinates (poles and the antimeridian)', () => {
    const location = { name: 'North Pole', latitude: 90, longitude: -180 };
    expect(migratePreferences({ version: CURRENT_PREFERENCES_VERSION, homeLocation: location }).places).toEqual([{ ...location, kind: 'home' }]);
  });
});

describe('timer toggles', () => {
  it('each defaults independently and is preserved when explicitly set', () => {
    const result = migratePreferences({
      version: CURRENT_PREFERENCES_VERSION,
      timerVibrateEnabled: false,
      timerKeepAwakeEnabled: true,
      // timerBeepEnabled omitted - should default
    });
    expect(result.timerVibrateEnabled).toBe(false);
    expect(result.timerKeepAwakeEnabled).toBe(true);
    expect(result.timerBeepEnabled).toBe(true);
  });
});

describe('homeSections', () => {
  it('defaults to every known section, visible, in the fixed plan order', () => {
    const result = migratePreferences({ version: CURRENT_PREFERENCES_VERSION });
    expect(result.homeSections).toEqual(DEFAULT_HOME_SECTIONS);
  });

  it('preserves a valid, fully-custom order and per-section visibility', () => {
    const custom = [
      ...DEFAULT_HOME_SECTIONS.slice(0, 2),
      { id: 'weather' as const, visible: false },
      ...DEFAULT_HOME_SECTIONS.slice(2).filter((s) => s.id !== 'weather'),
    ];
    const result = migratePreferences({ version: CURRENT_PREFERENCES_VERSION, homeSections: custom });
    expect(result.homeSections).toEqual(custom);
  });

  it('drops an unrecognised section id rather than keeping it', () => {
    const result = migratePreferences({
      version: CURRENT_PREFERENCES_VERSION,
      homeSections: [{ id: 'somethingThatNoLongerExists', visible: true }, ...DEFAULT_HOME_SECTIONS],
    });
    expect(result.homeSections).toEqual(DEFAULT_HOME_SECTIONS);
  });

  it('drops a duplicate id, keeping only the first occurrence', () => {
    const result = migratePreferences({
      version: CURRENT_PREFERENCES_VERSION,
      homeSections: [{ id: 'weather', visible: false }, { id: 'weather', visible: true }],
    });
    expect(result.homeSections.filter((s) => s.id === 'weather')).toEqual([{ id: 'weather', visible: false }]);
  });

  it('adds a section missing from a partial list, visible by default, rather than letting it disappear', () => {
    const partial = [{ id: 'weather' as const, visible: false }, { id: 'progress' as const, visible: true }];
    const result = migratePreferences({ version: CURRENT_PREFERENCES_VERSION, homeSections: partial });
    const ids = result.homeSections.map((s) => s.id);
    // The saved sections keep their own relative order and visibility...
    expect(ids.indexOf('weather')).toBeLessThan(ids.indexOf('progress'));
    expect(result.homeSections.find((s) => s.id === 'weather')!.visible).toBe(false);
    // ...and every added one is visible.
    expect(result.homeSections.filter((s) => s.id !== 'weather').every((s) => s.visible)).toBe(true);
    expect(result.homeSections).toHaveLength(HOME_SECTION_IDS.length);
    for (const id of HOME_SECTION_IDS) {
      expect(result.homeSections.some((s) => s.id === id)).toBe(true);
    }
  });

  it('falls back to the full default list for garbage input, never throwing', () => {
    for (const bad of ['not an array', 42, null, [{ noId: true }], [1, 2, 3]]) {
      const result = migratePreferences({ version: CURRENT_PREFERENCES_VERSION, homeSections: bad });
      expect(result.homeSections).toEqual(DEFAULT_HOME_SECTIONS);
    }
  });
});

describe('aiSharing', () => {
  it('defaults to Training Blocks/Competitions/Outdoor Ascents on, Readiness & Daily Metrics/Pain Logs off', () => {
    expect(migratePreferences({ version: CURRENT_PREFERENCES_VERSION }).aiSharing).toEqual(DEFAULT_AI_SHARING);
  });

  it('round-trips a fully-set current-version value', () => {
    const custom = { trainingBlocks: false, competitions: false, readinessMetrics: true, painLogs: true, outdoorAscents: false, notes: false };
    expect(migratePreferences({ version: CURRENT_PREFERENCES_VERSION, aiSharing: custom }).aiSharing).toEqual(custom);
  });

  it('defaults each field independently rather than discarding the whole object over one bad field', () => {
    const result = migratePreferences({
      version: CURRENT_PREFERENCES_VERSION,
      aiSharing: { trainingBlocks: false, competitions: 'yes', readinessMetrics: true },
    });
    expect(result.aiSharing).toEqual({
      trainingBlocks: false, // valid, preserved
      competitions: true, // invalid type, defaulted
      readinessMetrics: true, // valid, preserved
      painLogs: false, // missing, defaulted
      outdoorAscents: true, // missing, defaulted
      notes: true, // missing (a blob from before notes existed), defaulted
    });
  });

  it('falls back to the full default object for garbage input, never throwing', () => {
    for (const bad of ['not an object', 42, null, []]) {
      const result = migratePreferences({ version: CURRENT_PREFERENCES_VERSION, aiSharing: bad });
      expect(result.aiSharing).toEqual(DEFAULT_AI_SHARING);
    }
  });
});

describe('addedExerciseTarget', () => {
  it("defaults to 'none' for a blob written before the setting existed, keeping every other field", () => {
    const result = migratePreferences({
      version: CURRENT_PREFERENCES_VERSION,
      textScale: 'lg',
      planFormat: 'weekly',
    });
    expect(result.addedExerciseTarget).toBe('none');
    expect(result.textScale).toBe('lg');
    // planFormat was retired with the AI change-set contract - dropped, not kept.
    expect('planFormat' in result).toBe(false);
  });

  it("keeps an explicit 'mirror'", () => {
    const result = migratePreferences({
      version: CURRENT_PREFERENCES_VERSION,
      addedExerciseTarget: 'mirror',
    });
    expect(result.addedExerciseTarget).toBe('mirror');
  });

  it('rejects an unknown value rather than storing it', () => {
    const result = migratePreferences({
      version: CURRENT_PREFERENCES_VERSION,
      addedExerciseTarget: 'zeroes',
    });
    expect(result.addedExerciseTarget).toBe('none');
  });
});

describe('new home sections land next to their neighbours', () => {
  it('inserts a section missing from a saved order after the section that precedes it by default', () => {
    // A saved order that lacks one row, with the user's own reordering.
    const saved = HOME_SECTION_IDS.filter((id) => id !== 'progress').map((id) => ({ id, visible: true })).reverse();
    const result = migratePreferences({ version: CURRENT_PREFERENCES_VERSION, homeSections: saved });
    const ids = result.homeSections.map((s) => s.id);
    expect(ids.indexOf('progress')).toBe(ids.indexOf('competition') + 1);
    expect(ids).toHaveLength(HOME_SECTION_IDS.length);
  });
});

describe('sendsChartCounts', () => {
  it('defaults to showing counts, including for a blob written before the setting existed', () => {
    expect(defaultPreferences().sendsChartCounts).toBe(true);
    expect(migratePreferences({ version: CURRENT_PREFERENCES_VERSION }).sendsChartCounts).toBe(true);
  });

  it('keeps a saved choice and ignores a malformed one', () => {
    expect(migratePreferences({ version: CURRENT_PREFERENCES_VERSION, sendsChartCounts: false }).sendsChartCounts).toBe(false);
    expect(migratePreferences({ version: CURRENT_PREFERENCES_VERSION, sendsChartCounts: 'no' }).sendsChartCounts).toBe(true);
  });
});

describe('analyticsSections / quickLogActions', () => {
  it('default to everything visible in the fixed order', () => {
    expect(migratePreferences({ version: CURRENT_PREFERENCES_VERSION }).analyticsSections.map((s) => s.id)).toEqual([...ANALYTICS_SECTION_IDS]);
    expect(migratePreferences({ version: CURRENT_PREFERENCES_VERSION }).quickLogActions.every((a) => a.visible)).toBe(true);
  });

  it('keep a saved order and visibility, repairing unknown and missing entries', () => {
    const result = migratePreferences({
      version: CURRENT_PREFERENCES_VERSION,
      quickLogActions: [{ id: 'send', visible: true }, { id: 'gone', visible: true }, { id: 'pain', visible: false }],
    });
    // Missing ids go right after the id that precedes them by default:
    // bodyweight after pain, benchmark after send.
    expect(result.quickLogActions).toEqual([
      { id: 'send', visible: true },
      { id: 'benchmark', visible: true },
      { id: 'pain', visible: false },
      { id: 'bodyweight', visible: true },
    ]);
  });
});

describe('aiHistory', () => {
  it('defaults to two weeks in full and eight summarised', () => {
    expect(migratePreferences({ version: CURRENT_PREFERENCES_VERSION }).aiHistory).toEqual({ fullWeeks: 2, summaryWeeks: 8 });
  });

  it('repairs each field on its own, and only to a listed option', () => {
    const result = migratePreferences({ version: CURRENT_PREFERENCES_VERSION, aiHistory: { fullWeeks: 5, summaryWeeks: 12 } });
    expect(result.aiHistory).toEqual({ fullWeeks: 2, summaryWeeks: 12 });
    expect(migratePreferences({ version: CURRENT_PREFERENCES_VERSION, aiHistory: 'x' }).aiHistory).toEqual({ fullWeeks: 2, summaryWeeks: 8 });
  });
});

describe('navLabels and welcomeDone', () => {
  it('a fresh install gets no labels and the welcome screens', () => {
    const result = migratePreferences(undefined);
    expect(result.navLabels).toBe(false);
    expect(result.welcomeDone).toBe(false);
  });

  it('a blob saved before welcomeDone existed is a returning user, never welcomed again', () => {
    const { welcomeDone: _w, navLabels: _n, ...older } = defaultPreferences();
    const result = migratePreferences(older);
    expect(result.welcomeDone).toBe(true);
    expect(result.navLabels).toBe(false);
  });

  it('keeps an explicit choice', () => {
    const result = migratePreferences({ ...defaultPreferences(), navLabels: true, welcomeDone: false });
    expect(result.navLabels).toBe(true);
    expect(result.welcomeDone).toBe(false);
  });
});

describe('navMode', () => {
  it('defaults to automatic, and an older blob gets it too - including one that only has the old navStyle, which was a default and not a choice', () => {
    expect(defaultPreferences().navMode).toBe('auto');
    const { navMode: _n, ...older } = defaultPreferences();
    expect(migratePreferences(older).navMode).toBe('auto');
    expect(migratePreferences({ ...older, navStyle: 'drawer' }).navMode).toBe('auto');
  });
  it('keeps a chosen drawer or bottom bar, and repairs anything else', () => {
    expect(migratePreferences({ ...defaultPreferences(), navMode: 'bar' }).navMode).toBe('bar');
    expect(migratePreferences({ ...defaultPreferences(), navMode: 'drawer' }).navMode).toBe('drawer');
    expect(migratePreferences({ ...defaultPreferences(), navMode: 'sidebar' as never }).navMode).toBe('auto');
  });
});

describe('hiddenFindings', () => {
  it('defaults to none and keeps a repaired list', () => {
    expect(defaultPreferences().hiddenFindings).toEqual([]);
    expect(migratePreferences({ version: CURRENT_PREFERENCES_VERSION, hiddenFindings: ['a', 'a', 7, 'b'] }).hiddenFindings).toEqual(['a', 'b']);
    expect(migratePreferences({ version: CURRENT_PREFERENCES_VERSION, hiddenFindings: 'a' }).hiddenFindings).toEqual([]);
  });
});

describe('aiDetail', () => {
  it('defaults to standard recovery and a weekly summary of other training', () => {
    expect(migratePreferences({ version: CURRENT_PREFERENCES_VERSION }).aiDetail).toEqual({ recovery: 'standard', otherTraining: 'summary', fields: { pace: true, zones: true, effect: true, terrain: false, vo2max: true, sleepStages: true } });
  });

  it('repairs each field on its own, and only to a listed option', () => {
    expect(migratePreferences({ version: CURRENT_PREFERENCES_VERSION, aiDetail: { recovery: 'full', otherTraining: 'x', fields: { pace: false, terrain: 'yes' } } }).aiDetail).toEqual({ recovery: 'full', otherTraining: 'summary', fields: { pace: false, zones: true, effect: true, terrain: false, vo2max: true, sleepStages: true } });
    expect(migratePreferences({ version: CURRENT_PREFERENCES_VERSION, aiDetail: 'x' }).aiDetail).toEqual({ recovery: 'standard', otherTraining: 'summary', fields: { pace: true, zones: true, effect: true, terrain: false, vo2max: true, sleepStages: true } });
  });
});

describe("habits (data 3.40) in the preferences", () => {
  it("reads the Habits, goals and food sharing switch, absent = on", () => {
    expect(aiSharingOn(migratePreferences({ version: CURRENT_PREFERENCES_VERSION }).aiSharing, 'nutrition')).toBe(true);
    const off = migratePreferences({ version: CURRENT_PREFERENCES_VERSION, aiSharing: { nutrition: false } }).aiSharing;
    expect(off.nutrition).toBe(false);
    expect(migratePreferences({ version: CURRENT_PREFERENCES_VERSION, aiSharing: { nutrition: 'yes' } }).aiSharing.nutrition).toBeUndefined();
  });
});

describe('Home as a Today hub (4.6): the sixteen cards become two switchable cards and the rows', () => {
  const OLD = ['checklist', 'readiness', 'alerts', 'today', 'timer', 'metrics', 'habits', 'fatigue', 'thisWeek', 'weekRecap', 'trainingBlock', 'competition', 'progress', 'recentActivity', 'weather', 'crags'];
  const old = (hidden: string[] = [], order = OLD) => order.map((id) => ({ id, visible: !hidden.includes(id) }));
  const migrated = (homeSections: unknown, more = {}) => migratePreferences({ version: CURRENT_PREFERENCES_VERSION, homeSections, ...more });
  const shown = (homeSections: unknown, more = {}) => migrated(homeSections, more).homeSections.filter((s) => s.visible).map((s) => s.id);

  it('has the cards first, then the rows', () => {
    expect([...HOME_SECTION_IDS]).toEqual(['checkIn', 'thisWeek', 'weekRecap', 'trainingBlock', 'competition', 'progress', 'recentActivity', 'weather', 'timer']);
  });
  it('gives an untouched old layout the new default order', () => {
    expect(migrated(old()).homeSections).toEqual(DEFAULT_HOME_SECTIONS);
  });
  it('keeps the order and the hidden cards someone chose, as rows', () => {
    const order = [...OLD].reverse();
    expect(migrated(old(['progress'], order)).homeSections).toEqual([
      { id: 'checkIn', visible: true }, { id: 'thisWeek', visible: true },
      { id: 'weather', visible: true }, { id: 'recentActivity', visible: true }, { id: 'progress', visible: false }, { id: 'competition', visible: true },
      { id: 'trainingBlock', visible: true }, { id: 'weekRecap', visible: true }, { id: 'timer', visible: true },
    ]);
    expect(shown(old(['weekRecap', 'thisWeek']))).toEqual(['checkIn', 'trainingBlock', 'competition', 'progress', 'recentActivity', 'weather', 'timer']);
  });
  it('makes one row of weather and crags, hidden only when both were', () => {
    expect(shown(old(['weather']))).toContain('weather');
    expect(shown(old(['crags']))).toContain('weather');
    expect(shown(old(['weather', 'crags']))).not.toContain('weather');
  });
  it('hides Check in only when metrics, habits and the pain question were all off', () => {
    expect(shown(old(['metrics', 'habits']))).toContain('checkIn');
    expect(shown(old(['metrics', 'habits']), { painCheckIns: { home: false } })).not.toContain('checkIn');
    expect(shown(old(['metrics']), { painCheckIns: { home: false } })).toContain('checkIn');
  });
  it('keeps the two cards on top whatever the list says', () => {
    const ids = migrated([...DEFAULT_HOME_SECTIONS].reverse()).homeSections.map((s) => s.id);
    expect(ids.slice(0, 2)).toEqual(['checkIn', 'thisWeek']);
    expect(ids[2]).toBe('timer');
  });
  it('is stable: migrating the result changes nothing', () => {
    const once = migrated(old(['progress', 'crags', 'weather'], [...OLD].reverse()));
    expect(migratePreferences(JSON.parse(JSON.stringify(once)))).toEqual(once);
  });
  it('drops the per-card switches, the folded cards, Simple Home, the fatigue chart style and the list lengths, and keeps the rest', () => {
    const p = migrated(old(), {
      homeDetails: { 'weather.frictionNumber': true }, homeCollapsed: ['today'], simpleHome: false, fatigueChartStyle: 'radar',
      tunables: { 'home.recentActivityCount': 8, 'home.progressBenchmarks': 8, 'fatigue.halfLifeDays': 5 }, hiddenFindings: ['x'],
    });
    for (const k of ['homeDetails', 'homeCollapsed', 'simpleHome', 'fatigueChartStyle']) expect(k in p).toBe(false);
    expect(Object.keys(p.tunables).filter((k) => k.startsWith('home.'))).toEqual([]);
    expect(p.tunables['fatigue.halfLifeDays']).toBe(5);
    expect(p.hiddenFindings).toEqual(['x']);
  });
});
