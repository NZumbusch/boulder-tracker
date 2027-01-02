<script lang="ts">
  /**
   * Readiness in full, from the line in Home's Today card: the score and the advice, this morning's signals, what each
   * input cost, and the two things it is made of - fatigue per area, and sleep, HRV and resting heart rate to read or type.
   */
  import { trainingState } from '../../../lib/state.svelte';
  import type { HomeData } from './homeData.svelte';
  import { showAcwr } from '../../../lib/help/acwrSheet.svelte';
  import { MAX_FATIGUE_PENALTY, MAX_ACWR_PENALTY, MAX_SLEEP_PENALTY, MAX_HRV_PENALTY, MAX_PAIN_PENALTY, MAX_AREA_PENALTY, type ReadinessStatus } from '../../../lib/analytics/readiness';
  import Icon from '@iconify/svelte';
  import Sheet from '../../ui/Sheet.svelte';
  import FatigueBars from './FatigueBars.svelte';
  import RecoveryMetrics from './RecoveryMetrics.svelte';
  import { READINESS_WORD } from '../../../lib/home/readinessWords';
  import { changedReadinessModel } from '../../../lib/preferences/tunables';

  let { data, onClose }: { data: HomeData; onClose: () => void } = $props();
  const readiness = $derived(data.readiness);
  // The score is made with changed model settings (half-lives, thresholds, what counts): say so, quietly, with a way there.
  const customModel = $derived(readiness.score !== undefined ? changedReadinessModel(trainingState.tunables) : []);
  const STATUS_COLOR: Record<ReadinessStatus, string> = {
    good: 'text-status-good',
    caution: 'text-status-caution',
    risk: 'text-status-risk',
    neutral: 'text-status-neutral',
  };
  const STATUS_BAR: Record<ReadinessStatus, string> = {
    good: 'bg-status-good',
    caution: 'bg-status-caution',
    risk: 'bg-status-risk',
    neutral: 'bg-status-neutral',
  };
  // One row per input, its bar scaled to that input's own maximum so "half of what sleep can cost" reads as half.
  const BREAKDOWN_ROWS = $derived([
    { label: 'Fatigue', penalty: readiness.penalties.fatigue, max: MAX_FATIGUE_PENALTY, used: readiness.inputsUsed.fatigue },
    { label: 'Load ratio', penalty: readiness.penalties.acwr, max: MAX_ACWR_PENALTY, used: readiness.inputsUsed.acwr },
    { label: 'Sleep', penalty: readiness.penalties.sleep, max: MAX_SLEEP_PENALTY, used: readiness.inputsUsed.sleep },
    { label: 'HRV', penalty: readiness.penalties.hrv, max: MAX_HRV_PENALTY, used: readiness.inputsUsed.hrv },
    // Only with an open issue - no pain isn't "no data".
    ...(readiness.inputsUsed.pain ? [{ label: 'Pain', penalty: readiness.penalties.pain, max: MAX_PAIN_PENALTY, used: true }] : []),
    ...(trainingState.readinessConfig.tiredArea ? [{ label: 'Tired area', penalty: readiness.penalties.area, max: MAX_AREA_PENALTY, used: readiness.inputsUsed.fatigue }] : []),
  ]);
  /**
   * Each row's colour is its own verdict - how much of what that input can
   * cost it is costing - not the overall status. A big sleep penalty on an
   * otherwise good day used to be painted green along with everything else.
   */
  function rowStatus(penalty: number, max: number, used: boolean): ReadinessStatus {
    if (!used) return 'neutral';
    const share = max > 0 ? penalty / max : 0;
    return share < 1 / 3 ? 'good' : share < 2 / 3 ? 'caution' : 'risk';
  }
  const signals = $derived(data.daySignals);
  const sentence = (parts: string[]) => { const t = parts.join(' · '); return `${t.charAt(0).toUpperCase()}${t.slice(1)}.`; };
  function openModel() {
    onClose();
    trainingState.uiStore.openSettingsPage('model');
  }
</script>

<Sheet title="Readiness" {onClose}>
  <div class="space-y-2">
    <p class="flex items-baseline gap-2 flex-wrap">
      {#if readiness.score !== undefined}<span class="text-metric tabular-nums text-content">{Math.round(readiness.score)}</span>{/if}
      <span class="text-section uppercase {STATUS_COLOR[readiness.status]}">{READINESS_WORD[readiness.status]}</span>
      {#if customModel.length > 0}
        <button onclick={openModel} class="tap text-caption text-content-subtle underline decoration-dotted underline-offset-2" aria-label="Custom model: {customModel.length} readiness setting{customModel.length === 1 ? '' : 's'} changed from the default. Open Training model settings">custom model</button>
      {/if}
    </p>
    <p class="text-body text-content leading-snug">{readiness.advice}</p>
    {#if signals}
      <div class="space-y-1" data-testid="day-signals">
        <p class="text-body text-content-muted leading-snug">{signals.headline}</p>
        {#if signals.reasons.length}<p class="text-body text-content-muted leading-snug">{sentence(signals.reasons)}</p>{/if}
        {#if signals.plan}<p class="text-body text-content-muted leading-snug">{signals.plan}</p>{/if}
      </div>
    {/if}
    <p class="text-label text-content-subtle flex items-start gap-1.5">
      <Icon icon="ic:baseline-insights" class="text-content-subtle text-base mt-px shrink-0" />
      <span>{readiness.confidence}</span>
    </p>
  </div>

  {#if readiness.score !== undefined}
    <section class="space-y-2 pt-3 border-t border-border/60" data-testid="readiness-breakdown">
      <h4 class="text-section uppercase text-content-muted">Why this score</h4>
    {#each BREAKDOWN_ROWS as row}
      {#snippet rowBody(row: (typeof BREAKDOWN_ROWS)[number])}
        <span class="min-w-[4.75rem] whitespace-nowrap text-label text-content-subtle shrink-0">{row.label}</span>
        <div class="flex-1 h-1.5 bg-surface-elevated rounded-control overflow-hidden border border-border-strong/30">
          <div class="h-full rounded-control origin-left {STATUS_BAR[rowStatus(row.penalty, row.max, row.used)]} breakdown-bar" style="width: {Math.min(100, (row.penalty / row.max) * 100)}%"></div>
        </div>
        <span class="min-w-12 whitespace-nowrap text-right text-label tabular-nums shrink-0 {!row.used ? 'text-content-subtle' : rowStatus(row.penalty, row.max, row.used) === 'good' ? 'text-content' : STATUS_COLOR[rowStatus(row.penalty, row.max, row.used)]}">
          {row.used ? (Math.round(row.penalty) > 0 ? `−${Math.round(row.penalty)}` : '0') : 'no data'}
        </span>
      {/snippet}
      {#if row.label === 'Load ratio'}
        <button class="flex items-center gap-3 w-full text-left min-h-10" onclick={showAcwr} aria-label="Load ratio: what it is made of">{@render rowBody(row)}<Icon icon="ic:baseline-chevron-right" class="text-content-subtle text-base shrink-0 -ml-2" /></button>
      {:else}
        <div class="flex items-center gap-3">{@render rowBody(row)}</div>
      {/if}
    {/each}
    <p class="text-caption text-content-subtle">Points taken off 100. Each bar is coloured by how much of its maximum it costs. Tap Load ratio to see what it is made of.</p>
    </section>
  {/if}
  <div class="pt-3 border-t border-border/60"><FatigueBars {data} /></div>
  <div class="pt-3 border-t border-border/60"><RecoveryMetrics {data} onLeave={onClose} /></div>
</Sheet>

<style>
  /* The bars grow in as the sheet opens. */
  .breakdown-bar {
    animation: grow 420ms cubic-bezier(0.33, 1, 0.68, 1) both;
  }
  @keyframes grow {
    from { transform: scaleX(0); }
  }
  @media (prefers-reduced-motion: reduce) {
    .breakdown-bar { animation: none; }
  }
</style>
