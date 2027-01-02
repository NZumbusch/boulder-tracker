<script lang="ts">
  /**
   * The Plan screen's calendar view - an alternative to the block grid and
   * week card, not a replacement. Day and Week show the sessions on an hour
   * grid with their exercises; Month and Year are overviews you tap down
   * from. Everything is drawn from the same plan the block view edits
   * (`getWeekPlanView`), so a finished live session shows up here with the
   * time it actually took.
   */
  import { type MovedSession } from '../../lib/planning/sessionDay';
  import { sessionOutcome } from '../../lib/analytics/adherence';
  import { layout } from '../../lib/navigation/layoutMode.svelte';
  import Icon from '@iconify/svelte';
  import { onDestroy, onMount, tick } from 'svelte';
  import { planFocus } from '../../lib/plan/planFocus';
  import { flashSession } from '../../lib/plan/flash';
  import { toUtcDayIndex, weekIdOfIso } from '../../lib/dateUtils';
  import { trainingState } from '../../lib/state.svelte';
  import { swipePaging, type SwipeDirection } from '../../lib/analytics/swipe';
  import { weekStartDay } from '../../lib/analytics/range';
  import { localDayIndex, dayIndexToIso } from '../../lib/analytics/recoverySeries';
  import { openWorkout } from '../../lib/workoutModal.svelte';
  import {
    DAY_MS, dayNameOf, sessionsByDay, toCalendarSession, weekIdOfDayIndex, type CalendarSession,
  } from '../../lib/planning/calendarEvents';
  import { deviceCalendar } from '../../lib/calendar/deviceCalendar.svelte';
  import { eventsByDay } from '../../lib/calendar/deviceEvents';
  import CalendarTimeGrid from './CalendarTimeGrid.svelte';
  import CalendarMonth from './CalendarMonth.svelte';
  import CalendarAgenda from './CalendarAgenda.svelte';
  import EventSheet from './EventSheet.svelte';
  import SessionPreviewSheet from './SessionPreviewSheet.svelte';
  import ActivitySheet from '../history/ActivitySheet.svelte';
  import { importedOnCalendar } from '../../lib/planning/calendarActivities';
  import type { DeviceEvent } from '../../lib/calendar/deviceEvents';
  import { phaseMarks } from '../../lib/planning/phaseStrip';
  import { openPhases } from '../../lib/plan/phasesPage.svelte';
  import { goalsByDay } from '../../lib/planning/goalBars';
  import { headerBars } from '../../lib/planning/headerBars';
  import CalendarOptions from './CalendarOptions.svelte';
  import { NEUTRAL_HEX } from '../../lib/calendar/eventColor';
  import type { DayOfWeek, ExternalActivity, Workout } from '../../lib/types';
  import { formatDay, formatDayRange, formatMonth, formatIsoWeek, utcDayIso } from '../../lib/format';

  type Mode = 'day' | 'week' | 'month' | 'year';
  const MODES: { id: Mode; label: string }[] = [
    { id: 'day', label: 'Day' }, { id: 'week', label: 'Week' }, { id: 'month', label: 'Month' }, { id: 'year', label: 'Year' },
  ];
  const MODE_KEY = 'plan.calendarMode';
  const FOCUS_KEY = 'plan.calendarFocusSessions';

  let { onAdd, onEditPhase, onShowWeeks }: { onAdd: (weekId: string, day: DayOfWeek, startTime?: string) => void; onEditPhase?: (isoDate: string) => void; onShowWeeks?: () => void } = $props();

  function storedMode(): Mode {
    try {
      const v = localStorage.getItem(MODE_KEY);
      if (v === 'day' || v === 'week' || v === 'month' || v === 'year') return v;
    } catch { /* storage can be unavailable; the default is fine */ }
    return 'week';
  }

  /** Day, Week and Month: phone-calendar events all grey and sessions in their category's colour, so the sessions stand out. Per viewer, remembered. */
  let focusSessions = $state((() => { try { return localStorage.getItem(FOCUS_KEY) !== '0'; } catch { return true; } })());
  function setFocus(on: boolean) {
    focusSessions = on;
    try { localStorage.setItem(FOCUS_KEY, on ? '1' : '0'); } catch { /* per-viewer convenience only */ }
  }
  let optionsOpen = $state(false);
  /** Narrow phones: no phase names under the strip (the strip itself stays). */
  let viewportW = $state(typeof window === 'undefined' ? 1024 : window.innerWidth);

  const today = $derived(localDayIndex(trainingState.today));
  let mode = $state<Mode>(storedMode());
  // Opens on the day or session you touched in the Weeks view, else on the week it had selected, else today.
  const arrival = planFocus.take('calendar');
  const selected = trainingState.selectedWeekId;
  let focus = $state(
    arrival
      ? toUtcDayIndex(arrival.day)
      : selected && selected !== trainingState.currentWeekId ? (weekStartDay(selected) ?? localDayIndex(trainingState.today)) : localDayIndex(trainingState.today),
  );
  // Bring that session (or the first one of the day) into view and flash it once the grid has laid out.
  onMount(() => {
    if (!arrival) return;
    const timer = setTimeout(() => {
      const dayIdx = toUtcDayIndex(arrival.day);
      const root = document.querySelector<HTMLElement>(`[data-calendar-day="${dayIdx}"]`);
      const id = arrival.sessionId ?? root?.querySelector<HTMLElement>('[data-session-id]')?.dataset.sessionId;
      if (id) flashSession(document.body, id);
      else if (root) { root.scrollIntoView({ block: 'center' }); flashSession(root); }
    }, 200);
    return () => clearTimeout(timer);
  });

  // Back in the block view, the week being looked at stays selected.
  // The block grid shows 50 weeks around "now" per page - move it to the page that holds the week.
  onDestroy(() => {
    // The day to hand back: the session you opened here, else the day in Day view; in Week, Month and Year only the week counts.
    const own = planFocus.peek();
    // A session opened here counts only while you are still in its week (you may have paged on since).
    const ownDay = own?.from === 'calendar' && weekIdOfIso(own.day) === weekIdOfDayIndex(focus) ? toUtcDayIndex(own.day) : undefined;
    // Nothing touched here: hand back what you arrived on, while you are still in that week.
    const kept = ownDay === undefined && arrival && weekIdOfIso(arrival.day) === weekIdOfDayIndex(focus) ? arrival : undefined;
    const day = ownDay ?? (kept ? toUtcDayIndex(kept.day) : mode === 'day' ? focus : undefined);
    if (ownDay === undefined && day !== undefined) planFocus.set('calendar', dayIndexToIso(day), kept?.sessionId);
    if (day !== undefined) focus = day;
    const id = weekIdOfDayIndex(focus);
    trainingState.selectedWeekId = id;
    const here = weekStartDay(trainingState.currentWeekId);
    const there = weekStartDay(id);
    if (here !== undefined && there !== undefined) trainingState.weekOffset = Math.floor(((there - here) / 7 + 25) / 50);
  });

  function setMode(m: Mode) {
    mode = m;
    try { localStorage.setItem(MODE_KEY, m); } catch { /* per-viewer convenience only */ }
  }

  const utc = (day: number) => new Date(day * DAY_MS);
  const focusDate = $derived(utc(focus));
  const weekStart = $derived(focus - ((((focus + 3) % 7) + 7) % 7));
  const year = $derived(focusDate.getUTCFullYear());
  const month = $derived(focusDate.getUTCMonth());
  const firstOfMonth = (y: number, m: number) => Math.floor(Date.UTC(y, m, 1) / DAY_MS);

  /** First and last day the current view needs sessions for. */
  const range = $derived.by((): [number, number] => {
    if (mode === 'day') return [focus, focus];
    if (mode === 'week') return [weekStart, weekStart + 6];
    if (mode === 'month') return [firstOfMonth(year, month), firstOfMonth(year, month + 1) - 1];
    return [firstOfMonth(year, 0), firstOfMonth(year + 1, 0) - 1];
  });

  // A session is fetched by its week but drawn on the day it happened, which
  // can be another week - so look a week either side of what is shown.
  /** Imported activities in the days shown, and the planned sessions they took the place of. */
  const imported = $derived(
    trainingState.tunableOn('plan.calendarActivities') && trainingState.externalActivities.length > 0
      ? importedOnCalendar({
          activities: trainingState.externalActivities,
          from: range[0],
          to: range[1],
          workoutsOnDays: (days) => trainingState.workoutsOnDays(days),
          label: (w) => w.notes || 'Session',
          text: (w) => trainingState.sessionText(w),
        })
      : { sessions: [], replaced: new Set<string>() },
  );
  /** Settings -> Plan calendar -> Hide missed sessions: only hidden here, still in the data and every count. */
  const hideMissed = $derived(trainingState.tunableOn('plan.hideMissed'));
  const todayDay = $derived(toUtcDayIndex(trainingState.todayIso));
  const sessions = $derived.by(() => {
    const [from, to] = range;
    const seen = new Map<string, CalendarSession>();
    const running = trainingState.sessionStore;
    for (let d = from - 7; d <= to + 7; d += 7) {
      for (const w of trainingState.getWeekPlanView(weekIdOfDayIndex(d)).shown) {
        const s = toCalendarSession(w, trainingState.learnedDurations, running.isRunning(w.id) ? running.elapsedMinutes : undefined);
        if (s && s.day >= from && s.day <= to && !(w.status === 'planned' && imported.replaced.has(w.id)) && !(hideMissed && sessionOutcome(w, { today: todayDay, doneByImport: trainingState.doneByImportIds }) === 'missed')) seen.set(w.id, s);
      }
    }
    return [...seen.values(), ...imported.sessions];
  });
  /** Sessions done on another day than planned, by the day they were planned for (Day and Week draw them as a faint outline). */
  const movedByDay = $derived.by(() => {
    const map = new Map<number, MovedSession[]>();
    if (mode !== 'day' && mode !== 'week') return map;
    for (const m of trainingState.movedSessions(range[0], range[1])) map.set(m.from, [...(map.get(m.from) ?? []), m]);
    return map;
  });
  let root = $state<HTMLElement>();
  /** Goes to the day a moved session was done and flashes it there. */
  async function goToMoved(m: MovedSession) {
    focus = m.to;
    await tick();
    flashSession(root, m.workout.id);
  }
  const faded = (s: CalendarSession) => !!s.workout.planB && !s.workout.planB.active;
  const byDay = $derived(sessionsByDay(sessions));
  /** Overviews count only the sessions that count - the Plan B side not chosen stays out of them. */
  const countedByDay = $derived(sessionsByDay(sessions.filter((s) => !faded(s))));
  const noDayCount = $derived(
    mode === 'week' ? trainingState.getWeekPlanView(weekIdOfDayIndex(weekStart)).shown.filter((w) => w.status === 'planned' && !w.dayOfWeek).length : 0,
  );

  // The phone's calendar, when switched on (Settings -> Phone calendar). The year overview doesn't show events.
  $effect(() => {
    void deviceCalendar.version;
    const [from, to] = range;
    if (mode === 'year') deviceCalendar.events = [];
    else void deviceCalendar.load(from, to);
  });
  const eventDays = $derived(eventsByDay(deviceCalendar.events.filter((e) => e.day >= range[0] && e.day <= range[1])));

  const label = $derived.by(() => {
    if (mode === 'day') return formatDay(dayIndexToIso(focus), { weekday: 'short' });
    if (mode === 'week') return formatDayRange(dayIndexToIso(weekStart), dayIndexToIso(weekStart + 6));
    if (mode === 'month') return formatMonth(utcDayIso(focusDate));
    return String(year);
  });
  /** Always something under the title, so the header keeps its height from view to view: the week (Day, Week) or the totals (Month, Year). */
  const sublabel = $derived.by(() => {
    // The ISO week with its own year: 2026-W53 runs into January, and is still 2026's week 53.
    if (mode === 'day' || mode === 'week') return formatIsoWeek(weekIdOfDayIndex(mode === 'day' ? focus : weekStart));
    const counted = sessions.filter((s) => !faded(s));
    const done = counted.filter((s) => s.done).length;
    return counted.length === 0 ? 'Nothing planned' : `${done} done · ${counted.length - done} planned`;
  });

  function step(direction: SwipeDirection) {
    const sign = direction === 'next' ? 1 : -1;
    if (mode === 'day') focus += sign;
    else if (mode === 'week') focus += sign * 7;
    else if (mode === 'month') focus = firstOfMonth(year, month + sign);
    else focus = firstOfMonth(year + sign, month);
  }
  const isHere = $derived(
    mode === 'day' ? focus === today : mode === 'week' ? weekStart === today - ((((today + 3) % 7) + 7) % 7)
      : mode === 'month' ? year === utc(today).getUTCFullYear() && month === utc(today).getUTCMonth() : year === utc(today).getUTCFullYear(),
  );

  /** The phone-calendar event whose details are open. */
  let eventOpen = $state<DeviceEvent | null>(null);
  function openDay(day: number) { focus = day; setMode('day'); }
  function openMonth(m: number) { focus = firstOfMonth(year, m); setMode('month'); }
  /** A tap on a session shows its preview first; Open there goes into the full session. */
  let preview = $state<{ session: CalendarSession; siblings: CalendarSession[] } | null>(null);
  /** The imported activity whose details are open. */
  let activityOpen = $state<ExternalActivity | null>(null);
  function open(s: CalendarSession, siblings: CalendarSession[]) {
    if (s.activity) { activityOpen = s.activity; return; }
    planFocus.set('calendar', dayIndexToIso(s.day), s.workout.id);
    preview = { session: s, siblings };
  }
  function openFull() {
    if (!preview) return;
    const { session, siblings } = preview;
    preview = null;
    openWorkout(session.workout, 'view', false, siblings.map((x) => x.workout));
  }
  /** A new session on a day, at a time when the tap was on the hour grid. */
  function addAt(day: number, startMin?: number) {
    const time = startMin === undefined ? undefined : `${String(Math.floor(startMin / 60)).padStart(2, '0')}:${String(startMin % 60).padStart(2, '0')}`;
    onAdd(weekIdOfDayIndex(day), dayNameOf(day), time);
  }
  /** A planned session dragged to another day or time: saved there (the session alone - the rest of its week is untouched). */
  async function moveSession(s: CalendarSession, day: number, startMin?: number) {
    const dayName = dayNameOf(day);
    const weekId = weekIdOfDayIndex(day);
    const startTime = startMin === undefined ? s.workout.startTime : `${String(Math.floor(startMin / 60)).padStart(2, '0')}:${String(startMin % 60).padStart(2, '0')}`;
    if (s.workout.dayOfWeek === dayName && s.workout.weekId === weekId && s.workout.startTime === startTime) return;
    await trainingState.saveWorkoutQuiet({ ...($state.snapshot(s.workout) as Workout), weekId, dayOfWeek: dayName, startTime });
  }
  const addDay = $derived(mode === 'week' && !(focus >= weekStart && focus <= weekStart + 6) ? weekStart : focus);
  /** The screen's +: a session on the focused day (the first day shown, when the focus has paged out of the week). */
  export function addAtFocus() {
    addAt(addDay);
  }
  /** Its weekday, for the button's name. */
  export function addDayName(): DayOfWeek {
    return dayNameOf(addDay);
  }
  /** Hour columns or list, from the two settings behind it. Choosing the columns also turns off the phone's list default. */
  function setWeekLayout(layoutChoice: 'grid' | 'list') {
    trainingState.setTunable('plan.weekAgenda', layoutChoice === 'list');
    if (layoutChoice === 'grid') trainingState.setTunable('plan.weekListOnPhone', false);
  }
  const agenda = $derived(trainingState.tunableOn('plan.weekAgenda') || (!layout.wide && trainingState.tunableOn('plan.weekListOnPhone')));
  /** The phase on each day shown (Settings -> Plan calendar). Month and Year draw it as a line along each week row. */
  const phases = $derived(
    trainingState.tunableOn('plan.calendarPhases')
      ? phaseMarks(trainingState.trainingBlocks, trainingState.shownPhases, Array.from({ length: range[1] - range[0] + 1 }, (_, i) => range[0] + i))
      : new Map(),
  );
  /** Trips and competitions among the days shown (not in the year overview). */
  const shownDays = $derived(Array.from({ length: range[1] - range[0] + 1 }, (_, i) => range[0] + i));
  const goalsOnDays = $derived(mode === 'year' ? new Map() : goalsByDay(trainingState.goals, shownDays));
  const phaseNames = $derived(trainingState.tunableOn('plan.calendarPhaseNames') && viewportW >= 380);
  const phaseTint = $derived(phases.size > 0 && trainingState.tunableOn('plan.calendarPhaseTint'));
  const focused = $derived(focusSessions && mode !== 'year');
  const byCategory = $derived(trainingState.tunableOn('plan.calendarCategoryColors'));
  const eventColor = (e: DeviceEvent) => (focused ? NEUTRAL_HEX : deviceCalendar.colorOf(e));
  /** Trips, competitions and the phone's all-day / multi-day events as bars over the days shown. */
  const bars = $derived(headerBars(mode === 'year' ? [] : trainingState.goals, deviceCalendar.events.filter((e) => e.day >= range[0] && e.day <= range[1]), shownDays));
  const isRunning = (s: CalendarSession) => trainingState.sessionStore.isRunning(s.workout.id);
</script>

<svelte:window bind:innerWidth={viewportW} />

<!-- The header keeps its height in every view, so the box below never moves when you switch Day / Week / Month / Year. -->
<div bind:this={root} class="space-y-3 short:space-y-2 touch-pan-y {trainingState.tunableOn('plan.highContrast') ? 'cal-hc' : ''} {trainingState.tunableOn('plan.eventEdges') ? 'cal-edges' : ''}" use:swipePaging={step}>
  <!-- On a landscape phone (little height) the two header rows become one, so the calendar gets the screen. -->
  <div class="flex flex-col gap-3 short:flex-row short:items-center short:gap-3">
  <div class="flex items-start justify-between gap-2 min-h-[3rem] short:contents">
    <div class="min-w-0 short:order-1 short:flex-1">
      <h3 class="text-title text-content truncate leading-tight">{label}</h3>
      <p class="text-caption text-content-subtle truncate min-h-4">{sublabel}</p>
    </div>
    <div class="flex items-center gap-0.5 shrink-0 short:order-3">
      <button onclick={() => step('prev')} class="tap p-1.5 text-content-subtle hover:text-content rounded-control hover:bg-surface-elevated transition-colors" aria-label="Previous {mode}">
        <Icon icon="ic:baseline-chevron-left" class="text-lg" />
      </button>
      {#if !isHere}<button onclick={() => (focus = today)} class="btn-quiet px-2 text-caption rounded-control hover:bg-surface-elevated text-primary">Today</button>{/if}
      <button onclick={() => step('next')} class="tap p-1.5 text-content-subtle hover:text-content rounded-control hover:bg-surface-elevated transition-colors" aria-label="Next {mode}">
        <Icon icon="ic:baseline-chevron-right" class="text-lg" />
      </button>
    </div>
  </div>

  <div class="flex items-center justify-between gap-2 h-9 short:contents">
    <div class="flex bg-surface-elevated/50 p-0.5 rounded-control short:order-2" role="radiogroup" aria-label="Calendar view">
      {#each MODES as m (m.id)}
        <button
          role="radio"
          aria-checked={mode === m.id}
          onclick={() => setMode(m.id)}
          class="tap mode-btn px-2 min-[400px]:px-3 py-1.5 min-h-8 text-caption rounded-control transition-colors {mode === m.id ? 'bg-surface text-content shadow-sm' : 'text-content-subtle hover:text-content'}"
        >{m.label}</button>
      {/each}
    </div>
    {#if mode !== 'year'}
      <!-- Everything that tunes the view - week layout, focus on sessions, which phone calendars - behind one button. -->
      <button onclick={() => (optionsOpen = true)} class="tap relative p-1.5 rounded-control text-content-subtle hover:text-content hover:bg-surface-elevated transition-colors short:order-3" aria-label="View options" title="View options">
        <Icon icon="ic:baseline-tune" class="text-xl" />
        {#if focusSessions}<span class="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-primary" aria-hidden="true"></span>{/if}
      </button>
    {/if}
  </div>

  </div>

  <!-- Flat, like a calendar app: the grid runs edge to edge on the page, no panel, no border. -->
  {#if mode === 'week' && agenda}
    <CalendarAgenda
      days={Array.from({ length: 7 }, (_, i) => weekStart + i)}
      {byDay}
      events={eventDays}
      {today}
      exerciseTypes={trainingState.exerciseTypes}
      categories={trainingState.analyticsCategories}
      {isRunning}
      isFaded={faded}
      onOpen={open}
      onOpenEvent={(e) => (eventOpen = e)}
      onOpenGoal={(g) => openPhases({ goal: g.id })}
      moved={movedByDay}
      onPickMoved={goToMoved}
      {phases}
      {phaseNames}
      goals={goalsOnDays}
      exerciseList={trainingState.tunableOn('plan.exerciseList')}
      {eventColor}
      {byCategory}
    />
    {#if noDayCount > 0}
      <p class="text-caption text-content-subtle">{noDayCount} session{noDayCount === 1 ? '' : 's'} this week with no day - {#if onShowWeeks}<button onclick={onShowWeeks} class="text-primary underline underline-offset-2">set one in the Weeks view</button>{:else}set one in the Weeks view{/if}.</p>
    {/if}
  {:else if mode === 'day' || mode === 'week'}
    <CalendarTimeGrid
      days={mode === 'day' ? [focus] : Array.from({ length: 7 }, (_, i) => weekStart + i)}
      {byDay}
      events={eventDays}
      {today}
      exerciseTypes={trainingState.exerciseTypes}
      categories={trainingState.analyticsCategories}
      {isRunning}
      isFaded={faded}
      onOpen={open}
      onOpenEvent={(e) => (eventOpen = e)}
      onOpenGoal={(g) => openPhases({ goal: g.id })}
      moved={movedByDay}
      onPickMoved={goToMoved}
      onPickDay={openDay}
      onAdd={addAt}
      {phases}
      {phaseNames}
      onPickPhase={(day) => onEditPhase?.(dayIndexToIso(day))}
      {bars}
      {eventColor}
      {byCategory}
      {phaseTint}
      onMove={moveSession}
    />
    {#if sessions.length === 0 && movedByDay.size === 0}
      <div class="flex flex-col items-center gap-2 py-3">
        <p class="text-caption text-content-subtle">{mode === 'day' ? 'Nothing planned on this day.' : 'Nothing planned this week.'}</p>
      </div>
    {/if}
    {#if noDayCount > 0}
      <p class="text-caption text-content-subtle">{noDayCount} session{noDayCount === 1 ? '' : 's'} this week with no day - {#if onShowWeeks}<button onclick={onShowWeeks} class="text-primary underline underline-offset-2">set one in the Weeks view</button>{:else}set one in the Weeks view{/if}.</p>
    {/if}
  {:else if mode === 'month'}
    <CalendarMonth {year} {month} byDay={countedByDay} events={eventDays} {today} onPickDay={openDay} {phases} goals={goalsOnDays} exerciseTypes={trainingState.exerciseTypes} categories={trainingState.analyticsCategories} {eventColor} {byCategory} />
  {:else}
    <div class="grid grid-cols-2 min-[460px]:grid-cols-3 gap-x-3 gap-y-4 min-[700px]:grid-cols-4">
      {#each Array.from({ length: 12 }, (_, i) => i) as m (m)}
        <CalendarMonth {year} month={m} byDay={countedByDay} {today} mini onPickDay={openDay} onPickMonth={openMonth} {phases} />
      {/each}
    </div>
  {/if}

  {#if optionsOpen && mode !== 'year'}
    <CalendarOptions {mode} {agenda} {focusSessions} onLayout={setWeekLayout} onFocus={setFocus} onClose={() => (optionsOpen = false)} />
  {/if}
  {#if preview}
    <SessionPreviewSheet session={preview.session} onOpen={openFull} onClose={() => (preview = null)} />
  {/if}
  {#if activityOpen}
    <ActivitySheet activity={activityOpen} onClose={() => (activityOpen = null)} />
  {/if}
  {#if eventOpen}
    <EventSheet event={eventOpen} calendar={deviceCalendar.calendars.find((c) => c.id === eventOpen?.calendarId)} onClose={() => (eventOpen = null)} />
  {/if}
</div>

<style>
  /* Day / Week / Month / Year keep their look; the touch area grows up and down to 40px and not sideways, where the buttons touch. */
  .mode-btn::after { inset: -4px 0; }
</style>
