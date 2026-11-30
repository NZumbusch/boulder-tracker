<script lang="ts">
  /** The Home Habits card's pencil: habits, goals and meal plans in one sheet (the same editors as Settings → Habits & food). */
  import Sheet from '../ui/Sheet.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import HabitsEditor from './HabitsEditor.svelte';
  import GoalsEditor from './GoalsEditor.svelte';
  import MealPlanEditor from './MealPlanEditor.svelte';
  import NutritionCoachButton from './NutritionCoachButton.svelte';

  let { onClose, initialTab = 'habits' }: { onClose: () => void; initialTab?: 'habits' | 'goals' | 'meals' } = $props();
  // svelte-ignore state_referenced_locally
  let tab = $state(initialTab);
</script>

<Sheet title="Habits & food" {onClose}>
  <div class="space-y-4">
    <Segmented full label="Edit" value={tab} onChange={(v) => (tab = v)}
      options={[{ value: 'habits', label: 'Habits' }, { value: 'goals', label: 'Goals' }, { value: 'meals', label: 'Meal plans' }]} />
    {#if tab === 'habits'}<HabitsEditor />
    {:else if tab === 'goals'}<GoalsEditor />
    {:else}<MealPlanEditor />{/if}
    <div class="pt-2 border-t border-border space-y-1.5">
      <NutritionCoachButton />
      <p class="text-caption text-content-subtle px-1">The AI suggests habits, goals and meal plans from your weight trend, what you logged and your phases; you tick what to keep.</p>
    </div>
  </div>
</Sheet>
