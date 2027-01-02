<script lang="ts">
  /**
   * The live session in a small window - a pop-up window over an audiobook, a split-screen half, a watch-sized screen
   * (`lib/ui/miniWindow.svelte.ts`). Only what is needed to keep going: the exercise, its clock, and the buttons for
   * Pause, Skip, its timer and Done. Everything else (the list, editing, logging details) is one tap away in the full
   * view (the expand button), which stays until the window is big again.
   *
   * Done logs the exercise as prescribed, with Undo - the fast path the full view has as a swipe. The layout follows the
   * window's shape (a container query): buttons under the exercise when tall, beside it when wide. Every button keeps a
   * 44 px target; labels give way to icons when there is no room.
   */
  import Icon from '@iconify/svelte';
  import { trainingState } from '../../lib/state.svelte';
  import { slotTypeName } from '../../lib/exerciseSlot';
  import { slotSummary } from '../../lib/session/slotDetails';
  import { formatClock } from '../../lib/session/formatSession';
  import { formatDelta } from '../../lib/session/sessionPace';
  import { slotStatus } from '../../lib/session/activeSession';
  import type { ExerciseSlot } from '../../lib/types';
  import { workoutItems } from '../../lib/exercise/groups';
  import { formatMinutes } from '../../lib/format';
  import Dialog from '../ui/Dialog.svelte';

  let {
    timerLabel,
    circuitLabel,
    onMinimize,
    onFull,
    onEnd,
    onPace,
    onDone,
    onSkip,
    onTimer,
    onCircuit,
    onFinishSession,
  }: {
    /** "Timer" / "Pacer" / "Resume" for an exercise with its own timer, else nothing. */
    timerLabel: (slot: ExerciseSlot) => string | null;
    /** "Start circuit" / "Resume circuit" for a circuit's member, else nothing. */
    circuitLabel: (slot: ExerciseSlot) => string | null;
    onMinimize: () => void;
    onFull: () => void;
    onEnd: () => void;
    onPace: () => void;
    onDone: (slot: ExerciseSlot) => void;
    onSkip: (slot: ExerciseSlot) => void;
    onTimer: (slot: ExerciseSlot) => void;
    onCircuit: (slot: ExerciseSlot) => void;
    onFinishSession: () => void;
  } = $props();

  const store = trainingState.sessionStore;
  const pace = $derived(store.pace);
  const progress = $derived(store.progress);
  const current = $derived(store.currentSlot);
  const pending = $derived(!!current && slotStatus(current) === 'pending');
  const name = (s: ExerciseSlot) => slotTypeName(s, trainingState.exerciseTypes);
  /** The next exercise still to do after this one, for the "Next" line. */
  /** The session as its items, as the list shows it: an exercise, or a circuit as one. */
  const items = $derived(workoutItems({ exercises: store.exercises, groups: store.workout?.groups }));
  const itemIndex = $derived(current ? items.findIndex((it) => (it.kind === 'slot' ? it.slot.id === current.id : it.members.some((m) => m.slot.id === current.id))) : -1);
  /** The circuit the current exercise is in: it is shown as the circuit, like its card in the list. */
  const group = $derived.by(() => {
    const it = itemIndex >= 0 ? items[itemIndex] : undefined;
    return it?.kind === 'group' ? it : null;
  });
  const itemName = (i: number) => {
    const it = items[i];
    return it.kind === 'slot' ? name(it.slot) : it.group.name || 'Circuit';
  };
  /** The next item with something still to do. */
  const next = $derived.by(() => {
    for (let i = itemIndex + 1; i < items.length; i++) {
      const it = items[i];
      const pend = it.kind === 'slot' ? slotStatus(it.slot) === 'pending' : it.members.some((m) => slotStatus(m.slot) === 'pending');
      if (pend) return itemName(i);
    }
    return null;
  });
  const timer = $derived(current && pending ? timerLabel(current) : null);
  const circuit = $derived(current && pending ? circuitLabel(current) : null);
</script>

<Dialog name="session" label="Live session" style="container: mini / size;" class="mini safe-y bg-app-bg flex flex-col text-content">
  <header class="shrink-0 flex items-center gap-0.5 px-1 pt-1">
    <button onclick={onMinimize} class="btn-icon shrink-0" aria-label="Minimise session" title="Minimise — the session keeps running">
      <Icon icon="ic:baseline-keyboard-arrow-down" class="text-2xl" />
    </button>
    <button onclick={onPace} class="min-w-0 flex-1 min-h-11 px-1 rounded-control flex items-baseline gap-1.5 text-left hover:bg-surface-elevated/50" aria-label="Time against the plan: {formatClock(store.elapsedMs)} so far{pace && pace.pendingCount > 0 ? `, about ${formatMinutes(pace.remainingMin)} left` : ''}">
      <span class="text-title tabular-nums shrink-0 {store.isPaused ? 'text-warning' : ''}">{formatClock(store.elapsedMs)}</span>
      <span class="meta min-w-0 truncate text-caption text-content-subtle tabular-nums">
        {#if pace && pace.pendingCount > 0}~{formatMinutes(pace.remainingMin)} left{#if Math.round(pace.deltaMin) !== 0}{' '}<span class={pace.deltaMin > 0 ? 'text-warning' : 'text-success'}>{formatDelta(pace.deltaMin)}</span>{/if}{' · '}{/if}{progress.settled}/{progress.total}
      </span>
    </button>
    <button onclick={onFull} class="btn-icon shrink-0" aria-label="Full view" title="Full view: the list, editing, logging details">
      <Icon icon="ic:baseline-open-in-full" class="text-xl" />
    </button>
    <button onclick={onEnd} class="btn-quiet shrink-0 px-2.5 text-label font-bold text-danger" aria-label="End the session">End</button>
  </header>

  <div class="stage flex-1 min-h-0">
    <div class="info min-w-0 min-h-0 px-3">
      {#if store.isComplete}
        <p class="state text-success">All done</p>
        <p class="name">{progress.done} of {progress.total} done</p>
      {:else if current}
        <p class="state {store.isPaused ? 'text-warning' : 'text-content-subtle'}">
          {store.isPaused ? 'Paused' : `${itemIndex + 1} of ${items.length}`}
        </p>
        {#if group}
          <p class="name" title={group.group.name || 'Circuit'}><Icon icon="ic:baseline-repeat" class="inline-block align-[-0.1em] mr-1 text-[0.8em] text-primary" />{group.group.name || 'Circuit'}</p>
          <p class="summary text-content-subtle tabular-nums">{group.members.length} {group.members.length === 1 ? 'exercise' : 'exercises'} · {group.group.rounds} {group.group.rounds === 1 ? 'round' : 'rounds'}</p>
          <p class="next text-content-muted">{group.members.map((m) => name(m.slot)).join(' · ')}</p>
        {:else}
          <p class="name" title={name(current)}>{name(current)}</p>
          {#if slotSummary(current)}<p class="summary text-content-subtle tabular-nums">{slotSummary(current)}</p>{/if}
        {/if}
        {#if pending && !circuit && store.activeSlotId === current.id}
          <p class="clock tabular-nums flex items-center gap-1 {store.isPaused ? 'text-content-subtle' : 'text-primary'}" aria-label="Time on this exercise: {formatClock(store.slotElapsedMs(current.id))}" title="Time on this exercise">
            <Icon icon={store.isPaused ? 'ic:baseline-pause' : 'ic:baseline-timer'} class="text-[0.7em] shrink-0" />{formatClock(store.slotElapsedMs(current.id))}
          </p>
        {:else if pending && !circuit && !store.isPaused}
          <!-- Not started yet: the time is warm-up or changeover (Done credits the exercise with it, less a changeover). -->
          <p class="clock tabular-nums flex items-center gap-1 text-content-subtle" title="Not started yet">
            <span class="text-[0.6em] font-bold uppercase tracking-wide">{store.phase?.kind === 'warmup' ? 'Warm-up' : 'Changeover'}</span>{formatClock(store.phaseMs)}
          </p>
        {/if}
        {#if next}<p class="next text-content-subtle">Next: <span class="text-content-muted">{next}</span></p>{/if}
      {:else}
        <p class="name">Nothing in this session yet</p>
      {/if}
    </div>

    <div class="actions">
      {#if store.isComplete}
        <button onclick={() => store.togglePause()} class="act btn-secondary" aria-label={store.isPaused ? 'Resume session' : 'Take a break'}>
          <Icon icon={store.isPaused ? 'ic:baseline-play-arrow' : 'ic:baseline-free-breakfast'} class="text-2xl" /><span class="lbl">{store.isPaused ? 'Resume' : 'Break'}</span>
        </button>
        <button onclick={onFinishSession} class="act primary bg-success hover:bg-success-hover text-on-primary">
          <Icon icon="ic:baseline-arrow-forward" class="text-2xl" /><span class="lbl">Finish</span>
        </button>
      {:else if current && pending}
        <button onclick={() => store.togglePause()} class="act {store.isPaused ? 'bg-success text-on-primary' : 'btn-secondary'}" aria-label={store.isPaused ? 'Resume session' : 'Take a break'}>
          <Icon icon={store.isPaused ? 'ic:baseline-play-arrow' : 'ic:baseline-free-breakfast'} class="text-2xl" /><span class="lbl">{store.isPaused ? 'Resume' : 'Break'}</span>
        </button>
        <button onclick={() => onSkip(current)} class="act btn-secondary" aria-label="Skip {group ? (group.group.name || 'the circuit') : name(current)}">
          <Icon icon="ic:baseline-skip-next" class="text-2xl" /><span class="lbl">Skip</span>
        </button>
        {#if circuit}
          <button onclick={() => onCircuit(current)} class="act primary btn-primary" aria-label={circuit}>
            <Icon icon="ic:baseline-play-arrow" class="text-2xl" /><span class="lbl">{circuit}</span>
          </button>
        {:else}
          {#if timer}
            <button onclick={() => onTimer(current)} class="act btn-secondary" aria-label="{timer} for {name(current)}">
              <Icon icon="ic:baseline-timer" class="text-2xl" /><span class="lbl">{timer}</span>
            </button>
          {/if}
          <button onclick={() => onDone(current)} class="act primary btn-primary" aria-label="{name(current)} done as prescribed">
            <Icon icon="ic:baseline-check" class="text-2xl" /><span class="lbl">Done</span>
          </button>
        {/if}
      {:else}
        <button onclick={onFull} class="act primary btn-primary"><Icon icon="ic:baseline-open-in-full" class="text-2xl" /><span class="lbl">Full view</span></button>
      {/if}
    </div>
  </div>
</Dialog>

<style>
  /* The window (the Dialog, `container: mini / size`) is the container: what fits is decided by its shape and size. */
  .stage { display: flex; flex-direction: column; }
  .info { flex: 1; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; gap: 0.15rem; overflow: hidden; }
  .state { font-size: 0.75rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.12em; }
  .name { font-weight: 800; line-height: 1.15; font-size: clamp(1rem, 7.5cqmin, 2rem); display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; max-width: 100%; }
  .summary, .next { font-size: 0.8125rem; max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .clock { font-weight: 800; line-height: 1; font-size: clamp(1.25rem, 10cqmin, 3rem); margin-top: 0.25rem; }
  .actions { flex-shrink: 0; display: flex; gap: 0.375rem; padding: 0.375rem 0.5rem 0.5rem; }
  .act { flex: 1 1 0; min-width: 0; min-height: 3rem; border-radius: 1rem; display: flex; align-items: center; justify-content: center; gap: 0.375rem; font-weight: 700; font-size: 0.875rem; transition: transform 0.1s; }
  .act:active { transform: scale(0.97); }
  .act.primary { flex-grow: 1.6; }
  .lbl { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  /* Wide (a pop-up window, a landscape split half): the exercise on the left, the buttons in a 2-column grid beside it. */
  @container mini (min-aspect-ratio: 4/3) and (min-height: 170px) {
    .stage { flex-direction: row; align-items: stretch; }
    .actions { width: min(50%, 20rem); display: grid; grid-template-columns: 1fr 1fr; align-content: center; padding: 0.5rem; }
    .act { min-height: 3.25rem; }
    .act.primary { grid-column: 1 / -1; order: -1; min-height: 3.5rem; }
  }
  /* No room for words under 300 px wide (in the row of buttons) - the icons stay, the names are the buttons' labels. */
  @container mini (max-width: 330px) {
    .act:not(.primary) .lbl { display: none; }
  }
  @container mini (max-width: 260px) {
    .act.primary .lbl { display: none; }
  }
  @container mini (max-width: 230px) {
    .act .lbl { display: none; }
    .meta { display: none; }
  }
  /* Low: drop the extra lines first. */
  @container mini (max-height: 260px) {
    .next { display: none; }
  }
  @container mini (max-height: 200px) {
    .summary, .state { display: none; }
  }
</style>
