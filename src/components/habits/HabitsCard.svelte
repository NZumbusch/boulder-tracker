<script lang="ts">
  /**
   * Home's Habits card: today's habits as small chips, grouped, with "n of m"
   * and a thin bar; a yes/no is one tap, a counter, amount or 1-5 opens a small
   * editor right under its group. Below: the day's food note, the meal plan
   * for this kind of day and, with a weight goal, how the trend stands.
   * Steps back up to a week to fill in a day that was missed.
   */
  import { trainingState } from '../../lib/state.svelte';
  import type { HabitDef } from '../../lib/types';
  import { groupHabits, valuesOnDay, isDone, progress, dayScore, valueText, tapValue, activeHabits, SCALE_MAX } from '../../lib/habits/habits';
  import { targetUnder, mealPlanFor, MEAL_DAY_TYPES, weightGoalReading, weightGoalText, WEIGHT_STATUS_WORDS } from '../../lib/habits/standingGoals';
  import { HABIT_PRESETS } from '../../lib/habits/presets';
  import { shiftIso, mealDayTypeOn } from '../../lib/habits/days';
  import { weightTrend, weightRate, pointsInWindow } from '../../lib/analytics/weightTrend';
  import { loggedMetrics } from '../../lib/analytics/metricValues';
  import { BODYWEIGHT_METRIC_ID } from '../../lib/constants';
  import { toUtcDayIndex, weekIdOfIso } from '../../lib/dateUtils';
  import { displayWeight, formatWeight } from '../../lib/units';
  import { generateId } from '../../lib/utils';
  import SectionHeader from '../dashboard/home/SectionHeader.svelte';
  import HabitsSheet from './HabitsSheet.svelte';
  import Icon from '@iconify/svelte';
  import { formatDay } from '../../lib/format';

  /** How far back the card can step: a week. */
  const MAX_BACK = 6;
  let back = $state(0);
  const today = $derived(trainingState.todayIso);
  const date = $derived(shiftIso(today, -back));
  const dayLabel = $derived(back === 0 ? 'Today' : back === 1 ? 'Yesterday' : formatDay(date));

  const habits = $derived(activeHabits(trainingState.habitDefs));
  const groups = $derived(groupHabits(trainingState.habitDefs));
  const values = $derived(valuesOnDay(trainingState.habitEntries, date));
  const goals = $derived(trainingState.goalsOn(date));
  const targetOf = (d: HabitDef) => targetUnder(goals, d);
  const score = $derived(dayScore(trainingState.habitDefs, values, targetOf));

  // --- The inline editor of one counter, amount or scale ---
  let openId = $state<string | null>(null);
  let draft = $state('');
  const openHabit = $derived(habits.find((h) => h.id === openId));
  $effect(() => { void date; openId = null; });

  async function set(h: HabitDef, value: number | undefined) {
    await trainingState.setHabitValue(h.id, date, value);
  }
  function tap(h: HabitDef) {
    if (h.kind === 'check') return set(h, tapValue(h, values.get(h.id)));
    if (openId === h.id) { openId = null; return; }
    openId = h.id;
    const v = values.get(h.id);
    draft = v === undefined ? '' : String(v);
  }
  async function saveAmount(h: HabitDef) {
    const typed = parseFloat(draft.replace(',', '.'));
    await set(h, Number.isFinite(typed) && typed >= 0 ? Math.round(typed * 10) / 10 : undefined);
    openId = null;
  }
  async function step(h: HabitDef, by: number) {
    const next = Math.max(0, (values.get(h.id) ?? 0) + by);
    await set(h, next === 0 && h.direction !== 'atMost' ? undefined : next);
  }

  // --- Starters (no habits yet) ---
  async function addPreset(p: (typeof HABIT_PRESETS)[number]) {
    const defs = trainingState.habitDefs;
    if (defs.some((d) => d.name.toLowerCase() === p.name.toLowerCase() && !d.archived)) return;
    await trainingState.saveHabitDefs([...defs, { ...p, id: generateId(), order: defs.length }]);
  }
  let editing = $state(false);

  // --- Food ---
  const foodNote = $derived(trainingState.foodNotes.find((n) => n.id === date)?.text ?? '');
  let foodOpen = $state(false);
  let foodDraft = $state('');
  function openFood() { foodDraft = foodNote; foodOpen = true; }
  async function saveFood() { await trainingState.saveFoodNote(date, foodDraft); foodOpen = false; }
  const dayType = $derived(mealDayTypeOn(date, trainingState.getWorkoutsForWeek(weekIdOfIso(date)), trainingState.goals));
  const mealPlan = $derived(mealPlanFor(trainingState.mealPlans, dayType, goals.phaseId));
  let planOpen = $state(false);
  const dayTypeLabel = $derived(MEAL_DAY_TYPES.find((t) => t.id === dayType)!.label);

  // --- Weight goal: the 4-week trend against it ---
  const unit = $derived(trainingState.units.weight);
  const weightLine = $derived.by(() => {
    if (!goals.weight) return null;
    const readings = loggedMetrics(trainingState.dailyMetrics).filter((m) => m.metricId === BODYWEIGHT_METRIC_ID);
    const trend = weightTrend(readings);
    const r = weightRate(pointsInWindow(trend, toUtcDayIndex(today), 28));
    const latest = trend.at(-1)?.trend;
    const reading = weightGoalReading(goals.weight, r.ok ? r.kgPerWeek : undefined, latest, today);
    const rate = (kg: number) => { const v = Math.round(displayWeight(kg, unit) * 100) / 100; return `${v > 0 ? '+' : v < 0 ? '−' : '±'}${Math.abs(v)} ${unit}`; };
    const goalText = weightGoalText(goals.weight, (kg) => formatWeight(kg, unit), rate, (d) => formatDay(d));
    const now = r.ok ? `${rate(r.kgPerWeek)}/week` : null;
    return { status: reading.status, text: `${now ? `${now} · ` : ''}${WEIGHT_STATUS_WORDS[reading.status]}`, goalText, weeksToGo: reading.weeksToGo };
  });
  const show = $derived({
    food: trainingState.homeDetails['habits.food'],
    mealPlan: trainingState.homeDetails['habits.mealPlan'],
    weight: trainingState.homeDetails['habits.weight'],
  });
  const STATUS_TONE: Record<string, string> = { onTrack: 'text-status-good', reached: 'text-status-good', slow: 'text-status-caution', fast: 'text-status-caution', wrongWay: 'text-status-risk', unknown: 'text-content-subtle' };
</script>

<div class="card space-y-3">
  <SectionHeader label="Habits" subtitle={habits.length ? `${back ? `${dayLabel}: ` : ''}${score.done} of ${score.total} done` : 'What you do each day, at a tap'}>
    {#snippet action()}
      {#if habits.length}
        <div class="flex items-center -my-2">
          <button type="button" class="btn-icon disabled:opacity-30" disabled={back >= MAX_BACK} onclick={() => back++} aria-label="The day before">
            <Icon icon="ic:baseline-chevron-left" class="text-xl" />
          </button>
          <button type="button" class="btn-icon disabled:opacity-30" disabled={back === 0} onclick={() => back--} aria-label="The day after">
            <Icon icon="ic:baseline-chevron-right" class="text-xl" />
          </button>
          <button type="button" class="btn-icon" onclick={() => (editing = true)} aria-label="Edit habits and goals">
            <Icon icon="ic:baseline-edit" class="text-lg" />
          </button>
        </div>
      {/if}
    {/snippet}
  </SectionHeader>

  {#if habits.length === 0}
    <div class="space-y-3">
      <p class="text-body text-content-muted">Tick off creatine, count water, note your protein - pick a starter or make your own.</p>
      <div class="flex flex-wrap gap-2">
        {#each HABIT_PRESETS as p (p.name)}
          <button type="button" class="chip min-h-10" onclick={() => addPreset(p)}>
            <Icon icon="ic:baseline-add" class="text-base text-primary" /> {p.name}
          </button>
        {/each}
      </div>
      <div class="flex items-center gap-2">
        <button type="button" class="btn btn-secondary" onclick={() => (editing = true)}>Set up habits</button>
        <button type="button" class="btn btn-ghost text-content-subtle" onclick={() => trainingState.setHomeSectionVisible('habits', false)}>Hide habits</button>
      </div>
    </div>
  {:else}
    <div class="h-1 rounded-full bg-surface-elevated overflow-hidden" aria-hidden="true">
      <div class="h-full bg-primary rounded-full transition-[width] duration-300" style="width: {score.total ? (score.done / score.total) * 100 : 0}%"></div>
    </div>

    <div class="space-y-3">
      {#each groups as g (g.group)}
        <div class="space-y-1.5">
          {#if groups.length > 1}<h4 class="text-caption uppercase tracking-wide text-content-subtle px-0.5">{g.group}</h4>{/if}
          <div class="flex flex-wrap gap-1.5">
            {#each g.habits as h (h.id)}
              {@const v = values.get(h.id)}
              {@const done = isDone(h, v, targetOf(h))}
              {@const p = progress(h, v, targetOf(h))}
              <button
                type="button"
                onclick={() => tap(h)}
                aria-pressed={h.kind === 'check' ? !!done : undefined}
                aria-expanded={h.kind !== 'check' ? openId === h.id : undefined}
                aria-label="{h.name}: {valueText(h, v, targetOf(h))}{h.kind === 'check' ? '' : '. Tap to change'}"
                class="relative overflow-hidden inline-flex items-center gap-1.5 min-h-10 pl-2.5 pr-3 rounded-full text-label transition-colors
                  {done ? 'bg-primary/15 text-content' : 'bg-surface-elevated/60 text-content-muted hover:text-content'}
                  {openId === h.id ? 'ring-2 ring-primary/50' : ''}"
              >
                {#if h.kind !== 'check' && h.kind !== 'scale' && !done && p > 0}
                  <span class="absolute inset-y-0 left-0 bg-primary/10" style="width: {p * 100}%" aria-hidden="true"></span>
                {/if}
                <span class="relative grid place-items-center w-5 h-5 rounded-full shrink-0 {done ? 'bg-primary text-on-primary' : 'border border-content-subtle/50'}" aria-hidden="true">
                  {#if done}<Icon icon="ic:baseline-check" class="text-sm" />
                  {:else if h.kind === 'scale' && v}<span class="text-[0.65rem] font-semibold text-content">{v}</span>{/if}
                </span>
                <span class="relative">{h.name}</span>
                {#if h.kind === 'count' || h.kind === 'amount'}
                  <span class="relative text-caption tabular-nums text-content-subtle">{v === undefined && !targetOf(h) ? '' : valueText(h, v, targetOf(h)).replace(` ${h.unit ?? ''}`, '')}</span>
                {/if}
              </button>
            {/each}
            {#if g === groups[groups.length - 1]}
              <button type="button" onclick={() => (editing = true)} aria-label="Add or edit habits" class="inline-flex items-center justify-center min-h-10 min-w-10 rounded-full text-content-subtle border border-dashed border-content-subtle/40 hover:text-content transition-colors">
                <Icon icon="ic:baseline-add" class="text-lg" />
              </button>
            {/if}
          </div>

          {#if openHabit && g.habits.some((h) => h.id === openHabit.id)}
            {@const h = openHabit}
            {@const v = values.get(h.id)}
            <div class="rounded-card bg-surface-elevated/40 p-3 space-y-2" role="group" aria-label="{h.name} on {dayLabel}">
              {#if h.kind === 'count'}
                <div class="flex items-center justify-between gap-3">
                  <button type="button" class="btn-icon bg-surface-elevated" onclick={() => step(h, -1)} disabled={!v} aria-label="One less">
                    <Icon icon="ic:baseline-remove" class="text-xl" />
                  </button>
                  <span class="text-title tabular-nums" aria-live="polite">{valueText(h, v, targetOf(h))}</span>
                  <button type="button" class="btn-icon bg-primary text-on-primary" onclick={() => step(h, 1)} aria-label="One more">
                    <Icon icon="ic:baseline-add" class="text-xl" />
                  </button>
                </div>
              {:else if h.kind === 'amount'}
                <form class="flex items-center gap-2" onsubmit={(e) => { e.preventDefault(); saveAmount(h); }}>
                  <label class="flex-1 min-w-0">
                    <span class="sr-only">{h.name}{h.unit ? ` in ${h.unit}` : ''}</span>
                    <!-- svelte-ignore a11y_autofocus -->
                    <input type="text" inputmode="decimal" enterkeyhint="done" autofocus bind:value={draft} placeholder={targetOf(h) ? `Target ${targetOf(h)}` : '0'} class="field" />
                  </label>
                  {#if h.unit}<span class="text-label text-content-subtle">{h.unit}</span>{/if}
                  <button type="submit" class="btn btn-primary">Save</button>
                </form>
                {#if targetOf(h)}
                  <button type="button" class="text-caption text-primary min-h-8" onclick={() => { draft = String(targetOf(h)); saveAmount(h); }}>Hit the target ({targetOf(h)}{h.unit ? ` ${h.unit}` : ''})</button>
                {/if}
              {:else if h.kind === 'scale'}
                <div class="flex items-center justify-between gap-1" role="radiogroup" aria-label={h.name}>
                  {#each Array.from({ length: SCALE_MAX }, (_, i) => i + 1) as n}
                    <button type="button" role="radio" aria-checked={v === n} onclick={async () => { await set(h, v === n ? undefined : n); openId = null; }}
                      class="flex-1 min-h-11 rounded-full text-label tabular-nums transition-colors {v !== undefined && n <= v ? 'bg-primary text-on-primary' : 'bg-surface-elevated text-content-muted'}">{n}</button>
                  {/each}
                </div>
                <p class="text-caption text-content-subtle px-0.5">1 = low, {SCALE_MAX} = high. Tap the chosen one again to clear it.</p>
              {/if}
              <div class="flex justify-end gap-2">
                {#if v !== undefined}<button type="button" class="btn btn-ghost text-content-subtle" onclick={async () => { await set(h, undefined); openId = null; }}>Clear</button>{/if}
                <button type="button" class="btn btn-ghost" onclick={() => (openId = null)}>Close</button>
              </div>
            </div>
          {/if}
        </div>
      {/each}
    </div>
  {/if}

  <!-- Food: the day's note and the plan for this kind of day -->
  {#if show.food || (show.mealPlan && mealPlan?.meals.length) || (show.weight && weightLine) || goals.note}
  <div class="pt-2 border-t border-border space-y-2">
    {#if show.food && foodOpen}
      <form class="space-y-2" onsubmit={(e) => { e.preventDefault(); saveFood(); }}>
        <label class="block space-y-1">
          <span class="text-label text-content-subtle ml-1">What you ate · {dayLabel}</span>
          <!-- svelte-ignore a11y_autofocus -->
          <textarea bind:value={foodDraft} autofocus rows="3" maxlength="600" placeholder="Oats and a shake, chicken rice, pasta..." class="field resize-none"></textarea>
        </label>
        <div class="flex justify-end gap-2">
          <button type="button" class="btn btn-ghost" onclick={() => (foodOpen = false)}>Cancel</button>
          <button type="submit" class="btn btn-primary">Save</button>
        </div>
      </form>
    {:else if show.food}
      <button type="button" class="w-full flex items-start gap-2.5 text-left min-h-10 py-1" onclick={openFood}>
        <Icon icon="ic:baseline-restaurant" class="text-lg text-content-subtle mt-0.5 shrink-0" />
        <span class="flex-1 min-w-0 text-body {foodNote ? 'text-content line-clamp-2' : 'text-content-subtle'}">{foodNote || `What did you eat ${back === 0 ? 'today' : 'that day'}?`}</span>
        <Icon icon="ic:baseline-edit" class="text-base text-content-subtle mt-1 shrink-0" />
      </button>
    {/if}

    {#if show.mealPlan && mealPlan && mealPlan.meals.length}
      <button type="button" class="w-full flex items-center gap-2.5 text-left min-h-10" aria-expanded={planOpen} onclick={() => (planOpen = !planOpen)}>
        <Icon icon="ic:baseline-restaurant-menu" class="text-lg text-content-subtle shrink-0" />
        <span class="flex-1 text-label text-content-muted">Meal plan · {dayTypeLabel}</span>
        <Icon icon={planOpen ? 'ic:baseline-expand-less' : 'ic:baseline-expand-more'} class="text-xl text-content-subtle" />
      </button>
      {#if planOpen}
        <dl class="pl-8 space-y-1.5">
          {#each mealPlan.meals as m}
            <div><dt class="text-caption uppercase tracking-wide text-content-subtle">{m.name}</dt><dd class="text-body text-content">{m.text}</dd></div>
          {/each}
          {#if mealPlan.note}<p class="text-caption text-content-muted">{mealPlan.note}</p>{/if}
        </dl>
      {/if}
    {/if}

    {#if show.weight && weightLine}
      <div class="flex items-center gap-2.5 min-h-10">
        <Icon icon="ic:baseline-monitor-weight" class="text-lg text-content-subtle shrink-0" />
        <p class="flex-1 text-label text-content-muted">
          Weight <span class={STATUS_TONE[weightLine.status]}>{weightLine.text}</span>
          <span class="text-content-subtle"> · goal {weightLine.goalText}{weightLine.weeksToGo ? `, ~${weightLine.weeksToGo} weeks to go` : ''}</span>
        </p>
      </div>
    {/if}
    {#if goals.note}
      <p class="text-caption text-content-subtle pl-8">{goals.note}</p>
    {/if}
  </div>
  {/if}
</div>

{#if editing}
  <HabitsSheet onClose={() => (editing = false)} />
{/if}
