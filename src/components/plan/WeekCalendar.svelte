<script lang="ts">
  /**
   * Presentational calendar grid extracted out of `TrainingPlan.svelte` - pure rendering of a row of week cells, with no
   * knowledge of `trainingState`/blocks/phases itself. A week can be
   * covered by more than one overlapping `TrainingBlock` now, so each cell
   * takes an already-resolved `color` (the dominant block's color, via
   * `getDominantBlockForWeek`) plus a plain `hasOverlap` flag rather than
   * the block list itself, keeping this component decoupled from block
   * resolution logic.
   */
  import { longPress } from "../../lib/ui/longPress";

  interface CalendarWeek {
    id: string;
    label: string;
    year: number;
    isCurrent: boolean;
    color?: string;
    tooltip: string;
    hasOverlap: boolean;
    /** A competition or trip falls in the week: a small gold mark. */
    hasGoal?: boolean;
    /** Only for a week split between phases: one coloured segment per run of days (0 = Monday ... 6 = Sunday), drawn side by side. */
    runs?: { color?: string; from: number; to: number; pattern?: string }[];
    /** Inline style of this phase's pattern (setting `plan.weekPatterns`); empty when plain or off. */
    pattern?: string;
    /** Left out by the legend's phase filter. */
    dimmed?: boolean;
  }

  let {
    weeks,
    selectedWeekId,
    onSelectWeek,
    soft = false,
  }: {
    weeks: CalendarWeek[];
    selectedWeekId: string | null;
    onSelectWeek: (weekId: string) => void;
    /** The light look: soft tiles in solid colours, a number only on the picked week, a dot on this one. Off: every tile numbered, a firm outline on the picked one. */
    soft?: boolean;
  } = $props();

  /** "42" from "2026-W42": the number printed in each cell, so a cell can be read without its colour. */
  const weekNumber = (id: string) => String(Number(id.slice(-2)));
  const yearsLabel = $derived.by(() => {
    if (!weeks.length) return '';
    const first = weeks[0].year, last = weeks[weeks.length - 1].year;
    return first === last ? `${first}` : `${first} to ${last}`;
  });
  const anyGoal = $derived(weeks.some((w) => w.hasGoal));
  const anyOverlap = $derived(weeks.some((w) => w.hasOverlap));
  /** The weeks by year: each year's label sits above its cells, not on a cell (it covered the week and was cut to "202"). */
  const years = $derived.by(() => {
    const out: { year: number; weeks: CalendarWeek[] }[] = [];
    for (const w of weeks) {
      if (out.at(-1)?.year !== w.year) out.push({ year: w.year, weeks: [] });
      out.at(-1)!.weeks.push(w);
    }
    return out;
  });
  /** A week held with a finger: its number and tooltip show for a moment (hover does the same with a mouse). */
  let peekId = $state<string | null>(null);
  let peekTimer: ReturnType<typeof setTimeout> | undefined;
  function peek(id: string) {
    clearTimeout(peekTimer);
    peekId = id;
    peekTimer = setTimeout(() => (peekId = null), 2000);
  }

  const FALLBACK_COLOR = $derived(soft ? 'bg-surface-elevated/50 hover:bg-surface-elevated/80' : 'bg-surface-elevated/40 hover:bg-surface-elevated');
  const radius = $derived(soft ? 'rounded-xl' : 'rounded-md');

  /** Columns in the grid below - the tooltip anchoring needs to know which one a cell is in. */
  const COLUMNS = 10;

  /**
   * Where a cell's tooltip hangs from.
   *
   * A tooltip is `whitespace-nowrap` and can be ~250 characters wide
   * ("2026-W39 - Capacity (overlapping phases)"), so one
   * centred on an edge cell reaches far outside the card. Cells near
   * either edge anchor to that edge instead of their own centre, which
   * keeps every tooltip inside the grid.
   */
  function tooltipAnchor(index: number): string {
    const column = index % COLUMNS;
    if (column <= 2) return 'left-0';
    if (column >= COLUMNS - 3) return 'right-0';
    return 'left-1/2 -translate-x-1/2';
  }
</script>

<div class="relative px-1 {soft ? 'wk-soft' : ''}">
  <!-- No min-width: a floor wider than the card's inner width made the
       whole page scroll sideways on a narrow phone. The cells are
       aspect-square and simply get smaller instead. -->
  <div role="group" aria-label="Weeks, {yearsLabel}">
  {#each years as group, g (group.year)}
  <p class="text-caption font-bold text-content-muted tabular-nums px-0.5 {g > 0 ? 'mt-3' : ''} mb-1.5" aria-hidden="true">{group.year}</p>
  <div class="grid grid-cols-10 {soft ? 'gap-2' : 'gap-1.5'}">
    {#each group.weeks as week, i (week.id)}
      {@const shownNumber = selectedWeekId === week.id || week.isCurrent || peekId === week.id}
      <button
        onclick={() => onSelectWeek(week.id)}
        use:longPress={() => peek(week.id)}
        aria-label={`${week.tooltip}${week.isCurrent ? ', this week' : ''}`}
        aria-pressed={selectedWeekId === week.id}
        class="tap week-cell aspect-square {radius} transition-all duration-200 relative group hover:z-20
          {week.runs || week.color ? '' : FALLBACK_COLOR}
          {selectedWeekId === week.id ? (soft ? 'wk-picked ring-2 ring-primary ring-offset-2 ring-offset-surface z-10' : 'ring-2 ring-content z-10') : ''} {week.dimmed ? 'opacity-40' : ''}"
      >
        {#if week.color && !week.runs}<span class="absolute inset-0 {radius} {week.color} {soft ? 'opacity-100' : 'opacity-80'} group-hover:opacity-100 transition-opacity pointer-events-none" style={week.pattern} aria-hidden="true"></span>{/if}
        {#if week.runs}
          <!-- A week split between phases: a segment as wide as its days, per phase. Phase colours are classes, so these are children, not a gradient. -->
          <span class="absolute inset-0 flex overflow-hidden {radius} {soft ? 'opacity-100' : 'opacity-80'} pointer-events-none" aria-hidden="true">
            {#each week.runs as run}
              <span class="{run.color || FALLBACK_COLOR.split(' ')[0]} h-full" style="flex: {run.to - run.from + 1} 1 0; {run.pattern ?? ''}"></span>
            {/each}
          </span>
        {/if}
        <!-- Soft: the number shows on the picked week, this week, and a week under the mouse or held with a finger (the High contrast theme shows all of them, see the style below); this week also has the dot. -->
        <span class="wk-num absolute inset-0 z-10 flex items-center justify-center pointer-events-none tabular-nums text-caption leading-none {soft ? (week.color || week.runs ? 'text-white font-semibold' : 'text-content font-medium') + (shownNumber ? '' : ' opacity-0 group-hover:opacity-100 group-focus-visible:opacity-100') : 'text-content ' + (week.isCurrent ? 'font-black underline decoration-2 underline-offset-2' : 'font-medium')}" aria-hidden="true">{weekNumber(week.id)}</span>
        {#if soft && week.isCurrent}<span class="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-primary ring-2 ring-surface z-20 pointer-events-none" aria-hidden="true"></span>{/if}
        {#if week.hasGoal}<span class="absolute {soft ? '-top-1 -left-1 w-2.5 h-2.5 ring-2' : 'top-0.5 left-0.5 w-2 h-2 ring-1'} rounded-full bg-amber-400 ring-surface z-20 pointer-events-none" aria-hidden="true"></span>{/if}
        {#if week.hasOverlap}<div class="absolute {soft ? 'bottom-1 right-1' : 'top-0.5 right-0.5'} w-1.5 h-1.5 bg-content ring-1 ring-surface rounded-full z-20" title="Two phases cover the same days this week"></div>{/if}
        <!-- `hidden` rather than `opacity-0`: an invisible element is still
             laid out, so 50 nowrap tooltips were adding scrollable empty
             space to the right of the page. Hiding it outright costs only
             the fade, and a hover tooltip never shows on touch anyway (a held finger shows it, see `peek`). -->
        <div class="{peekId === week.id ? 'block' : 'hidden group-hover:block'} absolute bottom-full {tooltipAnchor(i)} mb-2 px-2 py-1 bg-surface-elevated text-caption text-content rounded-control pointer-events-none whitespace-nowrap z-30 shadow-card">{week.tooltip}</div>
      </button>
    {/each}
  </div>
  {/each}
  </div>
  {#if anyGoal}
    <p class="mt-2 flex items-center gap-1.5 text-caption text-content-subtle"><span class="w-2 h-2 bg-amber-400 rounded-full shrink-0" aria-hidden="true"></span>A competition or trip</p>
  {/if}
  {#if anyOverlap}
    <p class="mt-2 flex items-center gap-1.5 text-caption text-content-subtle"><span class="w-1.5 h-1.5 bg-content ring-1 ring-surface rounded-full shrink-0" aria-hidden="true"></span>Two phases cover the same days this week</p>
  {/if}
</div>

<style>
  /* The High contrast theme gets the clear grid whatever the setting says: a number on every tile, a firm outline on the picked one. */
  :global(:root[data-theme="contrast"]) .wk-soft .wk-num { opacity: 1; }
  :global(:root[data-theme="contrast"]) .wk-soft .wk-picked { --tw-ring-color: var(--theme-content); }
  /* The cells sit 6px apart, so the finger-sized area grows only to meet the next cell (36px), not the usual 8px each side. */
  .week-cell::after { inset: -3px; }
</style>
