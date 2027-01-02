<script lang="ts">
  /**
   * An exercise in the live session's list (`LiveRowCard`). The one whose turn it is opens up - what to do, and only
   * the buttons that fit: not started (Skip · Start), running (pause · Finish exercise), paused (Finish · Resume). While
   * it runs its pip is a pulsing green ▶ with its clock, large, beside the name. Swipe right: done as prescribed; left:
   * skip. Done or skipped: ↶ reopens it. While a break runs, it folds to its line; while one is due, its Start steps back.
   */
  import Icon from '@iconify/svelte';
  import { trainingState } from '../../../lib/state.svelte';
  import { slotTypeName } from '../../../lib/exerciseSlot';
  import { slotSummary } from '../../../lib/session/slotDetails';
  import type { LiveRow } from '../../../lib/session/liveRows';
  import type { ExerciseSlot } from '../../../lib/types';
  import type { LastTime } from '../../../lib/exercise/lastTime';
  import ExerciseDetails from '../ExerciseDetails.svelte';
  import LiveRowCard from './LiveRowCard.svelte';
  import SwipeRow from './SwipeRow.svelte';
  import { formatMinutes } from '../../../lib/format';

  type ExerciseRowData = Extract<LiveRow, { kind: 'exercise' }>;
  let {
    row, current, complete = false, breakNow = false, breakDue = false, locked = false, timerLabel = null, lastTime,
    onFocus, onStart, onPause, onFinish, onSkip, onDone, onReopen, onTimer,
  }: {
    row: ExerciseRowData;
    /** The exercise in focus (what "next" means). */
    current: boolean;
    complete?: boolean;
    /** A break is under way: fold to the line. */
    breakNow?: boolean;
    /** A planned break is due before it: its Start is not the main button. */
    breakDue?: boolean;
    /** Its circuit's run owns it. */
    locked?: boolean;
    /** "Timer", "Pacer" or "Resume" when it has a timer of its own. */
    timerLabel?: string | null;
    lastTime?: LastTime | null;
    onFocus: () => void;
    onStart: () => void;
    onPause: () => void;
    onFinish: () => void;
    onSkip: () => void;
    onDone: () => void;
    onReopen: () => void;
    onTimer: () => void;
  } = $props();

  const store = trainingState.sessionStore;
  const slot = $derived<ExerciseSlot>(row.slot);
  const name = $derived(slotTypeName(slot, trainingState.exerciseTypes));
  const s = $derived(row.state);
  const pending = $derived(s === 'next' || s === 'running' || s === 'paused' || s === 'waiting');
  const open = $derived(!breakNow && !complete && (s === 'running' || (current && (s === 'next' || s === 'paused'))));
  const elapsed = $derived(store.slotElapsedMs(slot.id));

  /** "4:05", or "1:02:40" past an hour. */
  function clock(ms: number): string {
    const total = Math.floor(ms / 1000);
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const sec = String(total % 60).padStart(2, '0');
    return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${sec}` : `${m}:${sec}`;
  }

  const sub = $derived.by(() => {
    if (s === 'skipped') return 'Skipped';
    // Open: the details below show the values in full, so the line says where it stands instead.
    if (open) return s === 'running' ? 'Running' : s === 'paused' ? 'Paused' : 'Next';
    const summary = slotSummary(slot);
    if (!slot.prescribed) return `Extra${summary ? ` · ${summary}` : ''}`;
    return summary || '—';
  });
  const quiet = 'btn shrink-0 py-3 bg-surface-elevated/50 hover:bg-surface-elevated text-content border border-border-strong/50 active:scale-[0.98]';
</script>

<SwipeRow enabled={pending && !complete && !locked} onRight={onDone} onLeft={onSkip}>
  <LiveRowCard
    tone={s}
    icon={s === 'running' ? 'ic:baseline-play-arrow' : s === 'paused' ? 'ic:baseline-pause' : s === 'done' ? 'ic:baseline-check' : s === 'skipped' ? 'ic:baseline-remove' : undefined}
    number={row.number}
    title={name}
    {sub}
    muted={!pending}
    {open}
    onTap={onFocus}
    label="Go to exercise {row.number}: {name}"
  >
    {#snippet aside()}
      {#if s === 'running'}
        <span class="shrink-0 text-title font-bold text-success tabular-nums" aria-label="Time on this exercise: {clock(elapsed)}">{clock(elapsed)}</span>
      {:else if s === 'paused'}
        <span class="shrink-0 flex items-center gap-1 px-2 py-1 rounded-control text-caption tabular-nums bg-surface-elevated text-content-subtle" aria-label="Time on this exercise: {clock(elapsed)}, paused">
          <Icon icon="ic:baseline-pause" class="text-sm" />{clock(elapsed)}
        </span>
      {:else if elapsed >= 60_000}
        <span class="shrink-0 text-caption text-content-subtle tabular-nums" aria-label="Time spent on this exercise: {Math.round(elapsed / 60_000)} minutes">{formatMinutes(Math.round(elapsed / 60_000))}</span>
      {/if}
    {/snippet}
    {#snippet trailing()}
      {#if !pending}
        <button type="button" onclick={onReopen} class="btn-icon shrink-0 hover:text-primary" aria-label="Reopen {name}" title="Reopen - correct what you logged">
          <Icon icon="ic:baseline-undo" class="text-xl" />
        </button>
      {/if}
    {/snippet}
    {#snippet children()}
      <div><ExerciseDetails {slot} showHowTo {lastTime} /></div>
      <div class="flex gap-2">
        {#if s === 'running'}
          <button type="button" onclick={onPause} disabled={store.isPaused} class="btn-icon shrink-0 w-12 h-12 rounded-control bg-surface-elevated/50 hover:bg-surface-elevated text-content border border-border-strong/50 active:scale-[0.98] disabled:opacity-40" aria-label="Pause this exercise (the session runs on)" title="Pause this exercise - the session runs on">
            <Icon icon="ic:baseline-pause" class="text-xl" />
          </button>
        {:else if s === 'next'}
          <button type="button" onclick={onSkip} disabled={locked} class="{quiet} text-content-subtle hover:text-content">Skip</button>
        {/if}
        {#if timerLabel}
          <button type="button" onclick={onTimer} class="{quiet} gap-1.5 hover:text-primary" aria-label={timerLabel === 'Resume' ? 'Resume the timer' : timerLabel === 'Pacer' ? 'Open the pacer for this exercise' : 'Open the timer for this exercise'}>
            <Icon icon="ic:baseline-timer" class="text-base" /> {timerLabel}
          </button>
        {/if}
        {#if s === 'running'}
          <button type="button" onclick={onFinish} disabled={locked} class="btn bg-success hover:bg-success-hover text-on-primary flex-1 min-w-0 py-3 active:scale-[0.98]">
            <Icon icon="ic:baseline-check" class="text-base" /> Finish exercise
          </button>
        {:else}
          {#if s === 'paused'}
            <button type="button" onclick={onFinish} disabled={locked} class="{quiet} gap-1.5"><Icon icon="ic:baseline-check" class="text-base" /> Finish</button>
          {/if}
          <button type="button" onclick={onStart} disabled={locked} class="{breakDue ? `${quiet} flex-1 min-w-0` : 'btn btn-primary flex-1 min-w-0 py-3 active:scale-[0.98]'}">
            <Icon icon="ic:baseline-play-arrow" class="text-base" /> {s === 'paused' ? 'Resume' : 'Start'}
          </button>
        {/if}
      </div>
    {/snippet}
  </LiveRowCard>
</SwipeRow>
