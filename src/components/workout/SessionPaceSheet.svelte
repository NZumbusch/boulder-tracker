<script lang="ts">
  /**
   * The running session against its plan, opened by tapping the session clock: what is left, when it should end,
   * and how much longer or shorter it is running - overall and exercise by exercise. Numbers come from
   * `lib/session/sessionPace.ts` (live, through the store's ticking clock).
   */
  import Sheet from '../ui/Sheet.svelte';
  import Icon from '@iconify/svelte';
  import { trainingState } from '../../lib/state.svelte';
  import { slotTypeName } from '../../lib/exerciseSlot';
  import { formatClock } from '../../lib/session/formatSession';
  import { formatDelta, type PaceBreak, type PaceRow } from '../../lib/session/sessionPace';
  import { BREAK_REASONS, breakReasonLabel, plannedBreakName } from '../../lib/session/breaks';
  import { formatClockDate } from '../../lib/timeFormat';
  import { formatMinutes } from '../../lib/format';

  let { onClose }: { onClose: () => void } = $props();

  const store = trainingState.sessionStore;
  const pace = $derived(store.pace);
  const finish = $derived(pace ? formatClockDate(new Date(pace.finishAt), trainingState.clock12) : '');
  // During a planned break the end already holds what is left of it ("if resumed now" would be wrong).
  const plannedBreakOpen = $derived(!!pace?.breaks.some((b) => b.status === 'open' && b.planned));
  const deltaTone = (m: number) => (Math.round(m) > 0 ? 'text-warning' : Math.round(m) < 0 ? 'text-success' : 'text-content-muted');

  function rowName(row: PaceRow): string {
    if (row.kind === 'group') {
      const id = row.key.slice('group:'.length);
      return store.workout?.groups?.find((g) => g.id === id)?.name || 'Circuit';
    }
    const slot = store.exercises.find((s) => s.id === row.slotIds[0]);
    return slot ? slotTypeName(slot, trainingState.exerciseTypes) : 'Exercise';
  }

  /** "~1m" rather than "0m" for anything under a minute that still counts. */
  const mins = (m: number) => (m > 0 && m < 1 ? '<1m' : formatMinutes(m));

  // Breaks sit between the rows, where they are planned or were taken (at = rows before it), like the session's list.
  const breaksAt = (at: number) => pace?.breaks.filter((b) => b.at === at) ?? [];
  const breakName = (b: PaceBreak) => (b.planned ? plannedBreakName(b.planned.kind) : b.reason ? `Break · ${breakReasonLabel(b.reason)}` : 'Break');
  const breakIcon = (b: PaceBreak) => (b.status === 'done' ? 'ic:baseline-check' : BREAK_REASONS.find((r) => r.id === b.reason)?.icon ?? 'ic:baseline-free-breakfast');
  function breakLine(b: PaceBreak): string {
    const note = b.note ? ` · ${b.note}` : '';
    if (b.status === 'pending') return `~${mins(b.plannedMin)} planned${note}`;
    if (b.status === 'open') {
      if (!b.planned) return `Now · ${mins(b.spentMin)} so far${note}`;
      return b.remainingMin > 0
        ? `Now · ~${mins(b.remainingMin)} left of ${mins(b.plannedMin)}${b.spentMin >= 1 ? ` · ${mins(b.spentMin)} so far` : ''}`
        : `Now · ${mins(b.spentMin)} of ${mins(b.plannedMin)} - time's up`;
    }
    return b.planned ? `${mins(b.spentMin)} of ${mins(b.plannedMin)}${note}` : `${mins(b.spentMin)} · not planned${note}`;
  }
  /** Over or under its plan, once it ran past it (under way) or ended. */
  const breakDiff = (b: PaceBreak) =>
    b.planned && ((b.status === 'done' && Math.round(b.spentMin) !== b.plannedMin) || (b.status === 'open' && b.spentMin > b.plannedMin + 0.5)) ? b.spentMin - b.plannedMin : null;
</script>

{#snippet breakRow(b: PaceBreak)}
  {@const diff = breakDiff(b)}
  <!-- The break under way is blue (now); orange only once a planned one has run past its time. -->
  {@const tone = b.status === 'open' ? (b.planned && b.spentMin > b.plannedMin ? 'warning' : 'primary') : ''}
  <li class="py-2 flex items-center gap-3 min-w-0 {tone === 'warning' ? 'bg-warning/5 -mx-2 px-2 rounded-card' : tone === 'primary' ? 'bg-primary/5 -mx-2 px-2 rounded-card' : ''}">
    <Icon icon={breakIcon(b)} class="text-base shrink-0 {b.status === 'done' ? 'text-success' : tone === 'warning' ? 'text-warning' : tone === 'primary' ? 'text-primary' : 'text-content-subtle'}" />
    <div class="min-w-0 flex-1">
      <p class="text-body text-content truncate">{breakName(b)}</p>
      <p class="text-caption tabular-nums truncate {tone === 'warning' ? 'text-warning' : tone === 'primary' ? 'text-primary' : 'text-content-subtle'}">{breakLine(b)}</p>
    </div>
    {#if diff !== null}
      <span class="shrink-0 text-label tabular-nums {deltaTone(diff)}">{formatDelta(diff)}</span>
    {/if}
  </li>
{/snippet}

<Sheet title="Time" subtitle={store.workout?.notes || 'Session'} icon="ic:baseline-timer" level="nested" {onClose}>
  {#if pace}
    <!-- Three tiles; under 300 px wide they become three rows (label, value). -->
    <div class="grid grid-cols-3 max-[300px]:grid-cols-1 gap-2 max-[300px]:gap-1 text-center">
      <div class="rounded-card bg-surface-elevated/60 px-2 py-3 min-w-0 max-[300px]:flex max-[300px]:items-baseline max-[300px]:justify-between max-[300px]:gap-2 max-[300px]:py-1.5 max-[300px]:px-3">
        <p class="text-caption text-content-subtle">Left</p>
        <p class="text-title max-[300px]:text-body max-[300px]:font-bold text-content tabular-nums truncate">{pace.pendingCount > 0 ? `~${mins(pace.remainingMin)}` : '—'}</p>
        <p class="text-caption text-content-subtle truncate max-[300px]:hidden">{pace.pendingCount} to go</p>
      </div>
      <div class="rounded-card bg-surface-elevated/60 px-2 py-3 min-w-0 max-[300px]:flex max-[300px]:items-baseline max-[300px]:justify-between max-[300px]:gap-2 max-[300px]:py-1.5 max-[300px]:px-3">
        <p class="text-caption text-content-subtle">Ends</p>
        <p class="text-title max-[300px]:text-body max-[300px]:font-bold text-content tabular-nums truncate">{pace.pendingCount > 0 ? `~${finish}` : '—'}</p>
        <p class="text-caption text-content-subtle truncate max-[300px]:hidden">{plannedBreakOpen ? 'with break' : store.isPaused ? 'if resumed now' : 'at this pace'}</p>
      </div>
      <div class="rounded-card bg-surface-elevated/60 px-2 py-3 min-w-0 max-[300px]:flex max-[300px]:items-baseline max-[300px]:justify-between max-[300px]:gap-2 max-[300px]:py-1.5 max-[300px]:px-3">
        <p class="text-caption text-content-subtle">Vs plan</p>
        <p class="text-title max-[300px]:text-body max-[300px]:font-bold tabular-nums truncate {deltaTone(pace.deltaMin)}">{formatDelta(pace.deltaMin)}</p>
        <p class="text-caption text-content-subtle truncate max-[300px]:hidden">{Math.round(pace.deltaMin) > 0 ? 'longer' : Math.round(pace.deltaMin) < 0 ? 'shorter' : 'so far'}</p>
      </div>
    </div>

    <dl class="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-body">
      <dt class="text-content-muted">Running time</dt><dd class="text-content tabular-nums text-right">{formatClock(store.elapsedMs)}</dd>
      {#if pace.breaks.length > 0}
        <!-- Breaks are kept apart from the running time: so far, and what the planned ones still need. -->
        <dt class="text-content-muted">Breaks</dt><dd class="text-content tabular-nums text-right">{mins(pace.breakSpentMin) || '0m'}{pace.breakMin >= 1 ? ` · ~${mins(pace.breakMin)} to come` : ''}</dd>
      {/if}
      <dt class="text-content-muted">Planned</dt><dd class="text-content tabular-nums text-right">{pace.plannedMin > 0 ? `~${formatMinutes(pace.plannedMin)}` : '—'}</dd>
      <dt class="text-content-muted">Expected in total</dt><dd class="text-content tabular-nums text-right">~{formatMinutes(pace.projectedMin)}</dd>
    </dl>

    {#if pace.rows.length > 0}
      <section class="space-y-1">
        <h4 class="text-section uppercase text-content-muted">Step by step</h4>
        <ul class="divide-y divide-border">
          {#each [{ line: pace.warmup, name: 'Warm-up', open: !!pace.warmup && pace.warmup.remainingMin > 0 }] as l (l.name)}
            {#if l.line}
              {@const o = l.line}
              <li class="py-2 flex items-center gap-3 min-w-0">
                <Icon icon={l.name === 'Warm-up' ? 'ic:baseline-whatshot' : 'ic:baseline-swap-horiz'} class="text-base shrink-0 text-content-subtle" />
                <div class="min-w-0 flex-1">
                  <p class="text-body text-content truncate">{l.name}</p>
                  <p class="text-caption text-content-subtle tabular-nums truncate">
                    {#if l.open}~{mins(o.remainingMin)} left{o.plannedMin > 0 ? ` of ~${mins(o.plannedMin)}` : ''}{o.spentMin >= 1 ? ` · ${mins(o.spentMin)} so far` : ''}{:else}{mins(o.spentMin)}{o.plannedMin > 0 ? ` of ~${mins(o.plannedMin)}` : ''}{/if}
                  </p>
                </div>
                {#if o.plannedMin > 0 && o.spentMin > o.plannedMin + 0.5}
                  <span class="shrink-0 text-label tabular-nums {deltaTone(o.spentMin - o.plannedMin)}">{formatDelta(o.spentMin - o.plannedMin)}</span>
                {/if}
              </li>
            {/if}
          {/each}
          {#each pace.rows as row, k (row.key)}
            {#each breaksAt(k) as b (b.key)}{@render breakRow(b)}{/each}
            {@const diff = row.status === 'done' ? row.spentMin - row.plannedMin : row.status === 'skipped' ? row.spentMin - row.plannedMin : null}
            <li class="py-2 flex items-center gap-3 min-w-0">
              <Icon
                icon={row.status === 'done' ? 'ic:baseline-check' : row.status === 'skipped' ? 'ic:baseline-remove' : row.kind === 'group' ? 'ic:baseline-repeat' : 'ic:outline-circle'}
                class="text-base shrink-0 {row.status === 'done' ? 'text-success' : 'text-content-subtle'}"
              />
              <div class="min-w-0 flex-1">
                <p class="text-body text-content truncate">{rowName(row)}</p>
                <p class="text-caption text-content-subtle tabular-nums truncate">
                  {#if row.status === 'pending'}
                    ~{mins(row.remainingMin)} left{row.plannedMin > 0 ? ` of ~${mins(row.plannedMin)}` : ''}{row.spentMin >= 1 ? ` · ${mins(row.spentMin)} so far` : ''}
                  {:else if row.status === 'skipped'}
                    Skipped{row.plannedMin > 0 ? ` · ~${mins(row.plannedMin)} planned` : ''}
                  {:else}
                    {mins(row.spentMin)}{row.plannedMin > 0 ? ` of ~${mins(row.plannedMin)}` : ' · not planned'}
                  {/if}
                </p>
              </div>
              {#if diff !== null}
                <span class="shrink-0 text-label tabular-nums {deltaTone(diff)}">{formatDelta(diff)}</span>
              {/if}
            </li>
          {/each}
          {#each breaksAt(pace.rows.length) as b (b.key)}{@render breakRow(b)}{/each}
          {#each [{ line: pace.changeover, name: 'Changeovers', open: pace.pendingCount > 0 }] as l (l.name)}
            {#if l.line}
              {@const o = l.line}
              <li class="py-2 flex items-center gap-3 min-w-0">
                <Icon icon={l.name === 'Warm-up' ? 'ic:baseline-whatshot' : 'ic:baseline-swap-horiz'} class="text-base shrink-0 text-content-subtle" />
                <div class="min-w-0 flex-1">
                  <p class="text-body text-content truncate">{l.name}</p>
                  <p class="text-caption text-content-subtle tabular-nums truncate">
                    {#if l.open}~{mins(o.remainingMin)} left{o.plannedMin > 0 ? ` of ~${mins(o.plannedMin)}` : ''}{o.spentMin >= 1 ? ` · ${mins(o.spentMin)} so far` : ''}{:else}{mins(o.spentMin)}{o.plannedMin > 0 ? ` of ~${mins(o.plannedMin)}` : ''}{/if}
                  </p>
                </div>
                {#if o.plannedMin > 0 && o.spentMin > o.plannedMin + 0.5}
                  <span class="shrink-0 text-label tabular-nums {deltaTone(o.spentMin - o.plannedMin)}">{formatDelta(o.spentMin - o.plannedMin)}</span>
                {/if}
              </li>
            {/if}
          {/each}
        </ul>
        <p class="text-caption text-content-subtle">An exercise is timed from its start to its finish (or pause); the time in between is changeover. Changeovers include the rest the session's length leaves between exercises. Breaks are not session time: they move when it ends, not the time left.</p>
      </section>
    {/if}
  {/if}
</Sheet>
