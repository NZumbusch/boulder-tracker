<script lang="ts">
  /**
   * Meal plans in words: for each kind of day (training, rest, trip) a few
   * named meals, for all the time or one phase type. No food database, no
   * numbers unless you write them. A trip day without its own plan uses the
   * training day's. The Nutrition coach can write these too.
   */
  import { trainingState } from '../../lib/state.svelte';
  import type { MealDayType, MealPlan } from '../../lib/types';
  import { GLOBAL_GOALS_ID, MEAL_DAY_TYPES, mealPlanId } from '../../lib/habits/standingGoals';
  import { toast } from '../../lib/toast.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import Icon from '@iconify/svelte';

  let scope = $state<string>(GLOBAL_GOALS_ID);
  let dayType = $state<MealDayType>('training');
  const phases = $derived(trainingState.phaseDefs.filter((p) => !p.archived));
  const phaseId = $derived(scope === GLOBAL_GOALS_ID ? undefined : scope);
  const id = $derived(mealPlanId(dayType, phaseId));
  const existing = $derived(trainingState.mealPlans.find((m) => m.id === id));

  const STARTER = ['Breakfast', 'Lunch', 'Dinner', 'Snacks'];
  let meals = $state<{ name: string; text: string }[]>([]);
  let note = $state('');
  $effect(() => {
    const m = existing;
    meals = m ? m.meals.map((x) => ({ ...x })) : STARTER.map((name) => ({ name, text: '' }));
    note = m?.note ?? '';
  });

  async function save() {
    const kept = meals.map((m) => ({ name: m.name.trim().slice(0, 30), text: m.text.trim().slice(0, 300) })).filter((m) => m.name && m.text);
    if (!kept.length && !note.trim()) {
      if (existing) { await trainingState.deleteMealPlan(id); toast.show('Meal plan removed'); }
      return;
    }
    const plan: MealPlan = { id, dayType, ...(phaseId ? { phaseId } : {}), meals: kept, ...(note.trim() ? { note: note.trim().slice(0, 300) } : {}) };
    await trainingState.saveMealPlan(plan);
    toast.show('Meal plan saved');
  }
  const hasPlan = (t: MealDayType) => trainingState.mealPlans.some((m) => m.id === mealPlanId(t, phaseId));
</script>

<div class="space-y-4">
  <label class="block space-y-1">
    <span class="text-label text-content-subtle ml-1">Plan for</span>
    <select bind:value={scope} class="field">
      <option value={GLOBAL_GOALS_ID}>Always</option>
      {#each phases as p (p.id)}
        <option value={p.id}>{p.name}{trainingState.mealPlans.some((m) => m.phaseId === p.id) ? ' ●' : ''}</option>
      {/each}
    </select>
  </label>
  <Segmented full label="Kind of day" value={dayType} onChange={(v) => (dayType = v)}
    options={MEAL_DAY_TYPES.map((t) => ({ value: t.id, label: `${t.label.replace(' day', '')}${hasPlan(t.id) ? ' ●' : ''}` }))} />
  {#if dayType === 'trip' && !existing}<p class="text-caption text-content-subtle px-1">Without a trip plan, trip days show the training day's.</p>{/if}

  <form class="space-y-3" onsubmit={(e) => { e.preventDefault(); save(); }}>
    {#each meals as m, i}
      <div class="rounded-card bg-surface-elevated/40 p-2 space-y-1">
        <div class="flex items-center gap-2">
          <input type="text" bind:value={m.name} maxlength="30" placeholder="Meal name" class="flex-1 min-w-0 bg-transparent text-label font-semibold text-content px-2 min-h-10 rounded-lg focus:outline-2 focus:outline-primary/50" aria-label="Meal name" />
          <button type="button" class="btn-icon" onclick={() => (meals = meals.filter((_, j) => j !== i))} aria-label="Remove {m.name || 'this meal'}">
            <Icon icon="ic:baseline-close" class="text-lg" />
          </button>
        </div>
        <textarea bind:value={m.text} rows="2" maxlength="300" placeholder="Oats with milk, banana, a scoop of whey" class="field resize-none !min-h-0 text-body" aria-label="{m.name || 'Meal'}: what to eat"></textarea>
      </div>
    {/each}
    <button type="button" class="btn btn-secondary w-full" onclick={() => (meals = [...meals, { name: '', text: '' }])}><Icon icon="ic:baseline-add" class="text-lg" /> Add a meal</button>
    <label class="block space-y-1">
      <span class="text-label text-content-subtle ml-1">Note</span>
      <textarea bind:value={note} rows="2" maxlength="300" placeholder="Carbs around the session; a shake within an hour after" class="field resize-none"></textarea>
    </label>
    <p class="text-caption text-content-subtle px-1">Meals left empty are not saved. The Home card shows the plan for the kind of day it is.</p>
    <div class="flex justify-end gap-2">
      {#if existing}<button type="button" class="btn btn-ghost text-danger mr-auto" onclick={async () => { await trainingState.deleteMealPlan(id); toast.show('Meal plan removed'); }}>Remove</button>{/if}
      <button type="submit" class="btn btn-primary">Save</button>
    </div>
  </form>
</div>
