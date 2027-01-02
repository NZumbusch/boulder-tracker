<script lang="ts">
  /**
   * Training calendar: the days of the screen's range (4 weeks to a year; it has no range switch of its own), shaded
   * by that day's load against your training days over the past year (quarters: light, moderate, hard, very hard),
   * ending with the week the Analytics window ends in. Consistency and rest patterns at a glance; tap a day for its
   * sessions.
   */
  import { trainingState } from '../../lib/state.svelte';
  import { heatmap } from '../../lib/analytics/proMetrics';
  import { dailyLoadByDay, dayIndexToIso } from '../../lib/analytics/recoverySeries';
  import { toUtcDayIndex } from '../../lib/dateUtils';
  import { isTapPointer } from '../../lib/analytics/chartTips.svelte';
  import type { AnalyticsRange } from '../../lib/analytics/range';
  import ChartEmpty from './ChartEmpty.svelte';
  import { formatDay, formatMonth, utcDayIso } from '../../lib/format';

  let { endDay, today, range }: { endDay: number; today: number; range: AnalyticsRange } = $props();

  const lastDay = $derived(Math.min(endDay, today));
  const grid = $derived(heatmap(dailyLoadByDay(trainingState.workoutsForLoad), lastDay));
  // The screen's range decides how many weeks (2.18); the shades always compare with the past year, so a "hard day"
  // means the same whatever the range.
  const WEEKS: Record<AnalyticsRange, number> = { '4w': 4, '3m': 13, '6m': 26, '1y': 53 };
  const shown = $derived(grid.slice(-WEEKS[range]));
  const RANGE_TEXT: Record<AnalyticsRange, string> = { '4w': '4 weeks', '3m': '3 months', '6m': '6 months', '1y': 'year' };
  /** What each shade means, in load words: the training days' loads over the past year, in quarters. */
  const LEVEL_WORD = ['rest', 'light', 'moderate', 'hard', 'very hard'];
  const trainingDays = $derived(shown.flat().filter((d) => d.load > 0 && d.day <= lastDay).length);

  // Load is data, so the cells take the load series colour (src/series.css), not the action colour.
  const LEVEL_CLASS = ['bg-surface-elevated', 'bg-series-1/25', 'bg-series-1/45', 'bg-series-1/70', 'bg-series-1'];

  /**
   * A month label over the first column of each month. The first column's
   * month is only labelled if it has room before the next label, and a label
   * that would touch the one before it is left out.
   */
  const monthLabels = $derived.by(() => {
    const labels = shown.map((week, i) => {
      const d = new Date(week[0].day * 86400000);
      const prev = i > 0 ? new Date(shown[i - 1][0].day * 86400000) : null;
      return !prev || prev.getUTCMonth() !== d.getUTCMonth()
        ? formatMonth(utcDayIso(d), { month: 'short', year: false }).slice(0, 3)
        : '';
    });
    const next = labels.findIndex((l, i) => i > 0 && l);
    if (next !== -1 && next < 3) labels[0] = '';
    // A label needs room: three columns, or eight in a year's narrow columns (every other month).
    const room = shown.length > 30 ? 8 : 3;
    let lastKept = -Infinity;
    return labels.map((l, i) => {
      if (!l) return '';
      if (i - lastKept < room) return '';
      lastKept = i;
      return l;
    });
  });

  let selected = $state<number | null>(null);
  let gridEl = $state<HTMLElement | null>(null);
  const firstShown = $derived(shown[0]?.[0].day ?? 0);

  /** The cell under a pointer: the grid is one widget, so a finger dragged across it reads day after day. */
  function cellAt(e: PointerEvent): number | null {
    const el = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-day]') as HTMLElement | null;
    if (!el || !gridEl?.contains(el)) return null;
    const day = Number(el.dataset.day);
    return day > lastDay ? null : day;
  }
  function onPointer(e: PointerEvent) {
    // Hover only selects for a mouse; touch and pen select on a press or drag.
    if (!isTapPointer(e) || e.buttons > 0 || e.type === 'pointerdown') {
      const day = cellAt(e);
      if (day !== null) selected = e.type === 'pointerdown' && selected === day ? null : day;
    }
  }
  /** Arrow keys: left/right a week, up/down a day; Home/End the ends; Escape clears. */
  function onKey(e: KeyboardEvent) {
    const step = e.key === 'ArrowLeft' ? -7 : e.key === 'ArrowRight' ? 7 : e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
    if (e.key === 'Escape') { selected = null; return; }
    if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); selected = e.key === 'Home' ? firstShown : lastDay; return; }
    if (!step) return;
    e.preventDefault();
    selected = Math.max(firstShown, Math.min(lastDay, (selected ?? lastDay + (step > 0 ? 0 : 0)) + (selected === null ? 0 : step)));
  }
  const selectedInfo = $derived.by(() => {
    if (selected === null) return null;
    const day = selected;
    const sessions = trainingState.workouts.filter((w) => w.status === 'completed' && w.date && toUtcDayIndex(w.date) === day);
    const load = sessions.reduce((s, w) => s + (w.loadFactor || 0), 0);
    return {
      date: formatDay(dayIndexToIso(day), { weekday: 'short' }),
      sessions: sessions.map((w) => w.notes || 'Session'),
      load,
    };
  });
</script>

<div id="section-heatmap" class="scroll-mt-4 card space-y-3">
  <div class="flex items-start justify-between gap-3">
   <div>
    <h3 class="text-section uppercase text-content-muted">Training Days</h3>
    <p class="text-caption text-content-subtle mt-0.5">{trainingDays} training day{trainingDays === 1 ? '' : 's'} in the last {RANGE_TEXT[range]}</p>
   </div>
  </div>

  <div class="space-y-1" data-no-swipe>
    <div class="flex gap-[2px]">
      <div class="w-4 shrink-0"></div>
      {#each monthLabels as label, i (i)}
        <div class="flex-1 min-w-0 max-w-7 relative h-4">
          {#if label}<span class="absolute left-0 text-micro leading-4 text-content-subtle whitespace-nowrap">{label}</span>{/if}
        </div>
      {/each}
    </div>
    <!-- One widget: arrow keys walk the days, a finger dragged across reads them. The cells are not focusable. -->
    <!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
    <div
      bind:this={gridEl}
      class="flex gap-[2px] relative select-none touch-pan-y"
      role="application"
      tabindex="0"
      aria-label="Training days, one square per day, a column per week. Arrow keys move between days: left and right by a week, up and down by a day."
      onkeydown={onKey}
      onpointerdown={onPointer}
      onpointermove={onPointer}
    >
      <div class="w-4 shrink-0 flex flex-col gap-[2px]" aria-hidden="true">
        {#each ['M', '', 'W', '', 'F', '', ''] as d}<span class="flex-1 text-micro leading-none text-content-subtle flex items-center">{d}</span>{/each}
      </div>
      {#each shown as week, wi (wi)}
        <div class="flex-1 min-w-0 max-w-7 flex flex-col gap-[2px]" aria-hidden="true">
          {#each week as cell (cell.day)}
            <div
              data-day={cell.day}
              class="w-full aspect-square rounded-[2px] {cell.day > lastDay ? 'opacity-0 pointer-events-none' : LEVEL_CLASS[cell.level]} {selected === cell.day ? 'ring-1 ring-content' : ''}"
            ></div>
          {/each}
        </div>
      {/each}
      {#if trainingDays === 0}<ChartEmpty>No training days yet</ChartEmpty>{/if}
    </div>
  </div>

  <div class="min-h-[1.25rem]" aria-live="polite">
    <p class="text-caption text-content-muted">
      {#if selectedInfo}
        <span class="text-content-subtle">{selectedInfo.date}</span>
        · {selectedInfo.sessions.length ? `${selectedInfo.sessions.join(', ')} · ${Math.round(selectedInfo.load)} load` : 'Rest'}
      {:else}
        <span class="text-content-subtle">Tap or drag across the squares for a day</span>
      {/if}
    </p>
  </div>
  <div class="flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-content-subtle">
    {#each LEVEL_CLASS as cls, i (cls)}<span class="flex items-center gap-1"><span class="w-3 h-3 rounded-[2px] {cls}" aria-hidden="true"></span>{LEVEL_WORD[i]}</span>{/each}
    <span class="basis-full">Each day's load against your training days over the past year.</span>
  </div>
</div>
