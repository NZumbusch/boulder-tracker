<script lang="ts">
  /**
   * A look back at a week: sessions done against the plan, load against the
   * week before, time trained, the training mix, sends and pain. At the
   * always the last finished week (`recapWeekId`) - the running one is This Week.
   */
  import { trainingState } from '../../../lib/state.svelte';
  import type { HomeData } from './homeData.svelte';
  import { decrementWeekId } from '../../../lib/dateUtils';
  import InfoButton from '../../common/InfoButton.svelte';
  import { recapWeekId, buildWeekRecap } from '../../../lib/planning/weekRecap';
  import { joinParts, G } from './format';
  import SectionHeader from './SectionHeader.svelte';
  import Icon from '@iconify/svelte';
  import { weeklyReview } from '../../../lib/analytics/weeklyReview';
  import { formatMinutes } from '../../../lib/format';

  let { data }: { data: HomeData } = $props();

  const weekId = $derived(recapWeekId(data.asOf));
  const recap = $derived(buildWeekRecap({
    weekId,
    workouts: trainingState.getWorkoutsForWeek(weekId),
    prevWorkouts: trainingState.getWorkoutsForWeek(decrementWeekId(weekId)),
    ascents: trainingState.outdoorAscents,
    painLogs: trainingState.painLogs,
    exerciseTypes: trainingState.exerciseTypes,
    analyticsCategories: trainingState.analyticsCategories,
    asOf: data.asOf,
    doneByImport: trainingState.doneByImportIds,
    learned: trainingState.learnedDurations,
  }));
  const loadChange = $derived(recap.prevLoad > 0 ? (recap.load - recap.prevLoad) / recap.prevLoad : undefined);
  // Beyond climbing: other training and recovery for the same week (the lines about climbing are above already).
  const review = $derived(weeklyReview(weekId, {
    workouts: trainingState.getWorkoutsForWeek(weekId),
    activities: trainingState.externalActivities,
    dailyMetrics: trainingState.dailyMetrics,
    loadConfig: trainingState.externalLoadConfig,
    hrvDip: trainingState.readinessConfig.hrvDip,
  }));
  const beyondClimbing = $derived(review.lines.filter((l) => !l.startsWith('Climbing:') && !l.startsWith('Total load') && l !== 'No training logged this week.'));
  const mixTotal = $derived(recap.mix.reduce((sum, m) => sum + m.minutes, 0));
  const categoryColor = (name: string) => trainingState.analyticsCategories.find((c) => c.name === name)?.color ?? 'bg-content-subtle';
</script>

<div class="card space-y-3">
  <SectionHeader label="Week Recap"
    subtitle={recap.isCurrentWeek ? `This week so far · ${trainingState.weekLabel(weekId)}` : `Last week · ${trainingState.weekLabel(weekId)}`} />

  {#if recap.planned === 0 && recap.sends.length === 0}
    <p class="text-caption text-content-subtle italic">Nothing planned or logged that week.</p>
  {:else}
    <div class="flex items-baseline justify-between gap-3">
      <p class="text-body text-content">
        <span class="text-metric tabular-nums">{recap.done}</span>
        <span class="text-content-subtle">of {recap.planned} session{recap.planned === 1 ? '' : 's'} done</span>
      </p>
      {#if recap.missed || recap.skipped}
        <span class="text-caption text-content-subtle shrink-0">{joinParts(recap.missed > 0 && `${recap.missed} missed`, recap.skipped > 0 && `${recap.skipped} skipped`)}</span>
      {/if}
    </div>

    {#if recap.done > 0}
      <p class="text-caption text-content-subtle tabular-nums flex items-center gap-1.5">
        <span>{joinParts(`load ${Math.round(recap.load)}`, recap.minutes > 0 && formatMinutes(recap.minutes))}</span>
        <InfoButton term="load" />
        {#if trainingState.homeDetails['weekRecap.compare'] && loadChange !== undefined && Math.abs(loadChange) >= 0.05}
          <span class="flex items-center text-content-muted">
            <Icon icon={loadChange > 0 ? 'ic:baseline-arrow-upward' : 'ic:baseline-arrow-downward'} class="text-xs" aria-hidden="true" />
            <span class="sr-only">{loadChange > 0 ? 'Up' : 'Down'} </span>{Math.abs(Math.round(loadChange * 100))}% vs the week before
          </span>
        {/if}
      </p>
    {/if}

    {#if trainingState.homeDetails['weekRecap.mix'] && mixTotal > 0}
      <div class="space-y-1.5">
        <p class="text-caption text-content-subtle flex items-center gap-1">Training mix <InfoButton term="mix" /></p>
        <div class="flex h-2.5 rounded-full overflow-hidden gap-[2px]" aria-hidden="true">
          {#each recap.mix as m}
            <div class={categoryColor(m.name)} style="width: {(m.minutes / mixTotal) * 100}%"></div>
          {/each}
        </div>
        <p class="text-caption text-content-subtle flex flex-wrap gap-x-3 gap-y-0.5">
          {#each recap.mix.slice(0, 3) as m}
            <span class="inline-flex items-center gap-1"><span class="w-2 h-2 rounded-full {categoryColor(m.name)}" aria-hidden="true"></span>{m.name} {formatMinutes(m.minutes)}</span>
          {/each}
          {#if recap.mix.length > 3}<span>+{recap.mix.length - 3} more</span>{/if}
        </p>
      </div>
    {/if}

    {#if trainingState.homeDetails['weekRecap.sends'] && (recap.sends.length > 0 || recap.painEntries > 0)}
      <div class="pt-2 border-t border-border/60 space-y-1">
        {#if recap.sends.length > 0}
          <p class="text-caption text-content-muted flex items-center gap-1.5">
            <Icon icon="ic:baseline-terrain" class="text-sm text-primary shrink-0" />
            {recap.sends.length} send{recap.sends.length === 1 ? '' : 's'}{recap.hardest ? ` · hardest ${G(recap.hardest.grade)}${recap.hardest.name ? ` (${recap.hardest.name})` : ''}` : ''}
          </p>
        {/if}
        {#if recap.painEntries > 0}
          <p class="text-caption text-content-muted flex items-center gap-1.5">
            <Icon icon="ic:baseline-healing" class="text-sm text-status-caution shrink-0" />
            {recap.painEntries} pain entr{recap.painEntries === 1 ? 'y' : 'ies'}
          </p>
        {/if}
      </div>
    {/if}
  {/if}

  {#if trainingState.homeDetails['weekRecap.review'] && (beyondClimbing.length > 0 || review.remark)}
    <div class="pt-2 border-t border-border/60 space-y-1" data-testid="week-review">
      {#each beyondClimbing as line}<p class="text-caption text-content-muted">{line}</p>{/each}
      {#if review.remark}<p class="text-caption text-content font-semibold">{review.remark}</p>{/if}
    </div>
  {/if}
</div>
