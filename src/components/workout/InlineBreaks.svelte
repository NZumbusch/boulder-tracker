<script lang="ts">
  /**
   * The breaks that sit at one place among a session's items (before item `at`; at = items: after the last), shown in
   * place like the live session shows them - for the session view and the editor. A finished session marks a planned
   * break it skipped as not taken; `onEdit` makes a planned break tappable (the planned session's editor), `onEditDone`
   * every break of a done one (its editor: change a break taken, or say a planned one was taken after all).
   */
  import type { PlannedBreak, SessionBreak, Workout } from '../../lib/types';
  import { breaksAtPosition } from '../../lib/session/breaks';
  import BreakRow from './BreakRow.svelte';

  let { workout, at, onEdit, onEditDone }: {
    workout: Pick<Workout, 'exercises' | 'groups' | 'plannedBreaks' | 'breaks' | 'status'>;
    at: number;
    onEdit?: (b: PlannedBreak) => void;
    /** A done session's editor: tap a break taken to change it, a planned one not taken to say it was. */
    onEditDone?: (b: { planned?: PlannedBreak; taken?: SessionBreak }) => void;
  } = $props();
  const list = $derived(breaksAtPosition(workout, at));
  const done = $derived(workout.status === 'completed');
</script>

{#each list as b (b.planned?.id ?? b.taken?.id)}
  <BreakRow planned={b.planned} taken={b.taken} missed={done && !!b.planned && !b.taken}
    onEdit={done ? (onEditDone ? () => onEditDone!(b) : undefined) : onEdit && b.planned ? () => onEdit!(b.planned!) : undefined} />
{/each}
