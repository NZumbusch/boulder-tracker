<script lang="ts">
  /**
   * The planned breaks of a session or phase template, in order, with "Plan a break" - for the session editor and the
   * template editor (the live session shows them between its items instead). A done session lists the breaks taken.
   */
  import type { ExerciseGroup, ExerciseSlot, PlannedBreak, SessionBreak } from '../../lib/types';
  import { plannedBreaksOf } from '../../lib/session/breaks';
  import { workoutItems } from '../../lib/exercise/groups';
  import { slotTypeName } from '../../lib/exerciseSlot';
  import { trainingState } from '../../lib/state.svelte';
  import BreakRow from './BreakRow.svelte';
  import PlannedBreakSheet from './PlannedBreakSheet.svelte';
  import Icon from '@iconify/svelte';

  let { exercises, groups, breaks, taken = [], onChange, showAdd = true, listed = true }: {
    exercises: ExerciseSlot[];
    groups?: ExerciseGroup[];
    breaks?: PlannedBreak[];
    taken?: SessionBreak[];
    onChange?: (breaks: PlannedBreak[]) => void;
    /** false: the host has its own "Break" button that calls `add()` (the session editor's add box). */
    showAdd?: boolean;
    /** false: the host shows the breaks itself (in place, InlineBreaks) and uses this only for its sheet: `add()`, `edit()`. */
    listed?: boolean;
  } = $props();

  const items = $derived(workoutItems({ exercises, groups }));
  const itemNames = $derived(items.map((it) => (it.kind === 'group' ? it.group.name || 'the circuit' : slotTypeName(it.slot, trainingState.exerciseTypes))));
  const list = $derived(plannedBreaksOf({ exercises, groups, plannedBreaks: breaks }));
  const where = (at: number) => (at === 0 ? 'before the first' : `after ${itemNames[at - 1] ?? 'the last'}`);
  let editing = $state<Partial<PlannedBreak> | null>(null);

  /** Opens the sheet for a new break, after the last item. */
  export function add() {
    if (onChange) editing = { at: itemNames.length };
  }

  /** Opens the sheet on a planned break to change or remove it. */
  export function edit(b: PlannedBreak) {
    if (onChange) editing = { ...b };
  }

  function save(b: PlannedBreak) {
    onChange?.([...list.filter((x) => x.id !== b.id), b]);
    editing = null;
  }
</script>

{#if listed && (list.length || taken.length || (onChange && showAdd))}
  <div class="space-y-1.5">
    {#if list.length || taken.length}<h4 class="text-caption uppercase tracking-wide text-content-subtle px-1">Breaks</h4>{/if}
    {#each list as b (b.id)}
      <div>
        <BreakRow planned={{ ...b, note: [where(b.at), b.note].filter(Boolean).join(' · ') }} taken={taken.find((t) => t.plannedId === b.id)} onEdit={onChange ? () => (editing = { ...b }) : undefined} />
      </div>
    {/each}
    {#each taken.filter((t) => !t.plannedId) as t (t.id)}
      <BreakRow taken={{ ...t, note: [where(t.at), t.note].filter(Boolean).join(' · ') }} />
    {/each}
    {#if onChange && showAdd}
      <button type="button" onclick={add} class="w-full min-h-11 py-2.5 rounded-control border border-dashed border-border-strong text-label text-content-muted hover:text-content transition-colors flex items-center justify-center gap-1.5">
        <Icon icon="ic:baseline-free-breakfast" class="text-base" /> Plan a break
      </button>
    {/if}
  </div>
{/if}

{#if editing && onChange}
  <PlannedBreakSheet initial={editing} {itemNames} onSave={save} onRemove={editing.id ? () => { onChange?.(list.filter((x) => x.id !== editing!.id)); editing = null; } : undefined} onClose={() => (editing = null)} />
{/if}
