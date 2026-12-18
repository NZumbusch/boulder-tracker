<script lang="ts">
  /**
   * The breaks that sit at one place among a session's items (before item `at`; at = items: after the last), shown in
   * place like the live session shows them - for the session view and the editor. A finished session marks a planned
   * break it skipped as not taken; `onEdit` makes a planned break tappable (the planned session's editor).
   */
  import type { PlannedBreak, Workout } from '../../lib/types';
  import { breaksAtPosition } from '../../lib/session/breaks';
  import BreakRow from './BreakRow.svelte';

  let { workout, at, onEdit }: {
    workout: Pick<Workout, 'exercises' | 'groups' | 'plannedBreaks' | 'breaks' | 'status'>;
    at: number;
    onEdit?: (b: PlannedBreak) => void;
  } = $props();
  const list = $derived(breaksAtPosition(workout, at));
  const done = $derived(workout.status === 'completed');
</script>

{#each list as b (b.planned?.id ?? b.taken?.id)}
  <BreakRow planned={b.planned} taken={b.taken} missed={done && !!b.planned && !b.taken}
    onEdit={onEdit && b.planned && !done ? () => onEdit!(b.planned!) : undefined} />
{/each}
