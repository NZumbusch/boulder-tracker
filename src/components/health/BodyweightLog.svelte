<script lang="ts">
  /**
   * Bodyweight tracking. Uses the existing
   * MetricDef/DailyMetricEntry system - no new entity. One entry per date (upsert on save, keyed by date).
   */
  import { trainingState } from '../../lib/state.svelte';
  import { BODYWEIGHT_METRIC_ID } from '../../lib/constants';
  import { generateId } from '../../lib/utils';
  import { formatDate } from '../../lib/dateUtils';
  import { loggedMetrics } from '../../lib/analytics/metricValues';
  import { weightTrend, weightRate, pointsInWindow, MIN_RATE_POINTS } from '../../lib/analytics/weightTrend';
  import { toUtcDayIndex } from '../../lib/dateUtils';
  import { weightGoalReading, weightGoalText, WEIGHT_STATUS_WORDS } from '../../lib/habits/standingGoals';
  import { toKg, displayWeight, formatWeight } from '../../lib/units';
  import type { DailyMetricEntry } from '../../lib/types';
  import Icon from '@iconify/svelte';
  import { toast } from '../../lib/toast.svelte';

  function todayIso(): string {
    return trainingState.todayIso;
  }

  let date = $state(todayIso());
  let weight = $state<number | undefined>(undefined);
  /** The weigh-in last tapped on the chart (an index into `shown`): its date, weight and trend are read out below. */
  let picked = $state<number | null>(null);

  const entries = $derived(
    trainingState.dailyMetrics
      .filter((m) => m.metricId === BODYWEIGHT_METRIC_ID)
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date)),
  );

  // The list below keeps every stored entry, zeros included, so one can be
  // found and deleted; "latest" and the chart only use real readings.
  const readings = $derived(loggedMetrics(entries));
  const latest = $derived(readings[0]);

  // --- Trend chart: raw weigh-ins as faint dots, the smoothed trend as a line, over a chosen range ---
  const RANGES = [
    { id: '4w', label: '4 w', days: 28, words: 'the last 4 weeks' },
    { id: '3m', label: '3 m', days: 91, words: 'the last 3 months' },
    { id: '1y', label: '1 y', days: 365, words: 'the last year' },
    { id: 'all', label: 'All', days: undefined, words: 'all weigh-ins' },
  ] as const;
  type RangeId = (typeof RANGES)[number]['id'];
  let rangeId = $state<RangeId>('3m');
  const range = $derived(RANGES.find((r) => r.id === rangeId)!);

  const trendAll = $derived(weightTrend(readings));
  const asOfDay = $derived(toUtcDayIndex(todayIso()));
  const shown = $derived(pointsInWindow(trendAll, asOfDay, range.days));
  const rate = $derived(weightRate(shown));
  const latestTrend = $derived(trendAll.length > 0 ? trendAll[trendAll.length - 1] : undefined);

  const unit = $derived(trainingState.units.weight);
  /** A weight change in the chosen unit, signed, one or two decimals. */
  function signedDelta(kg: number): string {
    const v = displayWeight(kg, unit);
    const r = Math.abs(v) < 0.1 ? Math.round(v * 100) / 100 : Math.round(v * 10) / 10;
    return `${r > 0 ? '+' : r < 0 ? '−' : '±'}${Math.abs(r)} ${unit}`;
  }

  // --- The weight goal (Settings → Habits & food → Goals), drawn as a dashed line ---
  const weightGoal = $derived(trainingState.goalsOn(todayIso()).weight);
  /** The goal's line in kg over the shown days: a rate runs from the trend at the start of the range; a target is level. */
  function goalAt(day: number): number | undefined {
    if (!weightGoal || shown.length === 0) return undefined;
    if (weightGoal.kind === 'target') return weightGoal.kg;
    return shown[0].trend + (weightGoal.kgPerWeek / 7) * (day - shown[0].day);
  }
  /** The goal is judged on the last 4 weeks whatever range is shown - the same verdict as the Home card's. */
  const rate4w = $derived(weightRate(pointsInWindow(trendAll, asOfDay, 28)));
  const goalReading = $derived(weightGoal ? weightGoalReading(weightGoal, rate4w.ok ? rate4w.kgPerWeek : undefined, latestTrend?.trend, todayIso()) : null);

  const chart = $derived.by(() => {
    if (shown.length < 2) return null;
    const goalEnds = [goalAt(shown[0].day), goalAt(asOfDay)].filter((v): v is number => v !== undefined);
    // A target far off the data would squash the line flat: only drawn when it is within a few kilos.
    const near = (v: number) => Math.min(...shown.map((p) => Math.abs(p.trend - v))) < 4;
    const goalVals = goalEnds.filter(near);
    const values = [...shown.flatMap((p) => [p.raw, p.trend]), ...goalVals];
    const pad = Math.max((Math.max(...values) - Math.min(...values)) * 0.12, 0.3);
    const min = Math.min(...values) - pad;
    const max = Math.max(...values) + pad;
    const first = range.days === undefined ? shown[0].day : asOfDay - range.days + 1;
    const span = Math.max(asOfDay - first, 1);
    const x = (day: number) => ((day - first) / span) * 100;
    const y = (v: number) => 100 - ((v - min) / (max - min)) * 100;
    return {
      min: min + pad,
      max: max - pad,
      x,
      line: 'M ' + shown.map((p) => `${x(p.day)},${y(p.trend)}`).join(' L '),
      dots: shown.map((p) => `M ${x(p.day)},${y(p.raw)} h 0`).join(' '),
      pickedAt: (i: number) => ({ x: x(shown[i].day), y: y(shown[i].trend), yRaw: y(shown[i].raw) }),
      goal: goalVals.length === goalEnds.length && goalEnds.length === 2 ? `M ${x(shown[0].day)},${y(goalEnds[0])} L ${x(asOfDay)},${y(goalEnds[1])}` : null,
    };
  });

  /** A tap on the chart reads the weigh-in nearest to it. */
  function pickAt(e: MouseEvent) {
    if (!chart) return;
    const box = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const at = ((e.clientX - box.left) / box.width) * 100;
    let best = 0;
    shown.forEach((p, i) => {
      if (Math.abs(chart.x(p.day) - at) < Math.abs(chart.x(shown[best].day) - at)) best = i;
    });
    picked = picked === best ? null : best;
  }
  /** Arrow keys step through the weigh-ins for keyboard users. */
  function pickKeys(e: KeyboardEvent) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const step = e.key === 'ArrowRight' ? 1 : -1;
    picked = Math.min(Math.max((picked ?? (step > 0 ? -1 : shown.length)) + step, 0), shown.length - 1);
  }

  /** What the field can hold, in kg - anything else is a typo, and says so. */
  const MIN_KG = 20;
  const MAX_KG = 400;
  let weightError = $state('');

  async function handleSave() {
    if (!weight || weight <= 0) return;
    const kg = toKg(weight, trainingState.units.weight);
    if (kg < MIN_KG || kg > MAX_KG) {
      const unit = trainingState.units.weight;
      const range = `${Math.round(displayWeight(MIN_KG, unit))}-${Math.round(displayWeight(MAX_KG, unit))} ${unit}`;
      weightError = `That doesn't look like a bodyweight - it should be ${range}.`;
      return;
    }
    weightError = '';

    // Upsert by date - re-logging the same day updates it rather than
    // creating a second entry for that date.
    const existing = trainingState.dailyMetrics.find(
      (m) => m.metricId === BODYWEIGHT_METRIC_ID && m.date === date,
    );

    const entry: DailyMetricEntry = {
      id: existing?.id ?? generateId(),
      metricId: BODYWEIGHT_METRIC_ID,
      date,
      // Typed in the chosen unit, stored in kg.
      value: Math.round(toKg(weight, trainingState.units.weight) * 100) / 100,
    };

    await trainingState.saveDailyMetric(entry, { id: BODYWEIGHT_METRIC_ID, name: 'Bodyweight', unit: 'kg' });
    weight = undefined;
    picked = null;
    toast.show(`Bodyweight saved for ${formatDate(date)}`);
  }

  async function handleDelete(id: string) {
    picked = null;
    await trainingState.deleteDailyMetric(id);
  }
</script>

<div class="card space-y-4">
  <div class="px-1">
    <h3 class="text-section uppercase text-content-muted">Bodyweight</h3>
    <p class="text-caption text-content-subtle mt-0.5">
      {#if latest}Latest: {formatWeight(latest.value, trainingState.units.weight)} ({formatDate(latest.date)}){:else}No entries yet. Log your first weight below.{/if}
    </p>
  </div>

  <form onsubmit={(e) => { e.preventDefault(); handleSave(); }} class="space-y-3">
    <div class="grid grid-cols-2 gap-2">
      <label class="block space-y-1 min-w-0">
        <span class="text-label text-content-subtle ml-1">Date</span>
        <input id="bw-date" type="date" bind:value={date} max={todayIso()} class="field" />
      </label>
      <label class="block space-y-1 min-w-0">
        <span class="text-label text-content-subtle ml-1">Weight ({trainingState.units.weight})</span>
        <input id="bw-weight" type="number" inputmode="decimal" enterkeyhint="done" step="0.1" min="0" bind:value={weight} oninput={() => (weightError = '')} aria-invalid={weightError !== ''} aria-describedby={weightError ? 'bw-error' : undefined} placeholder={trainingState.units.weight === 'lb' ? '155' : '70.5'} class="field {weightError ? '!border-danger' : ''}" />
      </label>
    </div>
    {#if weightError}<p id="bw-error" class="text-caption text-danger px-1" role="alert">{weightError}</p>{/if}
    <div class="flex items-center gap-3">
      <button type="submit" disabled={!weight} class="btn btn-primary">
        <Icon icon="ic:baseline-add" class="text-lg" /> Log weight
      </button>
      {#if !weight}<span class="text-caption text-content-subtle" role="status">Enter a weight to log it.</span>{/if}
    </div>
  </form>

  {#if readings.length > 1}
    <div class="space-y-2">
      <div class="seg grid grid-cols-4 gap-0.5" role="radiogroup" aria-label="Chart range">
        {#each RANGES as r}
          <button
            type="button"
            role="radio"
            aria-checked={rangeId === r.id}
            onclick={() => { rangeId = r.id; picked = null; }}
            class="seg-item min-w-0 text-label {rangeId === r.id ? 'seg-on' : 'hover:text-content'}"
          >{r.label}</button>
        {/each}
      </div>

      {#if chart}
        <div class="flex gap-2">
          <div class="flex flex-col justify-between text-caption text-content-subtle tabular-nums py-1 shrink-0" aria-hidden="true">
            <span>{formatWeight(chart.max, unit)}</span>
            <span>{formatWeight(chart.min, unit)}</span>
          </div>
          <div
            class="relative h-32 flex-1 cursor-pointer rounded-lg focus-visible:outline-2 focus-visible:outline-primary"
            role="slider"
            tabindex="0"
            aria-label="Bodyweight over {range.words}: dots are weigh-ins, the line is the trend. Tap or use the arrow keys to read one."
            aria-valuemin={0}
            aria-valuemax={shown.length - 1}
            aria-valuenow={picked ?? shown.length - 1}
            aria-valuetext={picked !== null && shown[picked] ? `${formatDate(shown[picked].date)}: ${formatWeight(shown[picked].raw, unit)}` : 'none picked'}
            onclick={pickAt}
            onkeydown={pickKeys}
          >
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" class="absolute inset-0 w-full h-full overflow-visible" aria-hidden="true">
              {#if chart.goal}<path d={chart.goal} fill="none" stroke="var(--color-tertiary)" stroke-width="1.5" stroke-dasharray="5 4" vector-effect="non-scaling-stroke" />{/if}
              <path d={chart.dots} fill="none" stroke="var(--color-primary)" stroke-opacity="0.35" stroke-width="6" stroke-linecap="round" vector-effect="non-scaling-stroke" />
              <path d={chart.line} fill="none" stroke="var(--color-primary)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke" />
              {#if picked !== null && shown[picked]}
                {@const at = chart.pickedAt(picked)}
                <path d="M {at.x},0 V 100" stroke="var(--color-content-subtle)" stroke-width="1" stroke-dasharray="3 3" vector-effect="non-scaling-stroke" />
                <path d="M {at.x},{at.yRaw} h 0" stroke="var(--color-primary)" stroke-width="10" stroke-linecap="round" vector-effect="non-scaling-stroke" />
              {/if}
            </svg>
          </div>
        </div>
      {:else}
        <p class="text-caption text-content-subtle px-1">Only one weigh-in in {range.words} - pick a longer range.</p>
      {/if}

      <p class="text-caption tabular-nums min-h-4 px-1 {picked !== null ? 'text-content' : 'text-content-muted'}" aria-live="polite">
        {#if picked !== null && shown[picked]}
          {formatDate(shown[picked].date)} · {formatWeight(shown[picked].raw, unit)} · trend {formatWeight(shown[picked].trend, unit)}
        {:else if rate.ok}
          <span class="text-content font-medium">{signedDelta(rate.kgPerWeek)}/week</span> over {range.words}{latestTrend ? ` · trend ${formatWeight(latestTrend.trend, unit)}` : ''}
        {:else if rate.reason === 'points'}
          The rate shows after {MIN_RATE_POINTS} weigh-ins in {range.words} ({rate.points} so far).
        {:else}
          The rate shows once the weigh-ins in {range.words} span two weeks.
        {/if}
      </p>
      {#if weightGoal && goalReading}
        <p class="text-caption text-content-muted px-1 flex items-center gap-1.5">
          <span class="inline-block w-4 border-t-2 border-dashed border-tertiary" aria-hidden="true"></span>
          Goal {weightGoalText(weightGoal, (kg) => formatWeight(kg, unit), (kg) => signedDelta(kg), (d) => formatDate(d))}: {WEIGHT_STATUS_WORDS[goalReading.status]}{rate4w.ok && goalReading.status !== 'reached' ? ` (last 4 weeks ${signedDelta(rate4w.kgPerWeek)}/week)` : ''}{goalReading.wantedKgPerWeek !== undefined && weightGoal.kind === 'target' ? ` (needs ${signedDelta(goalReading.wantedKgPerWeek)}/week)` : ''}{goalReading.weeksToGo ? `, ~${goalReading.weeksToGo} weeks to go` : ''}
        </p>
      {/if}
    </div>
  {/if}

  {#if entries.length > 0}
    <ul class="max-h-56 overflow-y-auto custom-scrollbar divide-y divide-border">
      {#each entries as e (e.id)}
        <li class="flex items-center justify-between gap-2 pl-1">
          <span class="text-label text-content">{formatDate(e.date)}</span>
          <div class="flex items-center gap-1">
            <span class="text-label text-content-muted tabular-nums">{formatWeight(e.value, trainingState.units.weight)}</span>
            <button onclick={() => handleDelete(e.id)} class="btn-icon hover:text-danger" aria-label="Delete the entry for {formatDate(e.date)}">
              <Icon icon="ic:baseline-close" class="text-lg" />
            </button>
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</div>
