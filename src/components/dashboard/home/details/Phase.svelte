<script lang="ts">
  /** The current phase: week position, load per week, what's next, and its note. */
  import { trainingState } from '../../../../lib/state.svelte';
  import type { HomeData } from '../homeData.svelte';
  import { blockWeekIds } from '../../../../lib/planning/trainingBlocks';
  import { nextBlock, daysUntilDate, blockLoadTrend } from '../../../../lib/planning/blockOutlook';
  import { openPhases } from '../../../../lib/plan/phasesPage.svelte';
  import NoteSheet from '../../../common/NoteSheet.svelte';
  import Icon from '@iconify/svelte';
  import { formatDay, formatDayRange, formatWeekRange } from '../../../../lib/format';
  import { LEGACY_LOAD_NOTE } from '../../../../lib/metrics';

  let { data, onLeave }: { data: HomeData; /** Called before another screen opens, so the sheet closes. */ onLeave: () => void } = $props();

  const currentWeekId = $derived(data.currentWeekId);
  const dominantBlock = $derived(data.dominantBlock);
  const currentPhaseName = $derived(data.currentPhaseName);
  const blockWeekPosition = $derived(data.blockWeekPosition);
  let noteOpen = $state(false);
  const upcomingBlock = $derived(nextBlock(trainingState.trainingBlocks, data.todayIso));
  const daysToNextBlock = $derived(upcomingBlock ? daysUntilDate(upcomingBlock.startDate, data.todayIso) : undefined);
  const blockTrend = $derived(
    dominantBlock
      ? blockLoadTrend(blockWeekIds(dominantBlock), (id) => trainingState.weekFacts(id))
      : [],
  );
  // Tap a week's bar to read its numbers (a hover title does nothing on a phone); the current week is read by default.
  let pickedWeek = $state<string | null>(null);
  const readout = $derived(blockTrend.find((b) => b.weekId === (pickedWeek ?? currentWeekId)));
  const blockTrendMax = $derived(Math.max(1, ...blockTrend.map((b) => Math.max(b.planned, b.actual))));
</script>

<div class="space-y-3">
  {#if dominantBlock}
    <p class="text-body text-content font-bold">{dominantBlock.name}{currentPhaseName && currentPhaseName !== dominantBlock.name ? ` (${currentPhaseName})` : ''}</p>
    {#if blockWeekPosition}
      <div class="flex items-center gap-3">
        <span class="text-caption text-content-subtle shrink-0">Week {blockWeekPosition.week} of {blockWeekPosition.of}</span>
        {#if blockWeekPosition.of > 12}
          <div class="flex-1 h-1.5 rounded-full bg-surface-elevated overflow-hidden" aria-hidden="true">
            <div class="h-full bg-primary rounded-full" style="width: {(blockWeekPosition.week / blockWeekPosition.of) * 100}%"></div>
          </div>
        {:else}
          <div class="flex gap-1 flex-1" aria-hidden="true">
            {#each Array(blockWeekPosition.of) as _, i}
              <div class="flex-1 h-1.5 rounded-full {i < blockWeekPosition.week ? 'bg-primary' : 'bg-surface-elevated'}"></div>
            {/each}
          </div>
        {/if}
      </div>
    {/if}
    {#if blockTrend.some((b) => b.planned > 0 || b.actual > 0)}
      <div class="flex items-end gap-1 h-10 mt-1" role="group" aria-label="Load done against planned load, per week of this phase">
        {#each blockTrend as bar}
          {@const isCurrent = bar.weekId === currentWeekId}
          <button
            type="button"
            onclick={() => (pickedWeek = bar.weekId)}
            class="flex-1 h-full flex items-end relative {readout?.weekId === bar.weekId ? 'opacity-100' : 'opacity-70'}"
            aria-label="{formatWeekRange(bar.weekId)}: load {bar.actual} done of {bar.planned} planned"
            aria-pressed={readout?.weekId === bar.weekId}
          >
            <div class="absolute inset-x-0 bottom-0 rounded-t-control border border-dashed {isCurrent ? 'border-primary/60' : 'border-border-strong/60'}" style="height: {(bar.planned / blockTrendMax) * 100}%"></div>
            <div class="relative w-full rounded-t-control {isCurrent ? 'bg-primary' : 'bg-primary/50'}" style="height: {(bar.actual / blockTrendMax) * 100}%"></div>
          </button>
        {/each}
      </div>
      {#if readout}
        <p class="text-caption text-content-muted tabular-nums">{formatWeekRange(readout.weekId)}{readout.weekId === currentWeekId ? ' (this week)' : ''}: load {readout.actual} done of {readout.planned} planned</p>
      {/if}
      <p class="text-caption text-content-subtle flex items-center gap-x-3 gap-y-1 flex-wrap">
        <span class="inline-flex items-center gap-1.5"><span class="w-3 h-2 rounded-sm bg-primary/60 inline-block" aria-hidden="true"></span>Load done</span>
        <span class="inline-flex items-center gap-1.5"><span class="w-3 h-2 rounded-sm border border-dashed border-border-strong inline-block" aria-hidden="true"></span>Planned load</span>
      </p>
      {#if blockTrend.some((b) => b.legacy)}
        <p class="text-caption text-content-subtle">{LEGACY_LOAD_NOTE}</p>
      {/if}
    {/if}
  {:else}
    <p class="text-caption text-content-subtle italic">No phase covers this week.</p>
  {/if}
  {#if upcomingBlock && daysToNextBlock !== undefined}
    {@const nextPhase = trainingState.phaseDefs.find((p) => p.id === upcomingBlock.phaseId)?.name}
    <p class="text-caption text-content-subtle flex items-center gap-1 pt-1">
      <Icon icon="ic:baseline-arrow-forward" class="text-xs shrink-0" />
      <span class="truncate">Next: <span class="text-content-muted">{upcomingBlock.name}{nextPhase && nextPhase !== upcomingBlock.name ? ` (${nextPhase})` : ''}</span> · {daysToNextBlock === 0 ? 'today' : `in ${daysToNextBlock} day${daysToNextBlock === 1 ? '' : 's'}`} ({formatDay(upcomingBlock.startDate)})</span>
    </p>
  {/if}
  <div class="flex flex-wrap gap-x-4">
  {#if dominantBlock}
    <button onclick={() => noteOpen = true} class="btn-quiet -ml-1 px-1 gap-1.5 text-label text-primary"><Icon icon={dominantBlock.notes ? 'ic:baseline-sticky-note-2' : 'ic:outline-sticky-note-2'} class="text-base" />{dominantBlock.notes ? 'Phase note' : 'Add a note'}</button>
  {/if}
    <button onclick={() => { onLeave(); openPhases(); }} class="btn-quiet -ml-1 px-1 gap-1.5 text-label text-primary"><Icon icon="ic:baseline-view-timeline" class="text-base" />All phases</button>
  </div>
</div>

{#if noteOpen && dominantBlock}
  {@const block = dominantBlock}
  <NoteSheet
    title="{block.name} note"
    subtitle="{currentPhaseName ?? 'Phase'} · {formatDayRange(block.startDate, block.endDate)}"
    text={block.notes ?? ''}
    placeholder="What this phase is for, how to progress it…"
    onSave={(text) => trainingState.saveBlockNotes(block.id, text)}
    onClose={() => noteOpen = false}
  />
{/if}
