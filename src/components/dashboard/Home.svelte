<script lang="ts">
  import AppBar from '../nav/AppBar.svelte';
  import UpdateCard from '../update/UpdateCard.svelte';
  import AndroidAppCard from './AndroidAppCard.svelte';
  import CheckInStrip from './home/CheckInStrip.svelte';
  import { updater } from '../../lib/update/updater.svelte';
  /**
   * Home as a Today hub: a header (date, phase and phase week, Log…), four cards - Today with the readiness line, Check
   * in, This week, Needs a look - and one line each for the rest (SummaryRows), which opens in a sheet. Each part is its
   * own component under `home/`; the values more than one of them reads live in `HomeData`, computed once here.
   */
  import { onMount } from 'svelte';
  import { trainingState } from '../../lib/state.svelte';
  import type { HomeCardId } from '../../lib/preferences/migrate';
  import { HomeData } from './home/homeData.svelte';
  import QuickLogSheet from './QuickLogSheet.svelte';
  import ChecklistCard from './home/ChecklistCard.svelte';
  import ReadinessSheet from './home/ReadinessSheet.svelte';
  import { hasAnyData } from '../../lib/home/newUser';
  import NeedsALookCard from './home/NeedsALookCard.svelte';
  import TodayCard from './home/TodayCard.svelte';
  import SummaryRows from './home/SummaryRows.svelte';
  import ThisWeekCard from './home/ThisWeekCard.svelte';
  import Icon from "@iconify/svelte";
  import PullToRefresh from '../common/PullToRefresh.svelte';
  import { driveSync } from '../../lib/sync/driveSync.svelte';
  import { healthConnect } from '../../lib/health/healthConnect.svelte';
  import { stravaSync } from '../../lib/strava/stravaSync.svelte';
  import { toast } from '../../lib/toast.svelte';

  const data = new HomeData();
  const hasData = $derived(
    hasAnyData({
      workouts: trainingState.workouts,
      dailyMetrics: trainingState.dailyMetrics,
      benchmarks: trainingState.benchmarks,
      painLogs: trainingState.painLogs,
      outdoorAscents: trainingState.outdoorAscents,
    }),
  );

  const shows = (id: HomeCardId) => trainingState.homeSections.some((s) => s.id === id && s.visible);

  // Weather is fetched once per mount, not on every `refresh()` (a network
  // call on every save would be excessive for conditions that change over
  // hours). No-ops per location if it isn't set.
  onMount(() => {
    trainingState.refreshWeather();
  });

  /**
   * Pull down on Home: everything that comes from outside the app, at once -
   * Drive sync, Health Connect, weather, app updates. Each reports its own
   * errors; this says what ran.
   */
  async function pullRefresh() {
    const ran: string[] = [];
    const tasks: Promise<unknown>[] = [trainingState.refreshWeather()];
    if (driveSync.connected) {
      ran.push('synced');
      tasks.push(driveSync.syncNow());
    }
    if (healthConnect.supported && healthConnect.enabled) {
      ran.push('Health Connect imported');
      tasks.push(healthConnect.importNow({ quiet: true }));
    }
    if (stravaSync.connected) {
      ran.push('Strava synced');
      tasks.push(stravaSync.syncNow({ quiet: true }));
    }
    if (updater.supported && updater.auto) tasks.push(updater.check());
    await Promise.allSettled(tasks);
    const failed = driveSync.connected && driveSync.status === 'error';
    toast.show(failed ? `Sync failed${driveSync.error ? `: ${driveSync.error}` : ''}` : ran.length ? `Up to date - ${ran.join(', ')}` : 'Up to date');
  }

  let refreshing = $state(false);
  async function refreshNow() {
    refreshing = true;
    try {
      await pullRefresh();
    } finally {
      refreshing = false;
    }
  }

  let readinessOpen = $state(false);
  let showQuickLog = $state(false);
  let quickLogStart = $state<'pain' | 'bodyweight' | 'send' | 'benchmark' | null>(null);

  function logBodyweight() {
    quickLogStart = 'bodyweight';
    showQuickLog = true;
  }

  // A launcher shortcut / the widget asked for the quick log (see lib/navigation/deepLink).
  // "metrics" opens the readiness sheet; its metrics section takes the request from there (and clears it).
  $effect(() => {
    const request = trainingState.uiStore.homeRequest;
    if (request === 'quickLog') {
      quickLogStart = trainingState.uiStore.quickLogAction;
      trainingState.uiStore.quickLogAction = null;
      showQuickLog = true;
      trainingState.uiStore.homeRequest = null;
    } else if (request === 'metrics') {
      readinessOpen = true;
    }
  });
</script>

<div class="page-col space-y-4 animate-in fade-in duration-200 pb-24">
  <AppBar title={data.currentPhaseName ?? 'Home'} subtitle={`${data.todayLabel}${data.blockWeekPosition ? ` · Week ${data.blockWeekPosition.week} of ${data.blockWeekPosition.of}` : ''}`}>
    {#snippet actions()}
      <!-- Pulling down needs a finger: with a mouse (or a screen reader) this is the way to sync and refresh. -->
      <button onclick={refreshNow} disabled={refreshing} class="btn-icon hidden pointer-fine:inline-grid" aria-label="Refresh: sync, weather and updates" title="Refresh">
        <Icon icon="ic:baseline-refresh" class="text-xl {refreshing ? 'animate-spin' : ''}" />
      </button>
      {#if trainingState.quickLogActions.some((a) => a.visible)}
        <button
          onclick={() => showQuickLog = true}
          class="btn-icon text-primary"
          aria-label="Log…: pain, bodyweight, a send or a test result"
          data-tour="home-quicklog"
          title="Log…"
        >
          <Icon icon="ic:baseline-edit" class="text-xl" />
        </button>
      {/if}
    {/snippet}
  </AppBar>
  <PullToRefresh onRefresh={pullRefresh} label={driveSync.connected ? 'Pull to sync' : 'Pull to refresh'} />

  <!-- The four cards keep their places (Check in and This week can be switched off in Settings → Home); everything else
       is a summary row, ordered and switched on or off there. -->
  {#if updater.showBanner}<UpdateCard compact />{/if}
  <AndroidAppCard />
  <ChecklistCard onBodyweight={logBodyweight} />

  <div data-tour="home-today"><TodayCard {data} showReadiness={hasData} onReadiness={() => (readinessOpen = true)} /></div>
  {#if shows('checkIn')}<div data-tour="home-checkIn" class="empty:hidden"><CheckInStrip {data} {hasData} onBodyweight={logBodyweight} /></div>{/if}
  {#if shows('thisWeek')}<div data-tour="home-thisWeek"><ThisWeekCard {data} /></div>{/if}
  {#if hasData}<div data-tour="home-alerts" class="empty:hidden"><NeedsALookCard {data} /></div>{/if}

  <SummaryRows {data} {hasData} />
</div>

{#if readinessOpen}<ReadinessSheet {data} onClose={() => (readinessOpen = false)} />{/if}
{#if showQuickLog}
  <QuickLogSheet initialKind={quickLogStart} onClose={() => { showQuickLog = false; quickLogStart = null; }} />
{/if}
