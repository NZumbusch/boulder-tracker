<script lang="ts">
  /**
   * Add or change a planned break: after which item, how long, what for and
   * a note ("Dinner: rice and chicken"). Used by the live session, the
   * session editor and the phase template editor.
   */
  import Sheet from '../ui/Sheet.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import type { BreakReason, PlannedBreak } from '../../lib/types';
  import { PLANNED_BREAK_KINDS, breakReasonLabel, cleanPlannedBreak } from '../../lib/session/breaks';
  import { generateId } from '../../lib/utils';
  import { formatMinutes } from '../../lib/format';

  let { initial, itemNames, onSave, onRemove, onClose }: {
    /** The break to change, or a new one's starting point (`id` absent = new). */
    initial: Partial<PlannedBreak>;
    /** The session's items in order (a circuit by its name), for "after ...". */
    itemNames: string[];
    onSave: (b: PlannedBreak) => void;
    onRemove?: () => void;
    onClose: () => void;
  } = $props();

  // svelte-ignore state_referenced_locally
  let at = $state(String(initial.at ?? itemNames.length));
  // svelte-ignore state_referenced_locally
  let minutes = $state(String(initial.minutes ?? 20));
  // svelte-ignore state_referenced_locally
  let kind = $state<BreakReason>(initial.kind ?? 'food');
  // svelte-ignore state_referenced_locally
  let note = $state(initial.note ?? '');
  let error = $state('');
  const QUICK = [10, 20, 30, 45];

  function save() {
    const r = cleanPlannedBreak({ id: initial.id ?? generateId(), at: Number(at), minutes: Number(minutes), kind, note }, itemNames.length);
    if ('error' in r) { error = r.error; return; }
    onSave(r);
  }
</script>

<Sheet title={initial.id ? 'Planned break' : 'Plan a break'} level="nested" {onClose}>
  <form class="space-y-4" id="planned-break-form" onsubmit={(e) => { e.preventDefault(); save(); }}>
    <div class="space-y-1">
      <!-- "Moving" here: "Moving spots" wraps in a four-way selector on a small phone; the session and the AI keep the full name. -->
      <span class="text-label text-content-subtle ml-1">For</span>
      <Segmented full label="Kind of break" value={kind} onChange={(v) => (kind = v)} options={PLANNED_BREAK_KINDS.map((k) => ({ value: k, label: k === 'moving' ? 'Moving' : breakReasonLabel(k) }))} />
    </div>
    <!-- Minutes needs two digits; When gets the rest, so "After Core A" fits on a narrow phone. -->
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
      <input type="text" bind:value={note} maxlength="200" placeholder={kind === 'food' ? 'Dinner: rice and chicken, light on fat' : 'Stretch, drink, cool down the fingers'} class="field" />
    </label>
    {#if error}<p class="text-caption text-danger px-1" role="alert">{error}</p>{/if}
  </form>
  {#snippet footer()}
    {#if onRemove}<button type="button" class="btn btn-ghost text-danger" onclick={onRemove}>Remove</button>{/if}
    <button type="submit" form="planned-break-form" class="btn btn-primary flex-1">{initial.id ? 'Save' : 'Add break'}</button>
  {/snippet}
</Sheet>
