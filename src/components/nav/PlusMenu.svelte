<script lang="ts">
  /**
   * The menu a held + opens, just above it (`lib/navigation/plus`): log, add to the plan, record a test, timer. The row
   * nearest the thumb is the plain "log". A finger still down from the hold can slide to a row and lift; otherwise tap
   * one, or anywhere else to close. Also the host of the "Record a test" sheet it leads to.
   */
  import Icon from '@iconify/svelte';
  import { trainingState } from '../../lib/state.svelte';
  import { plus } from '../../lib/navigation/plus.svelte';
  import Dialog from '../ui/Dialog.svelte';
  import Sheet from '../ui/Sheet.svelte';
  import BenchmarkForm from '../common/BenchmarkForm.svelte';

  const WIDTH = 216;
  const EDGE = 12;
  /** Centred on the button, but never past the screen's edge (the floating + sits in the corner). */
  const place = $derived.by(() => {
    const a = plus.anchor;
    if (!a) return '';
    const left = Math.min(Math.max(EDGE, a.left + a.width / 2 - WIDTH / 2), window.innerWidth - WIDTH - EDGE);
    return `left: ${left}px; bottom: ${window.innerHeight - a.top + 10}px; width: ${WIDTH}px`;
  });
</script>

<!-- A rotation moves the button: the menu would hang in the air. -->
<svelte:window onresize={() => plus.close()} />

{#if plus.anchor}
  <Dialog onClose={() => plus.close()} label="Add">
    <button class="absolute inset-0 bg-scrim animate-in fade-in duration-150" aria-label="Close" tabindex="-1" onclick={() => plus.close()}></button>
    <div class="absolute p-1.5 rounded-card bg-surface border border-border shadow-card animate-in fade-in slide-in-from-bottom-2 duration-150" style={place}>
      {#each plus.rows as row (row.id)}
        <button
          type="button"
          data-plus-row={row.id}
          onclick={() => plus.choose(row.id)}
          class="w-full min-h-12 px-3 flex items-center gap-3 rounded-control text-left text-label font-semibold text-content transition-colors {plus.hot === row.id ? 'bg-surface-elevated' : 'hover:bg-surface-elevated/60'}"
        >
          <Icon icon={row.icon} class="text-xl shrink-0 text-primary" />{row.label}
        </button>
      {/each}
    </div>
  </Dialog>
{/if}

{#if plus.testOpen}
  <Sheet title="Record a test" onClose={() => (plus.testOpen = false)}>
    <BenchmarkForm inSheet weekId={trainingState.currentWeekId} onSave={() => (plus.testOpen = false)} onCancel={() => (plus.testOpen = false)} />
  </Sheet>
{/if}
