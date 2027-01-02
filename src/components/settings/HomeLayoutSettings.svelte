<script lang="ts">
  /**
   * Settings → Home: the two cards that can be switched off, and the summary rows under the cards - what shows and in
   * which order. Today and Needs a look are always there; what each part shows is fixed (docs/ux-overhaul-plan.md, 4.6).
   *
   * Rows reorder via `svelte-dnd-action`'s `dragHandleZone`/`dragHandle` (handle only, so a scroll never starts a drag).
   */
  import Icon from '@iconify/svelte';
  import { dragHandleZone, dragHandle, type DndEvent } from 'svelte-dnd-action';
  import { motionMs } from '../../lib/motion';
  import { trainingState } from '../../lib/state.svelte';
  import { HOME_CARD_IDS, type HomeCardId, type HomeRowId } from '../../lib/preferences/migrate';
  import Toggle from '../ui/Toggle.svelte';

  const CARDS: Record<HomeCardId, { label: string; hint: string }> = {
    checkIn: { label: 'Check in', hint: 'Open pain issues, bodyweight and habits as chips.' },
    thisWeek: { label: 'This week', hint: 'Sessions, minutes, load and load ratio. Tap its title for the training mix.' },
  };
  const ROWS: Record<HomeRowId, string> = {
    weekRecap: 'Week recap',
    trainingBlock: 'Phase',
    competition: 'Next goal',
    progress: 'Progress',
    recentActivity: 'Recent activity',
    weather: 'Weather & crags',
    timer: 'Timers',
  };
  const isRow = (id: string): id is HomeRowId => id in ROWS;
  interface RowItem { id: HomeRowId; visible: boolean }

  // A local copy the drag can reorder while it runs; `setHomeSectionOrder` writes once, on drop.
  const stored = $derived(trainingState.homeSections.flatMap((s): RowItem[] => (isRow(s.id) ? [{ id: s.id, visible: s.visible }] : [])));
  let items = $state<RowItem[]>([]);
  $effect.pre(() => {
    items = stored;
  });

  const shows = (id: HomeCardId) => trainingState.homeSections.some((s) => s.id === id && s.visible);

  function handleConsider(e: CustomEvent<DndEvent<RowItem>>) {
    items = e.detail.items;
  }
  function handleFinalize(e: CustomEvent<DndEvent<RowItem>>) {
    items = e.detail.items;
    trainingState.setHomeSectionOrder(items.map((s) => s.id));
  }
</script>

<div class="card space-y-2 animate-in fade-in">
  <h2 class="text-section uppercase text-content-muted px-1">Cards</h2>
  <p class="text-caption text-content-subtle px-1">Today is always there, and Needs a look when something does.</p>
  {#each HOME_CARD_IDS as id (id)}
    <Toggle checked={shows(id)} onChange={(v) => trainingState.setHomeSectionVisible(id, v)} label={CARDS[id].label} hint={CARDS[id].hint} />
  {/each}
</div>

<div class="card space-y-2 animate-in fade-in">
  <h2 class="text-section uppercase text-content-muted px-1">Rows</h2>
  <p class="text-caption text-content-subtle px-1">One line each under the cards; a tap on Home opens the rest. Drag the handle to reorder. A row with nothing to say yet stays away.</p>
  <div
    class="divide-y divide-border"
    use:dragHandleZone={{ items, flipDurationMs: motionMs(150), dropTargetClasses: ['ring-2', 'ring-primary/40'] }}
    onconsider={handleConsider}
    onfinalize={handleFinalize}
  >
    {#each items as row (row.id)}
      <div class="flex items-center gap-1">
        <div use:dragHandle class="cursor-grab active:cursor-grabbing text-content-subtle touch-none grid place-items-center min-w-11 min-h-11" aria-label="Drag to reorder {ROWS[row.id]}">
          <Icon icon="ic:baseline-drag-indicator" class="text-xl" />
        </div>
        <div class="flex-1 min-w-0">
          <Toggle checked={row.visible} onChange={(v) => trainingState.setHomeSectionVisible(row.id, v)} label={ROWS[row.id]} />
        </div>
      </div>
    {/each}
  </div>
</div>
