<script lang="ts">
  /**
   * Check in: the few things worth a tap a day, as one strip of chips - each open pain issue (a tap asks how it is, in a
   * small popover), today's bodyweight, and the habits when any are set up. Gone when there is nothing to offer.
   */
  import Icon from '@iconify/svelte';
  import { trainingState } from '../../../lib/state.svelte';
  import type { HomeData } from './homeData.svelte';
  import { painChips } from '../../../lib/home/checkInStrip';
  import { openPainIssue } from '../../../lib/pain/painUi.svelte';
  import { activeHabits, dayScore, valuesOnDay } from '../../../lib/habits/habits';
  import { targetUnder } from '../../../lib/habits/standingGoals';
  import { BODYWEIGHT_METRIC_ID } from '../../../lib/constants';
  import { formatWeight } from '../../../lib/units';
  import { backWhile } from '../../../lib/navigation/backStack.svelte';
  import PainCheckInButtons from '../../health/PainCheckInButtons.svelte';
  import HabitsToday from '../../habits/HabitsToday.svelte';
  import SectionHeader from './SectionHeader.svelte';

  let { data, hasData, onBodyweight }: { data: HomeData; /** Something is logged: until then bodyweight is a step in Get started, not a chip. */ hasData: boolean; onBodyweight: () => void } = $props();

  const pains = $derived(trainingState.painCheckIns.home ? painChips(trainingState.painIssues, trainingState.painLogs, data.todayIso, trainingState.painCheckIns.staleDays) : []);
  const weight = $derived(data.todaysMetric(BODYWEIGHT_METRIC_ID)?.value);
  const hasHabits = $derived(activeHabits(trainingState.habitDefs).length > 0);
  const score = $derived.by(() => {
    const goals = trainingState.goalsOn(data.todayIso);
    return dayScore(trainingState.habitDefs, valuesOnDay(trainingState.habitEntries, data.todayIso), (d) => targetUnder(goals, d));
  });

  let habitsOpen = $state(false);
  let askingId = $state<string | null>(null);
  const asking = $derived(pains.find((p) => p.id === askingId && !p.answered));
  backWhile(() => !!asking, () => (askingId = null));

  let strip = $state<HTMLElement>();
  $effect(() => {
    if (!asking) return;
    const away = (e: Event) => { if (!strip?.contains(e.target as Node)) askingId = null; };
    // Marked handled, so Escape closes this and nothing behind it (lib/ui/dialogLayer).
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); askingId = null; } };
    document.addEventListener('pointerdown', away, true);
    document.addEventListener('keydown', esc, true);
    return () => { document.removeEventListener('pointerdown', away, true); document.removeEventListener('keydown', esc, true); };
  });

  function tapPain(id: string, answered: boolean) {
    if (answered) openPainIssue(id);
    else askingId = askingId === id ? null : id;
  }
  /** Closes the popover, then acts on its issue - the id is taken first, since closing clears it. */
  function answer(act: (id: string) => void) {
    const id = askingId;
    askingId = null;
    if (id) act(id);
  }
  const CHIP = 'tap inline-flex items-center gap-1.5 min-h-10 max-w-full pl-2.5 pr-3 rounded-full text-label transition-colors';
  const IDLE = 'bg-surface-elevated/60 text-content-muted hover:text-content';
  const DONE = 'bg-primary/15 text-content';
</script>

{#snippet mark(done: boolean, icon: string)}
  <Icon icon={done ? 'ic:baseline-check' : icon} class="text-base shrink-0 {done ? 'text-primary' : 'text-content-subtle'}" />
{/snippet}

{#if pains.length > 0 || hasData || hasHabits}
  <div class="card space-y-2.5" data-testid="check-in">
    <SectionHeader label="Check in" />
    <div class="relative" bind:this={strip}>
      <div class="flex flex-wrap gap-1.5">
        {#each pains as p (p.id)}
          <button type="button" onclick={() => tapPain(p.id, p.answered)} class="{CHIP} {p.answered ? DONE : IDLE} {asking?.id === p.id ? 'ring-2 ring-primary/50' : ''}"
            aria-expanded={p.answered ? undefined : asking?.id === p.id}
            aria-label="{p.name}{p.note ? `, ${p.note}` : ''}. {p.answered ? 'Checked in today, open it' : 'How is it today?'}">
            {@render mark(p.answered, 'ic:baseline-healing')}
            <span class="truncate text-content">{p.name}</span>
            {#if p.note}<span class="text-caption text-content-subtle tabular-nums shrink-0">{p.note}</span>{/if}
            {#if !p.answered}<Icon icon="ic:baseline-expand-more" class="text-base text-content-subtle shrink-0 -mr-1" />{/if}
          </button>
        {/each}
        {#if hasData}
          <button type="button" onclick={onBodyweight} class="{CHIP} {weight !== undefined ? DONE : IDLE}" aria-label={weight !== undefined ? `Bodyweight today: ${formatWeight(weight, trainingState.units.weight)}` : 'Log your bodyweight'}>
            {@render mark(weight !== undefined, 'ic:baseline-monitor-weight')}
            <span class="tabular-nums">{weight !== undefined ? formatWeight(weight, trainingState.units.weight) : 'Weight'}</span>
          </button>
        {/if}
        {#if hasHabits}
          <button type="button" onclick={() => (habitsOpen = true)} class="{CHIP} {score.total > 0 && score.done === score.total ? DONE : IDLE}" aria-label="Habits: {score.done} of {score.total} done today">
            {@render mark(score.total > 0 && score.done === score.total, 'ic:baseline-check-circle')}
            <span>Habits <span class="tabular-nums text-content-subtle">{score.done}/{score.total}</span></span>
          </button>
        {/if}
      </div>
      {#if asking}
        {@const p = asking}
        <div class="absolute inset-x-0 top-full mt-1.5 z-30 p-3 space-y-2 bg-surface-elevated border border-border-strong rounded-control shadow-card animate-in fade-in slide-in-from-top-2" data-testid="pain-popover">
          <div class="flex items-center justify-between gap-2">
            <p class="text-label text-content-muted min-w-0">{p.stale ? `${p.name}: no check-in for ${p.daysSince} days. Still an issue, or can it be closed?` : `How is ${p.name} today?`}</p>
            <button type="button" onclick={() => answer(openPainIssue)} class="btn-quiet shrink-0 px-2 text-label text-primary">Open</button>
          </div>
          <PainCheckInButtons onPick={(trend) => answer((id) => void trainingState.checkInPain(id, trend))} />
        </div>
      {/if}
    </div>
  </div>
{/if}

{#if habitsOpen && hasHabits}<HabitsToday onClose={() => (habitsOpen = false)} />{/if}
