<script lang="ts">
  /**
   * The paused session's break: how long it has run (a planned one counts
   * down and says when it is over), why - one tap - and a note, and for a
   * food break what today's meal plan has for in between. Resuming asks for
   * the reason when none is picked (the footer's Resume, `BreakReasonSheet`).
   */
  import { trainingState } from '../../lib/state.svelte';
  import { BREAK_REASONS, plannedBreaksOf, plannedBreakLabel } from '../../lib/session/breaks';
  import { formatClock } from '../../lib/session/formatSession';
  import { mealPlanFor } from '../../lib/habits/standingGoals';
  import type { BreakReason } from '../../lib/types';
  import Icon from '@iconify/svelte';

  let { onResume }: { onResume: () => void } = $props();

  const store = trainingState.sessionStore;
  const open = $derived(store.openBreak);
  const planned = $derived(open?.plannedId && store.session ? plannedBreaksOf(store.session.workout).find((b) => b.id === open.plannedId) : undefined);
  const ms = $derived(store.breakMs);
  const leftMs = $derived(planned ? planned.minutes * 60_000 - ms : 0);
  const over = $derived(!!planned && leftMs < 0);

  let note = $state(untrackNote());
  function untrackNote() { return trainingState.sessionStore.openBreak?.note ?? ''; }
  function saveNote() { if ((open?.note ?? '') !== note.trim()) store.describeBreak({ note }); }
  function pick(r: BreakReason) { store.describeBreak({ reason: open?.reason === r ? undefined : r }); }

  /** What today's meal plan has for in between, for a food break: a snack, else the first meal. */
  const snack = $derived.by(() => {
    if (open?.reason !== 'food') return null;
    const goals = trainingState.goalsOn(trainingState.todayIso);
    const plan = mealPlanFor(trainingState.mealPlans, 'training', goals.phaseId);
    if (!plan?.meals.length) return null;
    return plan.meals.find((m) => /snack|between|during|session/i.test(m.name)) ?? null;
  });
</script>

{#if open}
  <!-- Blue while the break is on time (what is going on now); orange only once a planned one runs over (too long). -->
  <section class="rounded-card border {over ? 'border-warning/40 bg-warning/5' : 'border-primary/30 bg-primary/5'} p-4 space-y-3" aria-label="Break">
    <div class="flex items-start justify-between gap-3">
      <div class="min-w-0">
        <p class="text-caption uppercase tracking-wide {over ? 'text-warning' : 'text-primary'} font-bold">{planned ? plannedBreakLabel(planned) : 'Break'}</p>
        {#if planned?.note}<p class="text-body text-content mt-0.5">{planned.note}</p>{/if}
      </div>
      <div class="text-right shrink-0" aria-live="off">
        <span class="text-metric tabular-nums {over ? 'text-warning' : 'text-content'}">{planned ? formatClock(Math.abs(leftMs)) : formatClock(ms)}</span>
        <span class="block text-caption text-content-subtle">{planned ? (over ? 'over' : 'left') : 'so far'}</span>
      </div>
    </div>
    {#if planned}
      <div class="h-1.5 bg-surface-elevated rounded-control overflow-hidden" aria-hidden="true">
        <div class="h-full rounded-control {over ? 'bg-warning' : 'bg-primary'}" style="width: {Math.min(100, (ms / (planned.minutes * 60_000)) * 100)}%"></div>
      </div>
      {#if over}<p class="text-label text-warning" role="status">Time to go on.</p>{/if}
    {/if}

    <div class="space-y-1.5">
      <p class="text-label text-content-subtle">Why the break?</p>
      <div class="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Reason for the break">
        {#each BREAK_REASONS as r (r.id)}
          <button type="button" role="radio" aria-checked={open.reason === r.id} onclick={() => pick(r.id)}
            class="inline-flex items-center gap-1.5 min-h-10 px-3 rounded-full text-label transition-colors {open.reason === r.id ? 'bg-primary text-on-primary' : 'bg-surface-elevated/70 text-content-muted hover:text-content'}">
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
    <button type="button" class="btn btn-primary w-full" onclick={() => { saveNote(); onResume(); }}>
      <Icon icon="ic:baseline-play-arrow" class="text-xl" /> Back to it
    </button>
  </section>
{/if}
