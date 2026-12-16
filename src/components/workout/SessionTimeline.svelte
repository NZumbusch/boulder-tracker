<script lang="ts">
  /**
   * Where a done session's time went: one slim bar of its recorded stretches in order (warm-up, each exercise,
   * changeovers, breaks) and one line of totals under it. Tap the bar to read a stretch. Nothing for a session
   * logged without a live session (no stretches recorded).
   */
  import type { SegmentKind, Workout } from '../../lib/types';
  import { segmentTotals, SEGMENT_LABEL } from '../../lib/session/phases';
  import { formatMinutes } from '../../lib/session/formatSession';
  import { slotTypeName } from '../../lib/exerciseSlot';
  import { trainingState } from '../../lib/state.svelte';

  let { workout }: { workout: Workout } = $props();

  const segments = $derived(workout.segments ?? []);
  const total = $derived(segments.reduce((t, s) => t + s.minutes, 0));
  const totals = $derived(segmentTotals(workout));
  const ORDER: SegmentKind[] = ['warmup', 'exercise', 'changeover', 'break'];
  const COLOR: Record<SegmentKind, string> = { warmup: 'bg-tertiary', exercise: 'bg-primary', changeover: 'bg-content-subtle/35', break: 'bg-warning' };
  const nameOf = (s: (typeof segments)[number]) => {
    if (s.kind !== 'exercise') return SEGMENT_LABEL[s.kind].replace(/s$/, '');
    const slot = workout.exercises.find((e) => e.id === s.slotId);
    const group = slot?.groupId ? workout.groups?.find((g) => g.id === slot.groupId) : undefined;
    return group ? group.name || 'Circuit' : slot ? slotTypeName(slot, trainingState.exerciseTypes) : 'Exercise';
  };
  let picked = $state<number | null>(null);
  const mins = (m: number) => formatMinutes(Math.max(1, Math.round(m)));
</script>

{#if segments.length > 0 && total >= 1}
  <section class="p-3.5 bg-surface-elevated/50 rounded-card space-y-2" aria-label="Where the time went">
    <div class="flex h-3 rounded-full overflow-hidden gap-px" role="group" aria-label="The session's stretches in order">
      {#each segments as s, i}
        <button
          type="button"
          onclick={() => (picked = picked === i ? null : i)}
          class="h-full {COLOR[s.kind]} {picked !== null && picked !== i ? 'opacity-40' : ''} transition-opacity min-w-[2px]"
          style="flex: {Math.max(s.minutes, 0.2)} 1 0"
          aria-label="{nameOf(s)}: {mins(s.minutes)}"
          aria-pressed={picked === i}
        ></button>
      {/each}
    </div>
    <p class="text-caption text-content-subtle tabular-nums min-h-4" aria-live="polite">
      {#if picked !== null && segments[picked]}
        <span class="text-content">{nameOf(segments[picked])}</span> · {mins(segments[picked].minutes)} · from {new Date(segments[picked].start).toTimeString().slice(0, 5)}
      {:else}
        <span class="flex flex-wrap gap-x-3 gap-y-0.5">
          {#each ORDER.filter((k) => totals[k] >= 0.5) as k}
            <span class="inline-flex items-center gap-1"><span class="inline-block w-2 h-2 rounded-full {COLOR[k]}" aria-hidden="true"></span>{SEGMENT_LABEL[k]} {mins(totals[k])}</span>
          {/each}
        </span>
      {/if}
    </p>
  </section>
{/if}
