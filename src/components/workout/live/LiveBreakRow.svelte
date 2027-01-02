<script lang="ts">
  /**
   * A break in the live session's list, in the same card as an exercise (`LiveRowCard`): a planned one waits (tap to
   * change it, Start to take it early, swipe left to skip), opens up when it's its turn (Skip · Start break), and opens
   * up again while it runs - its countdown, why, a note, Back to it - in place, where it sits among the exercises. Taken:
   * its time, tap to correct it. Skipped: ↶ takes the skip back. An unplanned break is the same row.
   */
  import Icon from '@iconify/svelte';
  import { trainingState } from '../../../lib/state.svelte';
  import { BREAK_REASONS, breakReasonLabel, plannedBreakName } from '../../../lib/session/breaks';
  import { formatClock } from '../../../lib/session/formatSession';
  import { mealPlanFor } from '../../../lib/habits/standingGoals';
  import type { LiveRow } from '../../../lib/session/liveRows';
  import type { BreakReason } from '../../../lib/types';
  import LiveRowCard, { type RowTone } from './LiveRowCard.svelte';
  import SwipeRow from './SwipeRow.svelte';
  import { formatMinutes } from '../../../lib/format';

  type BreakRowData = Extract<LiveRow, { kind: 'break' }>;
  let { row, complete = false, onStart, onSkip, onUnskip, onEdit, onResume }: {
    row: BreakRowData;
    /** The session is done: nothing more to start. */
    complete?: boolean;
    onStart: () => void;
    onSkip: () => void;
    onUnskip: () => void;
    /** Change it: a planned one waiting (where, how long, what for) or one taken (its length, why, note). */
    onEdit: () => void;
    /** Back to it: ends the break (asking why, if no reason was picked). */
    onResume: () => void;
  } = $props();

  const store = trainingState.sessionStore;
  const p = $derived(row.planned);
  const t = $derived(row.taken);
  const kind = $derived(t?.reason ?? p?.kind ?? (row.open ? store.openBreak?.reason : undefined));
  const icon = $derived(BREAK_REASONS.find((r) => r.id === kind)?.icon ?? 'ic:baseline-pause');
  const title = $derived(p ? plannedBreakName(p.kind) : 'Break');
  const tone = $derived<RowTone>(
    { waiting: 'break', due: 'break-due', running: 'break-running', over: 'break-over', taken: 'done', skipped: 'skipped' }[row.state] as RowTone,
  );
  const settled = $derived(row.state === 'taken' || row.state === 'skipped');
  const running = $derived(row.state === 'running' || row.state === 'over');

  // Under way: how long, and for a planned one how long is left.
  const ms = $derived(running ? store.breakMs : 0);
  const leftMs = $derived(p ? p.minutes * 60_000 - ms : 0);
  const note0 = () => store.openBreak?.note ?? '';
  let note = $state(note0());
  $effect(() => { if (!running) note = note0(); });
  function saveNote() { if ((store.openBreak?.note ?? '') !== note.trim()) store.describeBreak({ note }); }
  function pick(r: BreakReason) { store.describeBreak({ reason: store.openBreak?.reason === r ? undefined : r }); }
  /** For a food break, what today's meal plan has for in between: a snack, else nothing. */
  const snack = $derived.by(() => {
    if (!running || store.openBreak?.reason !== 'food') return null;
    const plan = mealPlanFor(trainingState.mealPlans, 'training', trainingState.goalsOn(trainingState.todayIso).phaseId);
    return plan?.meals.find((m) => /snack|between|during|session/i.test(m.name)) ?? null;
  });

  const sub = $derived.by(() => {
    const note = t?.note ?? p?.note;
    if (row.state === 'skipped') return `Skipped${p?.note ? ` · ${p.note}` : ''}`;
    if (row.state === 'taken') {
      const bits = [p ? (Math.round(t!.minutes) !== p.minutes ? `planned ${formatMinutes(p.minutes)}` : '') : breakReasonLabel(t?.reason).replace('Break', 'No reason'), t?.note ?? ''];
      return bits.filter(Boolean).join(' · ');
    }
    if (running) return p ? (row.state === 'over' ? 'Over its time' : 'Under way') : 'Under way';
    if (row.state === 'due') return note ? `Its turn · ${note}` : 'Its turn';
    return note ?? '';
  });
  const canTap = $derived(!running && !complete || settled);
</script>

<SwipeRow enabled={!!p && (row.state === 'waiting' || row.state === 'due') && !complete} onLeft={onSkip} leftLabel="Skip">
  <LiveRowCard
    {tone}
    icon={row.state === 'taken' ? 'ic:baseline-check' : row.state === 'skipped' ? 'ic:baseline-remove' : icon}
    {title}
    {sub}
    muted={settled}
    open={(row.state === 'due' && !complete) || running}
    onTap={canTap ? onEdit : undefined}
    label="{title}: change it"
  >
    {#snippet aside()}
      {#if running}
        <span class="shrink-0 text-right tabular-nums" aria-live="off">
          <span class="block text-title font-bold {row.state === 'over' ? 'text-warning' : 'text-primary'}">{p ? formatClock(Math.abs(leftMs)) : formatClock(ms)}</span>
          <span class="block text-caption text-content-subtle">{p ? (row.state === 'over' ? 'over' : 'left') : 'so far'}</span>
        </span>
      {:else if t}
        <span class="shrink-0 text-caption text-content-subtle tabular-nums">{formatMinutes(Math.max(1, Math.round(t.minutes)))}</span>
      {:else if p}
        <span class="shrink-0 text-caption text-content-subtle tabular-nums">{formatMinutes(p.minutes)}</span>
      {/if}
    {/snippet}
    {#snippet trailing()}
      {#if row.state === 'skipped' && p && !complete}
        <button type="button" onclick={onUnskip} class="btn-icon shrink-0 hover:text-primary" aria-label="Take the skip back: {title}" title="Not skipped after all">
          <Icon icon="ic:baseline-undo" class="text-xl" />
        </button>
      {:else if row.state === 'waiting' && p && !complete}
        <button type="button" onclick={onStart} class="btn-quiet shrink-0 px-3 text-label font-bold text-primary" aria-label="Start the break now: {title}">Start</button>
      {/if}
    {/snippet}
    {#snippet children()}
      {#if row.state === 'due' && !complete}
        <div class="flex gap-2">
          <button type="button" onclick={onSkip} class="btn shrink-0 py-3 bg-surface-elevated/50 hover:bg-surface-elevated text-content-subtle hover:text-content border border-border-strong/50 active:scale-[0.98]">Skip</button>
          <button type="button" onclick={onStart} class="btn btn-primary flex-1 min-w-0 py-3 active:scale-[0.98]">
            <Icon icon="ic:baseline-play-arrow" class="text-base" /> Start break
          </button>
        </div>
      {:else if running}
        {#if p}
          <div class="h-1.5 bg-surface-elevated rounded-control overflow-hidden" aria-hidden="true">
            <div class="h-full rounded-control {row.state === 'over' ? 'bg-warning' : 'bg-primary'}" style="width: {Math.min(100, (ms / (p.minutes * 60_000)) * 100)}%"></div>
          </div>
          {#if row.state === 'over'}<p class="text-label text-warning" role="status">Time to go on.</p>{/if}
        {/if}
        <div class="space-y-1.5">
          <p class="text-label text-content-subtle">Why the break?</p>
          <div class="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Reason for the break">
            {#each BREAK_REASONS as r (r.id)}
              <button type="button" role="radio" aria-checked={store.openBreak?.reason === r.id} onclick={() => pick(r.id)}
                class="inline-flex items-center gap-1.5 min-h-10 px-3 rounded-full text-label transition-colors {store.openBreak?.reason === r.id ? 'bg-primary text-on-primary' : 'bg-surface-elevated/70 text-content-muted hover:text-content'}">
                <Icon icon={r.icon} class="text-base" /> {r.label}
              </button>
            {/each}
          </div>
        </div>
        <label class="block">
          <span class="sr-only">Note about the break</span>
          <input type="text" bind:value={note} oninput={saveNote} onblur={saveNote} onkeydown={(e) => { if (e.key === 'Enter') (e.currentTarget as HTMLInputElement).blur(); }} maxlength="200" placeholder="A note - what you ate, who called..." class="field" />
        </label>
        {#if snack}<p class="text-caption text-content-muted flex items-start gap-1.5"><Icon icon="ic:baseline-restaurant-menu" class="text-sm shrink-0 mt-0.5" /> Meal plan, {snack.name}: {snack.text}</p>{/if}
        <button type="button" class="btn btn-primary w-full py-3" onclick={() => { saveNote(); onResume(); }}>
          <Icon icon="ic:baseline-play-arrow" class="text-xl" /> Back to it
        </button>
      {/if}
    {/snippet}
  </LiveRowCard>
</SwipeRow>
