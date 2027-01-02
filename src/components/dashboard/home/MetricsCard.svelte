<script lang="ts">
  /** Daily metrics quick-entry (well-known ids only): today's value, a 7-day sparkline, HRV vs baseline and the bodyweight trend. */
  import { trainingState } from '../../../lib/state.svelte';
  import type { HomeData } from './homeData.svelte';
  import type { DailyMetricEntry } from '../../../lib/types';
  import { DEFAULT_METRIC_DEFS, BODYWEIGHT_METRIC_ID } from '../../../lib/constants';
  import { generateId } from '../../../lib/utils';
  import { isLoggedMetricValue, loggedMetrics, averageReading } from '../../../lib/analytics/metricValues';
  import { displayWeight, toKg } from '../../../lib/units';
  import { metricSourceOf, SOURCE_NAME, type MetricSource } from '../../../lib/health/metricSource';
  import { healthConnect } from '../../../lib/health/healthConnect.svelte';
  import { formatDay } from '../../../lib/format';
  import SectionHeader from './SectionHeader.svelte';
  import { tick } from 'svelte';
  import Icon from '@iconify/svelte';

  let { data }: { data: HomeData } = $props();

  const hrvBaseline = $derived(data.hrvBaseline);
  const todaysMetric = (metricId: string) => data.todaysMetric(metricId);
  const QUICK_METRICS = $derived(
    DEFAULT_METRIC_DEFS.filter((d) =>
      ['sleep-score', 'hrv', 'rhr'].includes(d.id) || (d.id === BODYWEIGHT_METRIC_ID && trainingState.homeDetails['metrics.bodyweight']),
    ),
  );
  /** Today's HRV against its 14-day baseline, as a signed fraction (−0.1 = 10% below). */
  const hrvDelta = $derived.by(() => {
    const today = todaysMetric('hrv')?.value;
    if (today === undefined || hrvBaseline === undefined || hrvBaseline <= 0) return undefined;
    return (today - hrvBaseline) / hrvBaseline;
  });
  const bodyweightAvg = $derived(averageReading(trainingState.dailyMetrics, BODYWEIGHT_METRIC_ID, data.asOf));
  const bodyweightPrevAvg = $derived(averageReading(trainingState.dailyMetrics, BODYWEIGHT_METRIC_ID, data.asOf, 7, 7));
  /** The 7-day average of a metric the card has no other comparison for (sleep score, resting heart rate). */
  const weekAvg = (metricId: string) => averageReading(trainingState.dailyMetrics, metricId, data.asOf);
  /** A sparkline in words, for screen readers: the span and which way it went. */
  function sparkSummary(name: string, values: number[]): string {
    const first = values[0];
    const last = values[values.length - 1];
    const dir = last > first ? 'trending up' : last < first ? 'trending down' : 'steady';
    return `${name}, last ${values.length} readings, ${dir}`;
  }
  /** The latest Body Battery, stress and steps within the last few days (a Garmin import), read-only. */
  const WATCH_ROWS = [
    { id: 'body-battery-high', label: 'Body Battery', also: 'body-battery-low', unit: '' },
    { id: 'stress', label: 'Stress', unit: '' },
    { id: 'steps', label: 'Steps', unit: '' },
  ];
  const watchLine = $derived.by(() => {
    if (!trainingState.homeDetails['metrics.watch']) return null;
    const all = loggedMetrics(trainingState.dailyMetrics);
    const parts: string[] = [];
    let latestDate = '';
    for (const row of WATCH_ROWS) {
      const e = all.filter((m) => m.metricId === row.id && m.date <= data.todayIso).sort((a, b) => b.date.localeCompare(a.date))[0];
      if (!e || (new Date(data.todayIso).getTime() - new Date(e.date).getTime()) / 86_400_000 > 3) continue;
      const low = row.also ? all.find((m) => m.metricId === row.also && m.date === e.date)?.value : undefined;
      parts.push(`${row.label} ${Math.round(e.value).toLocaleString()}${low !== undefined ? `/${Math.round(low)}` : ''}`);
      if (e.date > latestDate) latestDate = e.date;
    }
    return parts.length ? { text: parts.join(' · '), date: latestDate } : null;
  });
  /** The import that brings a metric: Health Connect runs where it is on, otherwise its page (a Garmin export is a file to pick). */
  function runImport(source: MetricSource) {
    if (source === 'health-connect' && healthConnect.supported && healthConnect.enabled) void healthConnect.importNow();
    else trainingState.uiStore.openSettingsPage(source === 'garmin' ? 'activityImport' : 'healthConnect');
  }
  let editingMetricId = $state<string | null>(null);
  let draftValue = $state('');

  function entriesFor(metricId: string): DailyMetricEntry[] {
    return loggedMetrics(trainingState.dailyMetrics).filter((m) => m.metricId === metricId).slice().sort((a, b) => a.date.localeCompare(b.date));
  }
  /** Each metric in its Analytics Recovery-chart colour, so HRV is blue everywhere. */
  const METRIC_COLOR: Record<string, string> = {
    hrv: 'var(--color-primary)',
    'sleep-score': 'var(--color-tertiary)',
    rhr: 'var(--color-warning)',
  };
  /** A line-and-dots sparkline in a 0-100 box, min/max scaled. */
  function sparkPath(values: number[]): { line: string; dots: string } {
    const min = Math.min(...values);
    const range = Math.max(Math.max(...values) - min, 0.0001);
    const pts = values.map((v, i) => `${(i / Math.max(values.length - 1, 1)) * 100},${90 - ((v - min) / range) * 80}`);
    return { line: `M ${pts.join(' L ')}`, dots: pts.map((p) => `M ${p} h 0`).join(' ') };
  }
  // Bodyweight is stored in kg and shown/typed in the chosen weight unit.
  const isWeight = (metricId: string) => metricId === BODYWEIGHT_METRIC_ID;
  const W = (kg: number) => Math.round(displayWeight(kg, trainingState.units.weight) * 10) / 10;
  function metricText(metricId: string, value: number, unit: string): string {
    return isWeight(metricId) ? `${W(value)} ${trainingState.units.weight}` : `${value} ${unit}`;
  }
  function startEdit(metricId: string) {
    editingMetricId = metricId;
    const current = todaysMetric(metricId)?.value;
    draftValue = current === undefined ? '' : String(isWeight(metricId) ? W(current) : current);
  }
  // The "Morning metrics" shortcut: straight into today's first missing reading, keyboard up.
  let cardEl = $state<HTMLElement | null>(null);
  $effect(() => {
    if (trainingState.uiStore.homeRequest !== 'metrics') return;
    trainingState.uiStore.homeRequest = null;
    const target = QUICK_METRICS.find((d) => !todaysMetric(d.id)) ?? QUICK_METRICS[0];
    if (!target) return;
    startEdit(target.id);
    void tick().then(() => {
      cardEl?.scrollIntoView({ block: 'center' });
      cardEl?.querySelector('input')?.focus();
    });
  });

  async function saveMetric(metricId: string) {
    const typed = parseFloat(draftValue);
    if (Number.isNaN(typed)) return;
    const value = isWeight(metricId) && typed > 0 ? Math.round(toKg(typed, trainingState.units.weight) * 100) / 100 : typed;
    const existing = data.todaysEntry(metricId);
    // 0 (or less) means "I have no reading today" - it clears the day rather
    // than storing a value every baseline and chart would have to skip.
    if (!isLoggedMetricValue(value)) {
      if (existing) await trainingState.deleteDailyMetric(existing.id);
      editingMetricId = null;
      return;
    }
    const def = DEFAULT_METRIC_DEFS.find((d) => d.id === metricId)!;
    await trainingState.saveDailyMetric({ id: existing?.id ?? generateId(), metricId, date: data.todayIso, value }, def);
    editingMetricId = null;
  }
</script>

<div class="card space-y-1" bind:this={cardEl}>
  <SectionHeader label="Metrics" subtitle="Log how you slept and recovered" />
  <div class="divide-y divide-border">
  {#each QUICK_METRICS as def}
    {@const entry = todaysMetric(def.id)}
    {@const from = metricSourceOf(trainingState.dailyMetrics, def.id, data.todayIso)}
    {@const own = entriesFor(def.id).slice(-7)}
    <!-- The Sleep row falls back to hours asleep (Health Connect) for its sparkline when no scores are logged. -->
    {@const spark = def.id === 'sleep-score' && own.length < 2 ? entriesFor('sleep-duration').slice(-7) : own}
    <div class="flex items-center justify-between gap-3 py-2.5 min-h-[4.75rem]">
      <div class="min-w-0">
        <p class="text-caption text-content-muted">{def.name}</p>
        {#if editingMetricId === def.id}
          <form onsubmit={(e) => { e.preventDefault(); saveMetric(def.id); }} class="flex items-center gap-1.5 mt-1">
            <input type="number" inputmode="decimal" step="0.1" bind:value={draftValue} aria-label="{def.name}, today" class="field !w-24" />
            <span class="text-caption text-content-subtle">{isWeight(def.id) ? trainingState.units.weight : def.unit}</span>
            <button type="submit" class="btn-icon bg-primary hover:bg-primary-hover text-on-primary hover:text-on-primary" aria-label="Save"><Icon icon="ic:baseline-check" class="text-base" /></button>
            <button type="button" onclick={() => editingMetricId = null} class="btn-icon" aria-label="Cancel"><Icon icon="ic:baseline-close" class="text-base" /></button>
          </form>
        {:else if !entry && from}
          <!-- Brought by an import: where it comes from and when it was last read, and the import rather than typing (2.13). -->
          <span class="flex items-center gap-1">
            <button onclick={() => runImport(from.source)} class="btn-quiet -ml-1 px-1 text-label text-primary hover:text-primary-hover">Import</button>
            <button onclick={() => startEdit(def.id)} class="btn-icon w-8 h-8 min-h-8 text-content-subtle" aria-label="Type {def.name} for today" title="Type it instead"><Icon icon="ic:baseline-edit" class="text-sm" /></button>
          </span>
        {:else}
          <button onclick={() => startEdit(def.id)} class="btn-quiet gap-1.5 -ml-1 px-1 tabular-nums transition-colors {entry ? 'text-body font-semibold text-content hover:text-primary' : 'text-label text-primary hover:text-primary-hover'}" aria-label={entry ? `Edit ${def.name}: ${metricText(def.id, entry.value, def.unit)}` : `Log ${def.name} for today`}>
            {entry ? metricText(def.id, entry.value, def.unit) : '+ Log today'}
            {#if entry}<Icon icon="ic:baseline-edit" class="text-sm text-content-subtle" aria-hidden="true" />{/if}
          </button>
        {/if}
        {#if !entry && from && editingMetricId !== def.id}
          <p class="text-caption text-content-subtle tabular-nums">from {SOURCE_NAME[from.source]} · last {formatDay(from.last, { weekday: 'short' })}</p>
        {:else if def.id === 'hrv' && hrvDelta !== undefined && hrvBaseline !== undefined && trainingState.homeDetails['metrics.hrvBaseline']}
          <p class="text-caption tabular-nums {hrvDelta < -trainingState.readinessConfig.hrvDip ? 'text-status-caution' : 'text-content-subtle'}">
            {hrvDelta >= 0 ? '+' : '−'}{Math.abs(Math.round(hrvDelta * 100))}% vs your 14-day average ({Math.round(hrvBaseline)})
          </p>
        {:else if def.id === 'sleep-score' && todaysMetric('sleep-duration')}
          {@const naps = todaysMetric('nap-duration')?.value}
          <p class="text-caption text-content-subtle tabular-nums">
            {todaysMetric('sleep-duration')!.value.toFixed(1)} h asleep{naps ? ` · +${naps.toFixed(1)} h nap` : ''}
          </p>
        {:else if (def.id === 'sleep-score' || def.id === 'rhr') && weekAvg(def.id) !== undefined}
          <p class="text-caption text-content-subtle tabular-nums">7-day avg {Math.round(weekAvg(def.id)!)} {def.unit}</p>
        {:else if def.id === BODYWEIGHT_METRIC_ID && bodyweightAvg !== undefined}
          {@const diff = bodyweightPrevAvg !== undefined ? bodyweightAvg - bodyweightPrevAvg : undefined}
          <p class="text-caption text-content-subtle tabular-nums flex items-center gap-1">
            7-day avg {W(bodyweightAvg).toFixed(1)} {trainingState.units.weight}
            {#if diff !== undefined && Math.abs(diff) >= 0.1}
              <Icon icon={diff > 0 ? 'ic:baseline-arrow-upward' : 'ic:baseline-arrow-downward'} class="text-xs" aria-hidden="true" />
              <span><span class="sr-only">{diff > 0 ? 'up' : 'down'} </span>{Math.abs(W(Math.abs(diff))).toFixed(1)}</span>
            {/if}
          </p>
        {/if}
      </div>
      {#if spark.length > 1 && trainingState.homeDetails['metrics.sparklines']}
        {@const path = sparkPath(spark.map((v) => v.value))}
        {@const color = METRIC_COLOR[def.id] ?? 'var(--color-content-muted)'}
        <svg class="w-20 h-8 shrink-0 overflow-visible" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label={sparkSummary(def.name, spark.map((v) => v.value))}>
          <path d={path.line} fill="none" stroke={color} stroke-opacity="0.6" stroke-width="1.5" stroke-linejoin="round" vector-effect="non-scaling-stroke" />
          <path d={path.dots} fill="none" stroke={color} stroke-width="4" stroke-linecap="round" vector-effect="non-scaling-stroke" />
        </svg>
      {/if}
    </div>
  {/each}
  </div>
  {#if watchLine}
    <p class="text-caption text-content-subtle tabular-nums pt-2" data-testid="watch-line">
      From your watch{watchLine.date === data.todayIso ? '' : `, ${watchLine.date}`}: {watchLine.text}
    </p>
  {/if}
</div>
