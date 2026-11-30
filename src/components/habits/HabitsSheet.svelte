<script lang="ts">
  /** The Home Habits card's pencil: habits, goals and meal plans in one sheet (the same editors as Settings → Habits & food). */
  import Sheet from '../ui/Sheet.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import HabitsEditor from './HabitsEditor.svelte';
  import GoalsEditor from './GoalsEditor.svelte';
  import MealPlanEditor from './MealPlanEditor.svelte';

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
  </div>
</Sheet>
