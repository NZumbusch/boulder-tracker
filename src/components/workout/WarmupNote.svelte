<script lang="ts">
  /** A session's planned warm-up, read-only, above its exercises (the session view, the preview). */
  import type { SessionWarmup } from '../../lib/types';
  import Icon from '@iconify/svelte';
  import { formatMinutes } from '../../lib/format';
  /** `done`: a finished session, where the timeline above shows the warm-up's real time, so the minutes here read as the plan. */
  let { warmup, done = false }: { warmup?: SessionWarmup; done?: boolean } = $props();
  const notes = $derived(warmup?.notes?.trim() ?? '');
</script>

{#if warmup && (warmup.minutes || notes)}
  <div class="flex gap-3 p-3.5 bg-surface-elevated/50 rounded-card">
    <Icon icon="ic:baseline-whatshot" class="text-lg text-tertiary shrink-0 mt-0.5" />
    <div class="min-w-0 space-y-0.5">
      <p class="text-label text-content">Warm-up{warmup.minutes ? ` · ${done ? 'planned ' : ''}${formatMinutes(warmup.minutes)}` : ''}</p>
      {#if notes}<p class="text-body text-content-muted whitespace-pre-line leading-relaxed">{notes}</p>{/if}
    </div>
  </div>
{/if}
