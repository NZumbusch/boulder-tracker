<script lang="ts">
  /**
   * What to do about a session that is planned again and again and never done: drop it, move it to another day, or keep
   * it as it is. Opened from the quiet line above a week's sessions in Plan.
   */
  import Icon from '@iconify/svelte';
  import Sheet from '../ui/Sheet.svelte';
  import { trainingState } from '../../lib/state.svelte';
  import { WEEK_DAYS } from '../../lib/constants';
  import type { DayOfWeek } from '../../lib/types';
  import type { NeverDonePattern } from '../../lib/planning/neverDone';

  let { pattern, onClose }: { pattern: NeverDonePattern; onClose: () => void } = $props();

  // svelte-ignore state_referenced_locally
  const where = trainingState.neverDoneWhere(pattern.key);
  const phases = where.phaseIds.map((id) => trainingState.phaseDefs.find((p) => p.id === id)?.name ?? 'a phase');
  // svelte-ignore state_referenced_locally
  const days = pattern.days.map((d) => d.slice(0, 3)).join(', ');

  let moving = $state(false);
  let from = $state<DayOfWeek | undefined>(where.days[0]);

  const list = (names: string[]) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);
  /** Where a change reaches: the phases' usual weeks, and sessions saved on their own. */
  const reach = [
    phases.length ? `the usual week of ${list(phases)}` : '',
    where.saved.length ? `${where.saved.length} planned session${where.saved.length === 1 ? '' : 's'} ahead` : '',
  ].filter(Boolean).join(' and ');

  // Closed first: the week (and this sheet with it) is drawn again once the change is saved.
  function drop() {
    const { key, name } = pattern;
    onClose();
    void trainingState.changeNeverDone(key, name, { kind: 'drop' });
  }
  function move(to: DayOfWeek) {
    const { key, name } = pattern;
    onClose();
    void trainingState.changeNeverDone(key, name, { kind: 'move', from, to });
  }
  function keep() {
    trainingState.keepNeverDone(pattern);
    onClose();
  }
</script>

<Sheet title={pattern.name} subtitle="Not done the last {pattern.run} times{days ? ` · planned ${days}` : ''}" {onClose}>
  <p class="text-label text-content-subtle">A change reaches {reach}. What is already past stays as it was.</p>

  {#if moving}
    {#if where.days.length > 1}
      <div class="space-y-1.5">
        <span class="text-label text-content-subtle block">Move the one on</span>
        <div class="flex flex-wrap gap-2" role="group" aria-label="Which one to move">
          {#each where.days as day}
            <button onclick={() => from = day} class="chip {from === day ? 'border-primary bg-primary/15 text-content' : 'text-content-subtle'}" aria-pressed={from === day}>{day ?? 'No day'}</button>
          {/each}
        </div>
      </div>
    {/if}
    <div class="space-y-1.5">
      <span class="text-label text-content-subtle block">Move it to</span>
      <div class="grid grid-cols-4 gap-2" role="group" aria-label="New day">
        {#each WEEK_DAYS.filter((d) => d !== from) as day}
          <button onclick={() => move(day)} class="btn btn-secondary" aria-label={day}>{day.slice(0, 3)}</button>
        {/each}
      </div>
    </div>
  {:else}
    <div class="space-y-2">
      <button onclick={drop} class="btn btn-secondary w-full justify-start"><Icon icon="ic:baseline-delete" class="text-base" />Drop it from the plan</button>
      <button onclick={() => moving = true} class="btn btn-secondary w-full justify-start"><Icon icon="ic:baseline-calendar-month" class="text-base" />Move it to another day</button>
      <button onclick={keep} class="btn btn-ghost w-full justify-start"><Icon icon="ic:baseline-check" class="text-base" />Keep as it is</button>
    </div>
  {/if}
</Sheet>
