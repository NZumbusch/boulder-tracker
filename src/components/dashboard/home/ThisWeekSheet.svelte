<script lang="ts">
  /** Behind the This week card: minutes per category so far, the weekly targets, and the sessions missed, to open or skip. */
  import { trainingState } from '../../../lib/state.svelte';
  import type { HomeData } from './homeData.svelte';
  import type { Workout } from '../../../lib/types';
  import { buildWeekRecap } from '../../../lib/planning/weekRecap';
  import { missedWorkouts } from '../../../lib/planning/weekStatus';
  import { decrementWeekId } from '../../../lib/dateUtils';
  import { hasTargets, isFingerSession, weekProgress, weekProgressText } from '../../../lib/analytics/targets';
  import { fingerCategoryIds } from '../../../lib/analytics/proMetrics';
  import { openWorkout } from '../../../lib/workoutModal.svelte';
  import { showUndo } from '../../../lib/toast.svelte';
  import { formatMinutes } from '../../../lib/format';
  import InfoButton from '../../common/InfoButton.svelte';
  import Sheet from '../../ui/Sheet.svelte';
  import Icon from '@iconify/svelte';

  let { data, onClose }: { data: HomeData; onClose: () => void } = $props();

  const recap = $derived(buildWeekRecap({
    weekId: data.currentWeekId,
    workouts: data.weekWorkouts,
    prevWorkouts: trainingState.getWorkoutsForWeek(decrementWeekId(data.currentWeekId)),
    ascents: trainingState.outdoorAscents,
    painLogs: trainingState.painLogs,
    exerciseTypes: trainingState.exerciseTypes,
    analyticsCategories: trainingState.analyticsCategories,
    asOf: data.asOf,
    doneByImport: trainingState.doneByImportIds,
    learned: trainingState.learnedDurations,
  }));
  const mixTotal = $derived(recap.mix.reduce((sum, m) => sum + m.minutes, 0));
  const categoryColor = (name: string) => trainingState.analyticsCategories.find((c) => c.name === name)?.color ?? 'bg-content-subtle';
  // The running week against the weekly targets, when there are any.
  const targets = $derived(trainingState.athleteProfile?.targets);
  const targetProgress = $derived.by(() => {
    if (!hasTargets(targets)) return undefined;
    const fingers = fingerCategoryIds(trainingState.analyticsCategories, trainingState.fingerCategoryIds);
    return weekProgress(targets, data.weekWorkouts.filter((w) => w.status === 'completed'), (w) => isFingerSession(w, trainingState.exerciseTypes, trainingState.analyticsCategories, fingers));
  });
  // Earlier sessions this week that were neither logged nor skipped.
  const missed = $derived(missedWorkouts(data.weekWorkouts, data.todayName, trainingState.doneByImportIds));
  /** "Skip": keeps the session in the plan (and its planned load) but marks every slot skipped, so it stops counting as missed. */
  async function skipWorkout(workout: Workout) {
    const before = $state.snapshot(workout) as Workout;
    showUndo(`Skipped "${workout.notes || 'Session'}"`, async () => { await trainingState.saveWorkout(before); });
    await trainingState.saveWorkout({
      ...$state.snapshot(workout) as Workout,
      exercises: workout.exercises.map((slot) => ({ ...slot, skipped: true })),
    });
  }
  function openPlan() {
    onClose();
    trainingState.selectedWeekId = data.currentWeekId;
    trainingState.navigate('plan');
  }
</script>

<Sheet title="This week" subtitle={trainingState.weekLabel(data.currentWeekId)} {onClose}>
  {#if mixTotal > 0}
    <div class="space-y-1.5">
      <p class="text-caption text-content-subtle flex items-center gap-1">Training mix <InfoButton term="mix" /></p>
      <div class="flex h-2.5 rounded-full overflow-hidden gap-[2px]" aria-hidden="true">
        {#each recap.mix as m}
          <div class={categoryColor(m.name)} style="width: {(m.minutes / mixTotal) * 100}%"></div>
        {/each}
      </div>
      <ul class="space-y-1 pt-1">
        {#each recap.mix as m}
          <li class="flex items-center gap-2 text-body"><span class="w-2 h-2 rounded-full shrink-0 {categoryColor(m.name)}" aria-hidden="true"></span><span class="flex-1 min-w-0 truncate text-content">{m.name}</span><span class="text-content-subtle tabular-nums">{formatMinutes(m.minutes)}</span></li>
        {/each}
      </ul>
    </div>
  {:else}
    <p class="text-caption text-content-subtle">No training logged yet this week.</p>
  {/if}
  {#if targetProgress && weekProgressText(targetProgress)}
    <div class="space-y-1 pt-3 border-t border-border/60">
      <p class="text-caption text-content-subtle">Weekly targets</p>
      <p class="text-body tabular-nums {targetProgress.load?.state === 'above' ? 'text-status-caution' : 'text-content'}">{targetProgress.load?.state === 'above' ? 'Over target · ' : ''}{weekProgressText(targetProgress)}</p>
    </div>
  {/if}
  {#if missed.length > 0}
    <div class="pt-3 border-t border-border/60">
      <p class="text-caption text-content-subtle">Missed this week</p>
      <div class="divide-y divide-border">
        {#each missed as workout (workout.id)}
        <div class="flex items-center gap-2 py-1.5">
          <div class="min-w-0 flex-1">
            <p class="text-label text-content truncate">{workout.notes || 'Session'}</p>
            <p class="text-caption text-content-subtle">{workout.dayOfWeek}</p>
          </div>
          <button onclick={() => openWorkout(workout)} class="btn text-primary bg-primary/10 hover:bg-primary/20 shrink-0">Open</button>
          <button onclick={() => skipWorkout(workout)} class="btn btn-secondary shrink-0">Skip</button>
        </div>
        {/each}
      </div>
    </div>
  {/if}
  {#snippet footer()}
    <button onclick={openPlan} class="btn btn-secondary flex-1"><Icon icon="ic:baseline-calendar-month" class="text-base" />Open the week in Plan</button>
  {/snippet}
</Sheet>
