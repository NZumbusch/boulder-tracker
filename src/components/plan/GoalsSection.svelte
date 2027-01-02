<script lang="ts">
  /**
   * The Goals section of the Phases page: competitions and outdoor trips, added and edited here. Plan shows them as gold
   * bars on their days and Home counts down to the next one; both open this page on the goal (`focus`).
   */
  import { onMount, untrack } from 'svelte';
  import { trainingState } from '../../lib/state.svelte';
  import type { GoalEvent, GoalKind } from '../../lib/types';
  import { upcomingGoals, pastGoals, goalCountdown, goalEnd, formatGoalDates } from '../../lib/goals/goals';
  import { sessionsDuringTrip } from '../../lib/goals/tripConflicts';
  import { addDaysIso, weekIdOfIso } from '../../lib/dateUtils';
  import { scrollBehavior } from '../../lib/motion';
  import GoalForm from './GoalForm.svelte';
  import { GOAL_STYLE } from '../../lib/planning/goalStyle';
  import NoteSheet from '../common/NoteSheet.svelte';
  import ListRow from '../common/ListRow.svelte';
  import Icon from "@iconify/svelte";

  let { focus, onPick }: {
    /** Scroll here when the page opens; a goal's id also opens that goal. */
    focus?: string | true;
    /** A goal was opened: the page's timeline can show its day. */
    onPick?: (goal: GoalEvent) => void;
  } = $props();

  const todayIso = $derived(trainingState.todayIso);
  const upcoming = $derived(upcomingGoals(trainingState.goals, todayIso));
  const past = $derived(pastGoals(trainingState.goals, todayIso));
  const next = $derived(upcoming[0]);

  let adding = $state<GoalKind | null>(null);
  let editingId = $state<string | null>(untrack(() => (typeof focus === 'string' ? focus : null)));
  let noteGoal = $state<GoalEvent | null>(null);
  let showPast = $state(untrack(() => past.some((g) => g.id === focus)));

  /** Sessions still planned on a trip's days ahead: usually gym sessions left over from before it was booked. */
  function plannedDuring(goal: GoalEvent): number {
    if (goal.kind !== 'trip') return 0;
    const weeks = new Set<string>();
    for (let day = goal.date; day <= goalEnd(goal); day = addDaysIso(day, 1)) weeks.add(weekIdOfIso(day));
    return sessionsDuringTrip(goal, [...weeks].flatMap((id) => trainingState.getWorkoutsForWeek(id)), todayIso).length;
  }

  let root = $state<HTMLElement>();
  /** Opens a goal and brings it into view. */
  export function open(id: string) {
    editingId = id;
    if (past.some((g) => g.id === id)) showPast = true;
    requestAnimationFrame(() => root?.querySelector(`[data-goal="${CSS.escape(id)}"]`)?.scrollIntoView({ behavior: scrollBehavior(), block: 'nearest' }));
  }
  onMount(() => {
    if (!focus) return;
    const row = typeof focus === 'string' ? root?.querySelector(`[data-goal="${CSS.escape(focus)}"]`) : undefined;
    (row ?? root)?.scrollIntoView({ behavior: 'auto', block: 'center' });
  });
</script>

{#snippet goalRow(goal: GoalEvent)}
  <div data-goal={goal.id}>
  {#if editingId === goal.id}
    <GoalForm {goal} kind={goal.kind} onDone={() => editingId = null} />
  {:else}
    <ListRow
      title={goal.name}
      meta={`${formatGoalDates(goal)}${goal.location ? ` · ${goal.location.name}` : ''}${goal.projects?.length ? ` · ${goal.projects.length} project${goal.projects.length === 1 ? '' : 's'}` : ''}`}
      onclick={() => { editingId = goal.id; onPick?.(goal); }}
    >
      {#snippet leading()}
        <Icon icon={GOAL_STYLE[goal.kind].icon} class="text-primary text-lg shrink-0" />
      {/snippet}
      {#snippet trailing()}
        <button onclick={() => noteGoal = goal} class="btn-icon {goal.notes ? 'text-primary' : ''}" aria-label="{goal.notes ? 'Open' : 'Add'} note for {goal.name}">
          <Icon icon={goal.notes ? 'ic:baseline-sticky-note-2' : 'ic:outline-sticky-note-2'} class="text-base" />
        </button>
        <button onclick={() => trainingState.deleteGoal(goal.id)} class="btn-icon hover:text-danger" aria-label="Delete {goal.name}"><Icon icon="ic:baseline-delete" class="text-base" /></button>
      {/snippet}
    </ListRow>
    {@const planned = plannedDuring(goal)}
    {#if planned > 0}<p class="text-caption text-status-caution pb-2 pl-8">{planned} session{planned === 1 ? '' : 's'} planned during it</p>{/if}
  {/if}
  </div>
{/snippet}

<section class="space-y-2 scroll-mt-20" aria-label="Goals" bind:this={root}>
  <div class="px-1">
    <h2 class="text-label text-content-subtle">Goals</h2>
    <p class="text-caption text-content-subtle mt-0.5 truncate">{next ? `${next.name} ${goalCountdown(next, todayIso)}` : 'Competitions and outdoor trips to peak for'}</p>
  </div>

  <!-- Two labelled buttons instead of a bare + and a second choice. -->
  {#if !adding}
    <div class="flex flex-wrap gap-2">
      <button onclick={() => (adding = 'competition')} class="chip text-content hover:border-primary/40 transition-colors">
        <Icon icon={GOAL_STYLE.competition.icon} class="text-primary" /> Add competition
      </button>
      <button onclick={() => (adding = 'trip')} class="chip text-content hover:border-primary/40 transition-colors">
        <Icon icon={GOAL_STYLE.trip.icon} class="text-primary" /> Add outdoor trip
      </button>
    </div>
  {/if}

  {#if adding}
    <GoalForm kind={adding} onDone={() => adding = null} />
  {/if}

  <div class="divide-y divide-border">
    {#each upcoming as goal (goal.id)}
      {@render goalRow(goal)}
    {:else}
      {#if !adding}
        <p class="text-caption text-content-subtle italic py-1">Nothing planned yet</p>
      {/if}
    {/each}
  </div>

  {#if past.length > 0}
    <div>
      <button onclick={() => showPast = !showPast} class="btn-quiet gap-1 text-label text-content-subtle hover:text-content" aria-expanded={showPast}>
        <Icon icon="ic:baseline-chevron-right" class="text-base transition-transform {showPast ? 'rotate-90' : ''}" />
        Past goals ({past.length})
      </button>
      {#if showPast}
        <div class="divide-y divide-border mt-1">
          {#each past as goal (goal.id)}
            {@render goalRow(goal)}
          {/each}
        </div>
      {/if}
    </div>
  {/if}
</section>

{#if noteGoal}
  {@const goal = noteGoal}
  <NoteSheet
    title="{goal.name} note"
    subtitle={formatGoalDates(goal)}
    text={goal.notes ?? ''}
    placeholder={goal.kind === 'trip' ? 'Logistics, beta, who\'s coming…' : 'Format, rounds, what to prepare…'}
    onSave={(text) => trainingState.saveGoal({ ...$state.snapshot(goal) as GoalEvent, notes: text.trim() || undefined })}
    onClose={() => noteGoal = null}
  />
{/if}
