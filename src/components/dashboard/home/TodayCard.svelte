<script lang="ts">
  import { startKind } from '../../../lib/planning/startable';
  import { formatClockText } from '../../../lib/timeFormat';
  import PainHeadsUp from '../../health/PainHeadsUp.svelte';
  import { openSessionActions } from '../../../lib/sessionActions.svelte';
  /**
   * Today: the planned sessions (tap to open, Start to go live) and, as the card's last line, how ready you are - one
   * line (lib/home/readinessLine) that opens the whole breakdown.
   */
  import { trainingState } from '../../../lib/state.svelte';
  import type { HomeData } from './homeData.svelte';
  import type { Workout } from '../../../lib/types';
  import { openWorkout } from '../../../lib/workoutModal.svelte';
  import { summarizeSession } from '../../../lib/planning/sessionSummary';
  import { missedWorkouts, workoutDay } from '../../../lib/planning/weekStatus';
  import { sortWorkoutsBySchedule } from '../../../lib/planning/sortWorkouts';
  import { joinParts } from './format';
  import { nextPlannedSession } from '../../../lib/home/nextSession';
  import { showUndo } from '../../../lib/toast.svelte';
  import SectionHeader from './SectionHeader.svelte';
  import ListRow from '../../common/ListRow.svelte';
  import Icon from '@iconify/svelte';
  import { formatDay, formatMinutes } from '../../../lib/format';
  import { readinessLine } from '../../../lib/home/readinessLine';
  import type { ReadinessStatus } from '../../../lib/analytics/readiness';

  let { data, showReadiness, onReadiness }: {
    data: HomeData;
    /** Off while nothing is logged at all: a line that only says "no data" helps nobody new. */
    showReadiness: boolean;
    onReadiness: () => void;
  } = $props();

  const ready = $derived(readinessLine(data.readiness, data.todayIso));
  const TONE: Record<ReadinessStatus, { text: string; dot: string }> = {
    good: { text: 'text-status-good', dot: 'bg-status-good' },
    caution: { text: 'text-status-caution', dot: 'bg-status-caution' },
    risk: { text: 'text-status-risk', dot: 'bg-status-risk' },
    neutral: { text: 'text-content-muted', dot: 'bg-status-neutral' },
  };

  // An undecided Plan B offers both plans today - whichever is started or
  // log decides it. A decided one shows only the chosen plan.
  const todaysWorkouts = $derived(
    sortWorkoutsBySchedule(
      trainingState.getWeekPlanView(data.currentWeekId).shown.filter(
        (w) => w.status === 'planned' && w.dayOfWeek === data.todayName && (!w.planB || w.planB.active || !w.planB.decided),
      ),
    ),
  );
  const undecidedToday = $derived(todaysWorkouts.some((w) => w.planB && !w.planB.decided));
  // Earlier sessions this week that were neither logged nor skipped.
  const missed = $derived(missedWorkouts(data.weekWorkouts, data.todayName, trainingState.doneByImportIds));
  let showMissed = $state(false);
  // Nothing left to do today: say whether that is a rest day or a finished one, and what comes next.
  const doneToday = $derived(data.weekWorkouts.some((w) => w.status === 'completed' && workoutDay(w) === data.todayName));
  const next = $derived(nextPlannedSession(data.asOf, (id) => trainingState.getPlannedWorkoutsForWeek(id)));
  const nextWhen = $derived(next ? (next.daysAhead === 1 ? 'Tomorrow' : formatDay(next.date, { weekday: 'short' })) : '');
  /** "Skip": keeps the session in the plan (and its planned load) but marks every slot skipped, so it stops counting as missed. */
  async function skipWorkout(workout: Workout) {
    const before = $state.snapshot(workout) as Workout;
    showUndo(`Skipped "${workout.notes || 'Session'}"`, async () => { await trainingState.saveWorkout(before); });
    await trainingState.saveWorkout({
      ...$state.snapshot(workout) as Workout,
      exercises: workout.exercises.map((slot) => ({ ...slot, skipped: true })),
    });
  }
</script>

<div class="card space-y-1">
  <SectionHeader
    label="Today"
    subtitle={undecidedToday ? 'Plan A or Plan B - start either one' : todaysWorkouts.length > 1 ? `${todaysWorkouts.length} sessions planned` : undefined}
  />
  <div class="divide-y divide-border">
  {#each todaysWorkouts as workout}
    {@const isThisRunning = trainingState.sessionStore.isRunning(workout.id)}
    {@const summary = summarizeSession(workout, trainingState.exerciseTypes, trainingState.learnedDurations)}
    <ListRow
      title={workout.notes || 'Session'}
      meta={joinParts(
        workout.planB && `Plan ${workout.planB.side}`,
        summary.startTime && formatClockText(summary.startTime, trainingState.clock12),
        `${summary.estimated ? '~' : ''}${formatMinutes(summary.minutes)}`,
        workout.location,
      )}
      detail={summary.exerciseNames.length > 0
        ? `${summary.exerciseNames.join(' · ')}${summary.moreExercises > 0 ? ` +${summary.moreExercises} more` : ''}`
        : undefined}
      muted={!!workout.planB && !workout.planB.active}
      onclick={() => openWorkout(workout, 'view', false, todaysWorkouts)}
      onlongpress={() => openSessionActions(workout, todaysWorkouts)}
    >
      {#snippet titleExtra()}<PainHeadsUp {workout} />{/snippet}
      {#snippet trailing()}
        <!-- Start goes live: it begins the session and opens the session
             modal. While a session is running, only that one can be
             resumed from here. -->
        {#if isThisRunning || startKind(workout, trainingState.todayIso, Number(trainingState.tunable('session.catchUpDays')))}
        <button
          onclick={() => trainingState.startSession(workout)}
          disabled={trainingState.isSessionActive && !isThisRunning}
          title={trainingState.isSessionActive && !isThisRunning ? 'Finish or discard the running session first' : undefined}
          class="btn shrink-0 active:scale-95 {isThisRunning ? 'bg-success text-on-primary hover:bg-success-hover' : 'btn-primary'}"
        >
          <Icon icon="ic:baseline-play-arrow" class="text-base" /> {isThisRunning ? 'Resume' : 'Start'}
        </button>
        {/if}
      {/snippet}
    </ListRow>
  {:else}
    <div class="flex items-center justify-between gap-3 py-1">
      <div class="min-w-0">
        <p class="text-body text-content">{doneToday ? 'Done for today' : next ? 'Rest day' : 'Nothing planned for today'}</p>
        {#if next}
          <p class="text-caption text-content-subtle truncate">Next: {nextWhen} · {next.workout.notes || 'Session'}</p>
        {/if}
      </div>
      <button onclick={() => trainingState.navigate('add')} class="btn btn-secondary shrink-0">Log</button>
    </div>
  {/each}
  </div>
  {#if trainingState.homeDetails['today.missed'] && missed.length > 0}
    <div class="pt-1 border-t border-border/60">
      <button onclick={() => showMissed = !showMissed} class="btn-quiet w-full justify-start gap-1 text-label text-content-muted hover:text-content" aria-expanded={showMissed}>
        <Icon icon="ic:baseline-chevron-right" class="text-base transition-transform {showMissed ? 'rotate-90' : ''}" />
        Missed this week <span class="px-1.5 rounded-full bg-status-caution/15 text-status-caution text-caption tabular-nums">{missed.length}</span>
      </button>
      {#if showMissed}
        <div class="divide-y divide-border mt-1">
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
      {/if}
    </div>
  {/if}
  {#if showReadiness}
    <button onclick={onReadiness} class="tap w-full min-h-11 flex items-start gap-2 pt-2.5 pb-1 text-left border-t border-border/60" aria-label="Readiness: {ready.lead}{ready.rest ? `, ${ready.rest}` : ''}. Why this score" data-tour="home-readiness">
      <span class="text-body h-[1lh] shrink-0 flex items-center" aria-hidden="true"><span class="w-2 h-2 rounded-full {TONE[data.readiness.status].dot}"></span></span>
      <span class="min-w-0 flex-1 text-body text-content-muted"><span class="font-semibold tabular-nums {TONE[data.readiness.status].text}">{ready.lead}</span>{ready.rest ? ` · ${ready.rest}` : ''}</span>
      <span class="text-body h-[1lh] shrink-0 flex items-center"><Icon icon="ic:baseline-chevron-right" class="text-content-subtle text-lg" /></span>
    </button>
  {/if}
</div>
