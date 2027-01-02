<script lang="ts" module>
  import type { BreakReason } from '../../lib/types';
  import { formatMinutes } from '../../lib/format';
  export interface TakenBreakDraft { id?: string; at: number; minutes?: number; reason?: BreakReason; note?: string; plannedId?: string }
</script>

<script lang="ts">
  /**
   * Add or change a break you took, after the fact - the editor of a done session (a break you forgot to pause for, or
   * one from a session logged later). Why (any reason, as the live session asks), how long, where among the items, a
   * note. A planned break that was not taken opens here filled in from the plan: saving says it was taken after all.
   */
  import Sheet from '../ui/Sheet.svelte';
  import Icon from '@iconify/svelte';
  import { BREAK_REASONS } from '../../lib/session/breaks';

  let { initial, itemNames, onSave, onRemove, onClose }: {
    initial: TakenBreakDraft;
    itemNames: string[];
    /** Returns an error to show, or nothing when saved. */
    onSave: (b: { at: number; minutes: number; reason: BreakReason; note: string }) => string | void;
    onRemove?: () => void;
    onClose: () => void;
  } = $props();

  // svelte-ignore state_referenced_locally
  let at = $state(String(initial.at));
  // svelte-ignore state_referenced_locally
  let minutes = $state(String(initial.minutes ?? 20));
  // svelte-ignore state_referenced_locally
  let reason = $state<BreakReason>(initial.reason ?? 'food');
  // svelte-ignore state_referenced_locally
  let note = $state(initial.note ?? '');
  let error = $state('');
  const QUICK = [10, 20, 30, 45];

  function save() {
    const e = onSave({ at: Number(at), minutes: Number(minutes), reason, note });
    if (e) error = e;
  }
</script>

<Sheet title={initial.id ? 'Break taken' : 'A break you took'} subtitle={initial.id ? undefined : 'Not session time - the training time stays as it is'} level="nested" {onClose}>
  <form class="space-y-4" id="taken-break-form" onsubmit={(e) => { e.preventDefault(); save(); }}>
    <div class="space-y-1">
      <!-- "Moving" here: "Moving spots" doesn't fit a third of a small phone; the session and the coach keep the full name. -->
      <span class="text-label text-content-subtle ml-1">Why</span>
      <div class="grid grid-cols-2 min-[360px]:grid-cols-3 gap-1.5" role="radiogroup" aria-label="Why the break">
        {#each BREAK_REASONS as r (r.id)}
          <button type="button" role="radio" aria-checked={reason === r.id} onclick={() => (reason = r.id)}
            class="flex items-center gap-1.5 min-h-11 px-2 rounded-control text-label text-left transition-colors {reason === r.id ? 'bg-primary/10 text-primary ring-2 ring-primary/50' : 'bg-surface-elevated/60 text-content hover:bg-surface-elevated'}">
            <Icon icon={r.icon} class="text-base shrink-0" /> <span class="truncate">{r.id === 'moving' ? 'Moving' : r.label}</span>
          </button>
        {/each}
      </div>
    </div>
    <div class="grid grid-cols-[5.5rem_1fr] gap-2">
      <label class="block space-y-1 min-w-0">
        <span class="text-label text-content-subtle ml-1">Minutes</span>
        <input type="text" inputmode="numeric" bind:value={minutes} class="field" oninput={() => (error = '')} />
      </label>
      <label class="block space-y-1 min-w-0">
        <span class="text-label text-content-subtle ml-1">When</span>
        <select bind:value={at} class="field">
          <option value="0">Before the first</option>
          {#each itemNames as name, i}
            <option value={String(i + 1)}>After {name}</option>
          {/each}
        </select>
      </label>
    </div>
    <div class="flex flex-wrap gap-1.5">
      {#each QUICK as q}
        <button type="button" class="chip min-h-9 tabular-nums {Number(minutes) === q ? 'ring-2 ring-primary/50' : ''}" onclick={() => (minutes = String(q))}>{formatMinutes(q)}</button>
      {/each}
    </div>
    <label class="block space-y-1">
      <span class="text-label text-content-subtle ml-1">Note</span>
      <input type="text" bind:value={note} maxlength="200" placeholder={reason === 'food' ? 'What you ate' : reason === 'pain' ? 'Where, how bad' : 'A note (optional)'} class="field" />
    </label>
    {#if error}<p class="text-caption text-danger px-1" role="alert">{error}</p>{/if}
  </form>
  {#snippet footer()}
    {#if onRemove}<button type="button" class="btn btn-ghost text-danger" onclick={onRemove}>Remove</button>{/if}
    <button type="submit" form="taken-break-form" class="btn btn-primary flex-1">{initial.id ? 'Save' : 'Add break'}</button>
  {/snippet}
</Sheet>
