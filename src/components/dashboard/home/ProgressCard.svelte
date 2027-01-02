<script lang="ts">
  /** Progress: consistency, latest benchmarks and retests, sends, and the last trip. */
  import { trainingState } from '../../../lib/state.svelte';
  import type { HomeData } from './homeData.svelte';
  import { getWeekDates, toUtcDayIndex } from '../../../lib/dateUtils';
  import { sessionOutcome } from '../../../lib/analytics/adherence';
  import { WEEK_DAYS } from '../../../lib/constants';
  import { latestBenchmarks, sendsSummary, weekStreak } from '../../../lib/analytics/progress';
  import { ADHERENCE_WEEKS, recentAdherence } from '../../../lib/metrics';
  import { plannedTestsByType, testStatuses } from '../../../lib/benchmarks/testSlot';
  import InfoButton from '../../common/InfoButton.svelte';
  import { pastGoals, daysUntilGoal } from '../../../lib/goals/goals';
  import { tripSummary } from '../../../lib/goals/projects';
  import { G } from './format';
  import SectionHeader from './SectionHeader.svelte';
  import Icon from '@iconify/svelte';
  import { formatDay, formatWeekRange } from '../../../lib/format';

  let { data }: { data: HomeData } = $props();

  const benchmarkProgress = $derived(latestBenchmarks(trainingState.benchmarks, trainingState.benchmarkTypes, trainingState.valueDefs, trainingState.units.weight));
  // Tests worth a look: overdue for a retest, or already planned into a session.
  // A test in a session whose day is over (missed) isn't planned any more.
  const planned = $derived(plannedTestsByType(trainingState.workouts, trainingState.benchmarks, (w) => sessionOutcome(w, { today: toUtcDayIndex(trainingState.todayIso), doneByImport: trainingState.doneByImportIds }) === 'missed'));
  const statuses = $derived(testStatuses(trainingState.benchmarkTypes, trainingState.benchmarks, data.asOf, new Set(planned.keys()), trainingState.retestWeeks));
  const watch = $derived(statuses.filter((s) => s.due || s.scheduled).sort((a, b) => Number(b.due) - Number(a.due) || (b.weeksSince ?? 0) - (a.weeksSince ?? 0)).slice(0, 3));
  let scheduling = $state(false);
  /** The day a test is planned for, written as a date ("Mon, Oct 19"), not as a week id. */
  function plannedWhen(where: { day?: string; week: string } | undefined): string {
    if (!where) return '';
    const start = getWeekDates(where.week)?.start;
    const i = where.day ? (WEEK_DAYS as readonly string[]).indexOf(where.day) : -1;
    if (!start || i < 0) return formatWeekRange(where.week);
    return formatDay(new Date(start.getTime() + i * 86400000).toISOString().slice(0, 10), { weekday: 'short' });
  }
  const sends = $derived(sendsSummary(trainingState.outdoorAscents, data.asOf));
  // The one recent adherence figure (lib/metrics, D4): the last four full weeks, skipped counted as not done - the
  // same number as the Analytics finding. The streak is a different question, so it sits on its own line.
  const recent = $derived(recentAdherence((id) => trainingState.getWorkoutsForWeek(id), data.currentWeekId, trainingState.metricsContext));
  const streak = $derived(weekStreak(trainingState.workouts, data.asOf));
  const lastTrip = $derived.by(() => {
    const trip = pastGoals(trainingState.goals, data.todayIso).find((g) => g.kind === 'trip');
    if (!trip || -daysUntilGoal({ ...trip, date: trip.endDate ?? trip.date }, data.todayIso) > trainingState.tunable('trips.lastTripDays')) return undefined;
    return { trip, summary: tripSummary(trip, trainingState.outdoorAscents) };
  });
  const showBench = $derived(trainingState.homeDetails['progress.benchmarks'] && benchmarkProgress.length > 0);
  const showRetest = $derived(trainingState.homeDetails['progress.retest'] && watch.length > 0);
  const nothingPlanned = $derived(watch.some((w) => w.due) && !watch.some((w) => w.scheduled));
  const showSends = $derived(trainingState.homeDetails['progress.sends'] && sends.last);
  const showConsistency = $derived(trainingState.homeDetails['progress.consistency'] && (recent.due > 0 || streak > 1));
</script>

<div class="card space-y-3">
  <SectionHeader label="Progress" subtitle="Consistency, tests and sends" />
  {#if showConsistency}
    <div class="space-y-0.5">
      {#if recent.due > 0}
        <p class="text-body text-content"><span class="text-content-subtle">Last {ADHERENCE_WEEKS} weeks:</span>{' '}<span class="text-metric tabular-nums">{recent.done}</span>{' '}<span class="text-content-subtle">of {recent.due} planned sessions done{recent.skipped > 0 ? ` (${recent.skipped} skipped)` : ''}</span></p>
      {/if}
      {#if streak > 1}
        <p class="text-caption text-content-subtle tabular-nums">{streak} weeks in a row with a session</p>
      {/if}
    </div>
  {/if}
  {#if showBench}
    <div class="space-y-1.5">
      {#each benchmarkProgress.slice(0, trainingState.tunable('home.progressBenchmarks')) as b (b.typeKey)}
        <div class="flex items-baseline justify-between gap-3">
          <span class="text-label text-content-muted truncate">{b.name}</span>
          <!-- Parts laid out with a flex gap, not markup spaces - spaces at
               an {#if} edge are dropped (see joinParts). -->
          <span class="text-label text-content tabular-nums shrink-0 flex items-baseline gap-1.5">
            <span>{b.latestText}</span>
            {#if b.changeText && b.change !== 0}
              <span class="inline-flex items-center {b.improved ? 'text-status-good' : 'text-status-caution'}"><Icon icon={b.improved ? 'ic:baseline-arrow-upward' : 'ic:baseline-arrow-downward'} class="text-xs" aria-hidden="true" /><span class="sr-only">{b.improved ? 'Improved' : 'Down'} </span>{b.changeText}</span>
            {/if}
            <span class="text-content-subtle">· {formatDay(b.latestDate)}</span>
          </span>
        </div>
      {/each}
    </div>
  {/if}
  {#if showRetest}
    <div class="space-y-1.5 pt-2 border-t border-border/60">
      <p class="text-label text-content-muted flex items-center gap-1.5">Tests <InfoButton term="tests" /></p>
      {#each watch as t (t.type.id)}
        {@const where = planned.get(t.type.id)?.[0]}
        <div class="flex items-baseline justify-between gap-3">
          <span class="text-label text-content truncate">{t.type.name}</span>
          <span class="text-caption shrink-0 flex items-baseline gap-1.5 tabular-nums">
            {#if t.weeksSince !== undefined}<span class="text-content-subtle">{t.weeksSince} wk ago</span>{/if}
            {#if t.scheduled}
              <span class="px-1.5 py-px rounded-full bg-primary/10 text-primary">Planned {plannedWhen(where)}</span>
            {:else}
              <span class="px-1.5 py-px rounded-full bg-status-caution/15 text-status-caution">Due</span>
            {/if}
          </span>
        </div>
      {/each}
      {#if nothingPlanned}
        <button onclick={() => (scheduling = true)} class="btn btn-secondary self-start"><Icon icon="ic:baseline-auto-awesome" class="text-base" />Have the AI schedule them</button>
      {/if}
    </div>
  {/if}
  {#if showSends && sends.last}
    <div class="pt-2 border-t border-border/60 space-y-1">
      <p class="text-label text-content-muted flex items-center gap-1.5">
        <Icon icon="ic:baseline-terrain" class="text-sm text-primary shrink-0" />
        <span class="truncate">Last send: <span class="text-content">{sends.last.name || 'Outdoor send'} {G(sends.last.grade)}</span> · {formatDay(sends.last.date)}</span>
      </p>
      {#if sends.hardest}
        <p class="text-caption text-content-subtle break-words">Hardest this season: <span class="text-content">{G(sends.hardest.grade)}</span>{sends.hardest.name ? ` (${sends.hardest.name})` : ''} · {sends.countThisSeason} send{sends.countThisSeason === 1 ? '' : 's'}</p>
      {/if}
    </div>
  {/if}
  {#if lastTrip && trainingState.homeDetails['progress.lastTrip']}
    {@const s = lastTrip.summary}
    <button onclick={() => trainingState.openSends()} class="w-full pt-2 border-t border-border/60 flex items-center gap-1.5 text-left">
      <Icon icon="ic:baseline-terrain" class="text-sm text-primary shrink-0" />
      <span class="text-caption text-content-subtle truncate flex-1">
        Last trip: <span class="text-content">{lastTrip.trip.name}</span> · {s.sends.length} send{s.sends.length === 1 ? '' : 's'}{s.hardest ? ` · hardest ${G(s.hardest.grade)}` : ''}{s.projects.length ? ` · projects ${s.projectsDone}/${s.projects.length}` : ''}
      </span>
      <Icon icon="ic:baseline-chevron-right" class="text-content-subtle shrink-0" />
    </button>
  {/if}
  {#if !showBench && !showRetest && !showSends && !showConsistency && !(lastTrip && trainingState.homeDetails['progress.lastTrip'])}
    <p class="text-caption text-content-subtle italic">Log sessions, tests or sends to see progress here.</p>
  {/if}
</div>

{#if scheduling}
  {#await import('../../plan/AICoachModal.svelte') then { default: AICoachModal }}
    <AICoachModal preset="tests" onClose={() => (scheduling = false)} />
  {/await}
{/if}
