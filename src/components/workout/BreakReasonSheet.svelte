<script lang="ts">
  /**
   * "Why the break?" - asked when resuming without a reason (Nathan: always
   * ask), or afterwards for a break that ended without one (the
   * notification's Resume). One tap on a reason answers; Skip goes on without.
   */
  import Sheet from '../ui/Sheet.svelte';
  import Icon from '@iconify/svelte';
  import { BREAK_REASONS } from '../../lib/session/breaks';
  import type { BreakReason } from '../../lib/types';
  import { formatMinutes } from '../../lib/format';

  let { minutes, onAnswer, onClose }: { minutes: number; onAnswer: (reason: BreakReason | undefined, note: string) => void; onClose: () => void } = $props();
  let note = $state('');
</script>

<Sheet title="Why the break?" subtitle="{formatMinutes(Math.max(1, Math.round(minutes)))} - the coach sees it with the session" level="nested" {onClose}>
  <div class="space-y-3">
    <div class="grid grid-cols-2 gap-2">
      {#each BREAK_REASONS as r (r.id)}
        <button type="button" onclick={() => onAnswer(r.id, note)} class="flex items-center gap-2 min-h-12 px-3 rounded-card bg-surface-elevated/60 hover:bg-surface-elevated text-left text-label text-content">
          <Icon icon={r.icon} class="text-xl text-primary shrink-0" /> {r.label}
        </button>
      {/each}
    </div>
    <label class="block">
      <span class="sr-only">Note</span>
      <input type="text" bind:value={note} maxlength="200" placeholder="A note (optional), then pick a reason" class="field" />
    </label>
  </div>
  {#snippet footer()}
    <button type="button" class="btn btn-ghost flex-1" onclick={() => onAnswer(undefined, note)}>Skip</button>
  {/snippet}
</Sheet>
