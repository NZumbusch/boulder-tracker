<script lang="ts">
  /**
   * The rest of Home as one list: a line each with its key number (lib/home/summaryRows), in the order and with the rows
   * chosen in Settings → Home. A tap opens the whole of it in a sheet (`details/`).
   */
  import Icon from '@iconify/svelte';
  import { trainingState } from '../../../lib/state.svelte';
  import type { HomeData } from './homeData.svelte';
  import type { HomeSectionId } from '../../../lib/preferences/migrate';
  import { recapLine, phaseLine, goalLine, progressLine, recentLine, weatherLine, type PlaceWeather } from '../../../lib/home/summaryRows';
  import { recapWeekId } from '../../../lib/planning/weekRecap';
  import { nextBlock, daysUntilDate } from '../../../lib/planning/blockOutlook';
  import { sessionDay } from '../../../lib/planning/sessionDay';
  import { isoOfDay } from '../../../lib/planning/planB';
  import { ADHERENCE_WEEKS, recentAdherence } from '../../../lib/metrics';
  import { sendsSummary, weekStreak } from '../../../lib/analytics/progress';
  import { recentActivity } from '../../../lib/activity/recentActivity';
  import { isOffline } from '../../../lib/weather/offline';
  import { weekIdOfIso } from '../../../lib/dateUtils';
  import { currentFriction, G, T } from './format';
  import Sheet from '../../ui/Sheet.svelte';
  import WeekRecap from './details/WeekRecap.svelte';
  import Phase from './details/Phase.svelte';
  import NextGoal from './details/NextGoal.svelte';
  import Progress from './details/Progress.svelte';
  import RecentActivity from './details/RecentActivity.svelte';
  import Weather from './details/Weather.svelte';
  import Crags from './details/Crags.svelte';
  import Timers from './details/Timers.svelte';

  let { data, hasData }: { data: HomeData; /** Nothing logged yet: rows that could only say so stay away. */ hasData: boolean } = $props();

  type RowId = 'weekRecap' | 'trainingBlock' | 'competition' | 'progress' | 'recentActivity' | 'weather' | 'timer';
  interface Row { label: string; line: () => string; show?: () => boolean; subtitle?: () => string | undefined }

  const recapWeek = $derived(recapWeekId(data.asOf));
  const upcoming = $derived(nextBlock(trainingState.trainingBlocks, data.todayIso));
  const place = (name: string, w: typeof trainingState.homeWeather | undefined): PlaceWeather => ({
    name,
    offline: isOffline(w),
    ...(w?.snapshot ? { temp: T(w.snapshot.currentTempC), friction: currentFriction(w.snapshot).label } : {}),
  });

  const ROWS: Record<RowId, Row> = {
    weekRecap: {
      label: 'Week recap',
      show: () => hasData,
      subtitle: () => `Last week · ${trainingState.weekLabel(recapWeek)}`,
      line: () => {
        const f = trainingState.weekFacts(recapWeek);
        return recapLine({ done: f.counts.done, total: f.counts.total, load: f.load.done, sends: trainingState.outdoorAscents.filter((a) => weekIdOfIso(a.date.slice(0, 10)) === recapWeek).length });
      },
    },
    trainingBlock: {
      label: 'Phase',
      line: () => phaseLine(data.dominantBlock && { name: data.dominantBlock.name, week: data.blockWeekPosition }, upcoming && { name: upcoming.name, days: daysUntilDate(upcoming.startDate, data.todayIso) }),
    },
    competition: { label: 'Next goal', line: () => goalLine(data.nextGoal, data.todayIso) },
    progress: {
      label: 'Progress',
      show: () => hasData,
      line: () => {
        const r = recentAdherence((id) => trainingState.getWorkoutsForWeek(id), data.currentWeekId, trainingState.metricsContext);
        const last = sendsSummary(trainingState.outdoorAscents, data.asOf).last;
        return progressLine({ done: r.done, due: r.due, weeks: ADHERENCE_WEEKS, streak: weekStreak(trainingState.workouts, data.asOf), ...(last ? { lastSend: G(last.grade) } : {}) });
      },
    },
    recentActivity: {
      label: 'Recent activity',
      show: () => hasData,
      line: () => {
        const [item] = recentActivity(trainingState.completedWorkouts, trainingState.outdoorAscents, 1, true);
        if (!item) return recentLine(undefined);
        if (item.kind === 'ascent') return recentLine({ name: [item.ascent.name || 'Outdoor send', G(item.ascent.grade)].filter(Boolean).join(' '), dayIso: item.ascent.date.slice(0, 10) });
        const day = sessionDay(item.workout);
        return recentLine({ name: item.workout.notes || 'Session', ...(day !== null ? { dayIso: isoOfDay(day) } : {}) });
      },
    },
    weather: {
      label: 'Weather & crags',
      line: () => weatherLine(trainingState.homeLocation ? place(trainingState.homeLocation.name, trainingState.homeWeather) : undefined, trainingState.crags.map((c, i) => place(c.name, trainingState.cragWeather[i]))),
    },
    timer: { label: 'Timers', show: () => trainingState.timerPresets.length > 0, line: () => `${trainingState.timerPresets.length} saved` },
  };
  const isRow = (id: HomeSectionId): id is RowId => id in ROWS;
  const shown = $derived(trainingState.homeSections.filter((s) => s.visible).map((s) => s.id).filter(isRow).filter((id) => ROWS[id].show?.() ?? true));

  let open = $state<RowId | null>(null);
  const close = () => (open = null);
</script>

{#if shown.length > 0}
  <div class="card !py-1.5" data-testid="summary-rows" data-tour="home-rows">
    <div class="divide-y divide-border/60">
      {#each shown as id (id)}
        <button type="button" onclick={() => (open = id)} class="w-full min-h-12 flex items-center gap-3 text-left group" data-row={id}>
          <span class="shrink-0 text-body text-content group-hover:text-primary transition-colors">{ROWS[id].label}</span>
          <span class="flex-1 min-w-0 truncate text-right text-label font-normal text-content-muted tabular-nums">{ROWS[id].line()}</span>
          <Icon icon="ic:baseline-chevron-right" class="text-lg text-content-subtle shrink-0 -ml-1.5" />
        </button>
      {/each}
    </div>
  </div>
{/if}

{#if open}
  <Sheet title={ROWS[open].label} subtitle={ROWS[open].subtitle?.()} onClose={close}>
    {#if open === 'weekRecap'}<WeekRecap {data} />
    {:else if open === 'trainingBlock'}<Phase {data} onLeave={close} />
    {:else if open === 'competition'}<NextGoal {data} onLeave={close} />
    {:else if open === 'progress'}<Progress {data} onLeave={close} />
    {:else if open === 'recentActivity'}<RecentActivity onLeave={close} />
    {:else if open === 'weather'}<Weather onLeave={close} /><Crags {data} />
    {:else if open === 'timer'}<Timers onLeave={close} />
    {/if}
  </Sheet>
{/if}
