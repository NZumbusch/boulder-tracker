<script lang="ts">
  /** Saved timers. Home has a row for them only once a timer has been saved (Timer sheet -> Save as a preset). */
  import Icon from '@iconify/svelte';
  import { trainingState } from '../../../../lib/state.svelte';
  import { describePreset } from '../../../../lib/timer/presets';
  import { openQuickTimerSheet, startQuickRun } from '../../../../lib/timer/quickTimer.svelte';

  let { onLeave }: { /** The sheet closes as a timer starts or the Timer sheet opens. */ onLeave: () => void } = $props();
  const presets = $derived(trainingState.timerPresets);
</script>

{#if presets.length > 0}
  <div class="space-y-1">
    <div class="divide-y divide-border">
      {#each presets as p (p.id)}
        <button onclick={() => { onLeave(); startQuickRun({ title: p.name, variant: p.variant, values: p.values, leadIn: p.leadIn }); }} class="w-full flex items-center gap-3 py-2.5 text-left" aria-label="Start {p.name}">
          <span class="min-w-0 flex-1">
            <span class="block text-body text-content truncate">{p.name}</span>
            <span class="block text-caption text-content-subtle truncate">{describePreset(p)}</span>
          </span>
          <Icon icon="ic:baseline-play-circle" class="text-2xl text-primary shrink-0" />
        </button>
      {/each}
    </div>
    <button onclick={() => { onLeave(); openQuickTimerSheet(); }} class="btn-quiet w-full justify-start text-label font-bold text-primary px-0.5">Another timer…</button>
  </div>
{/if}
