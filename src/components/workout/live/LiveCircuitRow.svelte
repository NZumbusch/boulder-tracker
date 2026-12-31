<script lang="ts">
  /**
   * A circuit in the live session's list: one row (`LiveRowCard`, with the circuit's bar down its left edge) - its name,
   * what's in it and its time. Tap it for its exercises: plain rows inside the card (tap one for its details, a quiet
   * Skip and Finish; ↶ reopens a settled one). When it's its turn: Skip all · Start circuit. Running: the green ▶.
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

  type CircuitRowData = Extract<LiveRow, { kind: 'circuit' }>;
  let {
    row, here, detail, complete = false, breakNow = false, breakDue = false, membersOpen, memberShown, runIsThis, lockedMember,
    lastTime, onToggle, onStart, onSkipAll, onMember, onMemberReopen, onMemberSkip, onMemberFinish,
  }: {
    row: CircuitRowData;
    /** It holds the exercise in focus and isn't done: its turn. */
    here: boolean;
    /** "3 exercises · 2 rounds · ~12m left". */
    detail: string;
    complete?: boolean;
    breakNow?: boolean;
    breakDue?: boolean;
    membersOpen: boolean;
    memberShown: string | null;
    /** Its run is open (Resume instead of Start). */
    runIsThis: boolean;
    lockedMember: (slot: ExerciseSlot) => boolean;
    lastTime: (slot: ExerciseSlot) => LastTime | null;
    onToggle: () => void;
    onStart: () => void;
    onSkipAll: () => void;
    onMember: (slot: ExerciseSlot, index: number) => void;
    onMemberReopen: (slot: ExerciseSlot) => void;
    onMemberSkip: (slot: ExerciseSlot) => void;
    onMemberFinish: (slot: ExerciseSlot) => void;
  } = $props();

  const s = $derived(row.state);
  const pending = $derived(s !== 'done' && s !== 'skipped');
  const name = $derived(row.group.name || 'Circuit');
  const showButtons = $derived(here && pending && !complete && !breakNow);
  const names = $derived(row.members.map((m) => slotTypeName(m.slot, trainingState.exerciseTypes)).join(' · '));
  const quiet = 'btn shrink-0 py-3 bg-surface-elevated/50 hover:bg-surface-elevated text-content-subtle hover:text-content border border-border-strong/50 active:scale-[0.98]';
</script>

<LiveRowCard
  tone={s === 'waiting' && here ? 'next' : s}
  icon={s === 'running' ? 'ic:baseline-play-arrow' : s === 'done' ? 'ic:baseline-check' : s === 'skipped' ? 'ic:baseline-remove' : 'ic:baseline-repeat'}
  title={name}
  muted={!pending}
  accent
  open={membersOpen || showButtons}
  onTap={onToggle}
  label="{name}: {membersOpen ? 'hide' : 'show'} its exercises"
>
  {#snippet sub()}
    <span class="tabular-nums">{detail}</span>{#if !membersOpen}<span class="block truncate text-content-muted">{names}</span>{/if}
  {/snippet}
  {#snippet trailing()}
    {#if pending && !here && !complete}
      <!-- Out of order: start it from here too (the circuit whose turn it is has the full buttons). -->
      <button type="button" onclick={onStart} class="btn-icon shrink-0 text-primary" aria-label="{runIsThis ? 'Resume' : 'Start'} {name}" title={runIsThis ? 'Resume' : 'Start circuit'}>
        <Icon icon="ic:baseline-play-arrow" class="text-2xl" />
      </button>
    {/if}
    <Icon icon={membersOpen ? 'ic:baseline-expand-less' : 'ic:baseline-expand-more'} class="text-xl text-content-subtle shrink-0" aria-hidden="true" />
  {/snippet}
  {#snippet children()}
    {#if membersOpen}
      <ul class="-mt-1 border-t border-border/70 divide-y divide-border/70" aria-label="Exercises in {name}">
        {#each row.members as m (m.slot.id)}
          {@const mName = slotTypeName(m.slot, trainingState.exerciseTypes)}
          {@const settled = m.state === 'done' || m.state === 'skipped'}
          {@const shown = memberShown === m.slot.id}
          <li>
            <div class="flex items-center gap-1">
              <button type="button" onclick={() => onMember(m.slot, m.index)} class="min-w-0 flex-1 min-h-11 py-1.5 flex items-center gap-2.5 text-left" aria-expanded={shown} aria-label="{mName}: {shown ? 'hide' : 'show'} details">
                <span class="shrink-0 w-6 h-6 rounded-full grid place-items-center text-caption font-bold {m.state === 'done' ? 'bg-success/15 text-success' : m.state === 'running' ? 'bg-success text-on-primary' : 'bg-surface-elevated text-content-subtle'}" aria-hidden="true">
                  {#if m.state === 'done'}<Icon icon="ic:baseline-check" class="text-sm" />{:else if m.state === 'skipped'}<Icon icon="ic:baseline-remove" class="text-sm" />{:else if m.state === 'running'}<Icon icon="ic:baseline-play-arrow" class="text-sm" />{:else}{m.number}{/if}
                </span>
                <span class="min-w-0 flex-1">
                  <span class="block text-label font-semibold truncate {settled ? 'text-content-muted' : 'text-content'}">{mName}</span>
                  <span class="block text-caption text-content-subtle truncate">{m.state === 'skipped' ? 'Skipped' : slotSummary(m.slot) || '—'}</span>
                </span>
                <Icon icon={shown ? 'ic:baseline-expand-less' : 'ic:baseline-expand-more'} class="text-base text-content-subtle shrink-0" />
              </button>
              {#if settled}
                <button type="button" onclick={() => onMemberReopen(m.slot)} disabled={lockedMember(m.slot)} class="btn-icon shrink-0 hover:text-primary disabled:opacity-40" aria-label="Reopen {mName}" title="Reopen - correct what you logged">
                  <Icon icon="ic:baseline-undo" class="text-lg" />
                </button>
              {/if}
            </div>
            {#if shown}
              <div class="pb-3 space-y-2">
                <ExerciseDetails slot={m.slot} showHowTo lastTime={lastTime(m.slot)} />
                {#if !settled && !complete}
                  <div class="flex justify-end gap-1">
                    <button type="button" onclick={() => onMemberSkip(m.slot)} disabled={lockedMember(m.slot)} class="btn-quiet px-3 text-label font-bold text-content-subtle hover:text-content disabled:opacity-40">Skip</button>
                    <button type="button" onclick={() => onMemberFinish(m.slot)} disabled={lockedMember(m.slot)} class="btn-quiet px-3 text-label font-bold text-primary disabled:opacity-40 gap-1"><Icon icon="ic:baseline-check" class="text-base" /> Finish</button>
                  </div>
                {/if}
              </div>
            {/if}
          </li>
        {/each}
      </ul>
    {/if}
    {#if showButtons}
      <div class="flex gap-2">
        <button type="button" onclick={onSkipAll} disabled={runIsThis} class={quiet} aria-label="Skip the whole circuit">Skip all</button>
        <button type="button" onclick={onStart} class="{breakDue ? `${quiet} text-content flex-1 min-w-0` : 'btn btn-primary flex-1 min-w-0 py-3 active:scale-[0.98]'}">
          <Icon icon="ic:baseline-play-arrow" class="text-lg" /> {runIsThis ? 'Resume circuit' : 'Start circuit'}
        </button>
      </div>
    {/if}
  {/snippet}
</LiveRowCard>
