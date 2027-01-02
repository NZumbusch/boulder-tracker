<script lang="ts">
  /**
   * This week in one look: the day strip, sessions done of planned, minutes, load and the load ratio - all from
   * `weekFacts`, like every other screen. The title opens the rest (ThisWeekSheet): the mix, the targets, what was missed.
   */
  import { trainingState } from '../../../lib/state.svelte';
  import type { HomeData } from './homeData.svelte';
  import { weekDayStrip, type DayStatus } from '../../../lib/planning/weekStatus';
  import { WEEK_DAYS } from '../../../lib/constants';
  import NoteSheet from '../../common/NoteSheet.svelte';
  import { joinParts } from './format';
  import SectionHeader from './SectionHeader.svelte';
  import ThisWeekSheet from './ThisWeekSheet.svelte';
  import Icon from '@iconify/svelte';
  import { showAcwr } from '../../../lib/help/acwrSheet.svelte';
  import { acwrZone, ACWR_PILL } from '../../../lib/home/acwrZone';
  import { formatMinutes } from '../../../lib/format';

  let { data }: { data: HomeData } = $props();

  const currentWeekId = $derived(data.currentWeekId);
  const acwr = $derived(data.acwr);
  const facts = $derived(trainingState.weekFacts(currentWeekId));
  // % of the plan: training minutes done / planned (D3).
  const progress = $derived(facts.planShare);
  const weekTripDays = $derived(data.weekTripDays);
  const weekNote = $derived(trainingState.getWeekNote(currentWeekId));
  let noteOpen = $state(false);
  let sheetOpen = $state(false);
  const dayStrip = $derived(weekDayStrip(data.weekWorkouts, data.todayName, trainingState.doneByImportIds));
  let peekDay = $state<number | null>(null);
  const DAY_MARK: Record<DayStatus, { icon: string; class: string; label: string }> = {
    done: { icon: 'ic:baseline-check', class: 'bg-success/15 text-success border-success/30', label: 'done' },
    missed: { icon: 'ic:baseline-close', class: 'bg-danger/10 text-danger border-danger/30', label: 'missed' },
    skipped: { icon: 'ic:baseline-remove', class: 'bg-surface-elevated text-content-subtle border-border-strong/50', label: 'skipped' },
    planned: { icon: 'ic:baseline-circle', class: 'bg-primary/10 text-primary border-primary/30', label: 'planned' },
    rest: { icon: '', class: 'bg-transparent text-content-subtle border-border/60', label: 'rest' },
  };
  // One classification for every screen (lib/home/acwrZone), from the athlete's own edges.
  const acwrInfo = $derived(acwr.sufficient ? acwrZone(acwr.ratio, trainingState.acwrZones) : undefined);
</script>

<div class="card space-y-3">
  <SectionHeader label="This week" subtitle={trainingState.weekLabel(currentWeekId)} onOpen={() => (sheetOpen = true)}
    note={{ has: !!weekNote, open: () => noteOpen = true, what: 'week' }} />
  <div class="grid grid-cols-7 gap-1">
    {#each dayStrip as cell, i}
      {@const mark = DAY_MARK[cell.status]}
      <button
        onclick={() => peekDay = peekDay === i ? null : i}
        class="flex flex-col items-center gap-1 py-1 rounded-control {peekDay === i ? 'bg-surface-elevated/60' : ''}"
        aria-label="{cell.day}: {mark.label}{weekTripDays[i] ? `, trip: ${weekTripDays[i]!.name}` : ''}{cell.sessions.length ? `, ${cell.sessions.join(', ')}` : ''}"
      >
        <span class="text-caption {cell.isToday ? 'text-primary font-bold' : 'text-content-subtle'}">{WEEK_DAYS[i].slice(0, 2)}</span>
        <span class="w-7 h-7 rounded-full border flex items-center justify-center {mark.class} {cell.isToday ? 'ring-2 ring-primary/50' : ''}">
          {#if mark.icon}<Icon icon={mark.icon} class={cell.status === 'planned' ? 'text-xs' : 'text-sm'} />{/if}
        </span>
        {#if weekTripDays[i]}
          <Icon icon="ic:baseline-terrain" class="text-sm text-primary -mt-0.5" aria-hidden="true" />
        {/if}
      </button>
    {/each}
  </div>
  {#if peekDay !== null}
    {@const cell = dayStrip[peekDay]}
    <p class="text-caption text-content-subtle">
      <span class="text-content-muted">{cell.day}:</span> {weekTripDays[peekDay] ? `${weekTripDays[peekDay]!.name} · ` : ''}{cell.sessions.length ? cell.sessions.join(' · ') : weekTripDays[peekDay] ? 'trip day' : 'rest day'}{cell.status === 'missed' ? ' (missed)' : cell.status === 'skipped' ? ' (skipped)' : ''}
    </p>
  {/if}
  <div class="flex items-center justify-between gap-2 flex-wrap">
    {#if facts.counts.total > 0}
      <p class="text-body text-content-subtle tabular-nums"><span class="text-metric text-content">{facts.counts.done}</span> of {facts.counts.total} done</p>
    {:else}
      <p class="text-body text-content-subtle">Nothing planned this week.</p>
    {/if}
    {#if acwrInfo}
      <button onclick={showAcwr} class="tap px-2 py-0.5 rounded-full text-caption tabular-nums shrink-0 inline-flex items-center gap-1 {ACWR_PILL[acwrInfo.status]}" aria-label="Load ratio {acwr.ratio!.toFixed(2)}, {acwrInfo.label}. What it is made of">Load ratio {acwr.ratio!.toFixed(2)} · {acwrInfo.label}<Icon icon="ic:baseline-chevron-right" class="text-xs -mr-0.5" /></button>
    {:else if acwr.insufficientReason && facts.counts.total > 0}
      <!-- Said, not just hidden: ACWR needs a real 4-week baseline. -->
      <button onclick={showAcwr} class="btn-quiet text-caption text-primary shrink-0 gap-0.5" aria-label="Why there is no load ratio yet">
        {acwr.insufficientReason === 'break' ? `Load ratio after a break · ${acwr.activeWeeks}/3 weeks` : 'Load ratio needs 4 weeks of history'}<Icon icon="ic:baseline-chevron-right" class="text-xs" />
      </button>
    {/if}
  </div>
  <!-- The load is the rated session load, the same number History, Analytics and the load ratio use. -->
  {#if facts.counts.total > 0}
    <div class="space-y-1.5">
      <p class="text-caption text-content-subtle tabular-nums">
        {joinParts(
          facts.minutes.done > 0 && formatMinutes(facts.minutes.done),
          facts.load.done > 0 && `load ${Math.round(facts.load.done)}`,
          progress !== undefined && `${Math.round(progress * 100)}% of the plan`,
          facts.counts.missed > 0 && `${facts.counts.missed} missed`,
        )}
      </p>
      {#if progress !== undefined}
        <div class="h-1.5 bg-surface-elevated rounded-full overflow-hidden" role="img" aria-label="Plan progress: {Math.round(progress * 100)}% of the plan">
          <div class="h-full bg-success rounded-full transition-all duration-700" style="width: {Math.min(100, progress * 100)}%"></div>
        </div>
      {/if}
    </div>
  {/if}
</div>

{#if sheetOpen}<ThisWeekSheet {data} onClose={() => (sheetOpen = false)} />{/if}
{#if noteOpen}
  <NoteSheet
    title="Week note"
    subtitle="This week · {trainingState.weekLabel(currentWeekId)}"
    text={weekNote}
    placeholder="Circumstances, ideas, anything that explains this week…"
    onSave={(text) => trainingState.saveWeekNote(currentWeekId, text)}
    onClose={() => noteOpen = false}
  />
{/if}
