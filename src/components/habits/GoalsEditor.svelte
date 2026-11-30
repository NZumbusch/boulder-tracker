<script lang="ts">
  /**
   * Standing goals: where bodyweight should go and the daily habit targets,
   * for all the time ("Always") or for one phase type, which takes over while
   * a phase of it runs (e.g. Hypertrophy: +0.4 kg/week, 160 g protein). Empty
   * fields of a phase fall back to "Always".
   * Used by Settings → Habits & food → Goals and the Home card's pencil.
   */
  import { trainingState } from '../../lib/state.svelte';
  import type { GoalSet, WeightGoal } from '../../lib/types';
  import { GLOBAL_GOALS_ID, phaseGoalsId, cleanWeightGoal, resolveGoals } from '../../lib/habits/standingGoals';
  import { activeHabits, hasTarget } from '../../lib/habits/habits';
  import { displayWeight, toKg } from '../../lib/units';
  import { toast } from '../../lib/toast.svelte';
  import Segmented from '../ui/Segmented.svelte';

  /** "global" or a phase type's id. */
  let scope = $state<string>(GLOBAL_GOALS_ID);
  const phases = $derived(trainingState.phaseDefs.filter((p) => !p.archived));
  const setId = $derived(scope === GLOBAL_GOALS_ID ? GLOBAL_GOALS_ID : phaseGoalsId(scope));
  const existing = $derived(trainingState.goalSets.find((g) => g.id === setId));
  const isPhase = $derived(scope !== GLOBAL_GOALS_ID);
  /** What applies where this scope leaves a field empty. */
  const fallback = $derived(resolveGoals(trainingState.goalSets, undefined));
  const habits = $derived(activeHabits(trainingState.habitDefs).filter((h) => hasTarget(h.kind)));
  const unit = $derived(trainingState.units.weight);

  // --- The form, loaded from the scope's set ---
  let weightKind = $state<'none' | 'rate' | 'target'>('none');
  let rate = $state('');
  let targetW = $state('');
  let by = $state('');
  let targets = $state<Record<string, string>>({});
  let note = $state('');
  let error = $state('');
  const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

  $effect(() => {
    const g = existing;
    weightKind = g?.weight?.kind ?? 'none';
    rate = g?.weight?.kind === 'rate' ? String(round(displayWeight(g.weight.kgPerWeek, unit))) : '';
    targetW = g?.weight?.kind === 'target' ? String(round(displayWeight(g.weight.kg, unit), 1)) : '';
    by = g?.weight?.kind === 'target' ? (g.weight.by ?? '') : '';
    targets = Object.fromEntries(Object.entries(g?.habitTargets ?? {}).map(([k, v]) => [k, String(v)]));
    note = g?.note ?? '';
    error = '';
  });

  const RATE_CHIPS = $derived(unit === 'lb' ? [-1, -0.5, 0, 0.5, 1] : [-0.5, -0.25, 0, 0.25, 0.5]);

  async function save() {
    const set: GoalSet = { id: setId, ...(isPhase ? { phaseId: scope } : {}) };
    if (weightKind !== 'none') {
      const raw = weightKind === 'rate'
        ? { kind: 'rate', kgPerWeek: toKg(parseFloat(rate.replace(',', '.')), unit) }
        : { kind: 'target', kg: toKg(parseFloat(targetW.replace(',', '.')), unit), by: by || undefined };
      const w = cleanWeightGoal(raw);
      if ('error' in w) { error = w.error; return; }
      set.weight = w as WeightGoal;
    }
    const ht: Record<string, number> = {};
    for (const h of habits) {
      const t = (targets[h.id] ?? '').trim();
      if (!t) continue;
      const n = parseFloat(t.replace(',', '.'));
      if (!Number.isFinite(n) || n < 0) { error = `${h.name}: the target must be a number, 0 or more.`; return; }
      ht[h.id] = round(n);
    }
    if (Object.keys(ht).length) set.habitTargets = ht;
    if (note.trim()) set.note = note.trim().slice(0, 300);
    error = '';
    const empty = !set.weight && !set.habitTargets && !set.note;
    if (empty) await trainingState.deleteGoalSet(setId);
    else await trainingState.saveGoalSet(set);
    toast.show(empty ? 'Goals cleared' : 'Goals saved');
  }
  const scopeName = $derived(isPhase ? (phases.find((p) => p.id === scope)?.name ?? 'this phase') : 'all the time');
</script>

<div class="space-y-5">
  <div class="space-y-1.5">
    <label class="block space-y-1">
      <span class="text-label text-content-subtle ml-1">Goals for</span>
      <select bind:value={scope} class="field">
        <option value={GLOBAL_GOALS_ID}>Always</option>
        {#each phases as p (p.id)}
          <option value={p.id}>{p.name}{trainingState.goalSets.some((g) => g.id === phaseGoalsId(p.id)) ? ' ●' : ''}</option>
        {/each}
      </select>
    </label>
    <p class="text-caption text-content-subtle px-1">{#if isPhase}While a {scopeName} phase runs, what you set here replaces "Always"; what you leave empty stays as "Always" has it.{:else}Outside phases, and for whatever a phase's own goals leave empty. Pick a phase to give it goals of its own (● = has some).{/if}</p>
  </div>

  <form class="space-y-5" onsubmit={(e) => { e.preventDefault(); save(); }}>
    <section class="space-y-2">
      <h3 class="text-section uppercase text-content-muted px-1">Bodyweight</h3>
      <Segmented full variant="setting" label="Bodyweight goal" value={weightKind} onChange={(v) => (weightKind = v)}
        options={[{ value: 'none', label: isPhase ? 'As always' : 'None' }, { value: 'rate', label: 'Rate' }, { value: 'target', label: 'Reach' }]} />
      {#if weightKind === 'rate'}
        <label class="block space-y-1">
          <span class="text-label text-content-subtle ml-1">Change per week ({unit}; minus to lose)</span>
          <input type="text" inputmode="decimal" bind:value={rate} placeholder={unit === 'lb' ? '+0.5' : '+0.25'} class="field" />
        </label>
        <div class="flex flex-wrap gap-1.5">
          {#each RATE_CHIPS as c}
            <button type="button" class="chip min-h-9 tabular-nums {parseFloat(rate) === c ? 'ring-2 ring-primary/50' : ''}" onclick={() => (rate = String(c))}>{c === 0 ? 'Keep' : `${c > 0 ? '+' : '−'}${Math.abs(c)}`}</button>
          {/each}
        </div>
        <p class="text-caption text-content-subtle px-1">A slow gain (about +0.25 kg a week) keeps most of it muscle; faster adds more fat.</p>
      {:else if weightKind === 'target'}
        <div class="grid grid-cols-2 gap-2">
          <label class="block space-y-1 min-w-0">
            <span class="text-label text-content-subtle ml-1">Weight ({unit})</span>
            <input type="text" inputmode="decimal" bind:value={targetW} placeholder="72" class="field" />
          </label>
          <label class="block space-y-1 min-w-0">
            <span class="text-label text-content-subtle ml-1">By <span class="text-content-faint">(optional)</span></span>
            <input type="date" bind:value={by} min={trainingState.todayIso} class="field" />
          </label>
        </div>
      {:else if isPhase && fallback.weight}
        <p class="text-caption text-content-subtle px-1">"Always" applies.</p>
      {/if}
    </section>

    {#if habits.length}
      <section class="space-y-2">
        <h3 class="text-section uppercase text-content-muted px-1">Daily targets</h3>
        <p class="text-caption text-content-subtle px-1">Empty keeps the habit's own target{isPhase ? ' (or the one under "Always")' : ''}.</p>
        <div class="divide-y divide-border">
          {#each habits as h (h.id)}
            {@const base = isPhase ? (fallback.habitTargets[h.id] ?? h.target) : h.target}
            <label class="flex items-center justify-between gap-3 py-2">
              <span class="text-label text-content min-w-0 truncate">{h.name}{h.direction === 'atMost' ? ' (at most)' : ''}</span>
              <span class="flex items-center gap-2 shrink-0">
                <input type="text" inputmode="decimal" bind:value={targets[h.id]} placeholder={base !== undefined ? String(base) : '—'} class="field w-24 text-right" aria-label="{h.name} target" />
                <span class="text-caption text-content-subtle w-14 truncate">{h.unit ?? ''}</span>
              </span>
            </label>
          {/each}
        </div>
      </section>
    {/if}

    <section class="space-y-2">
      <h3 class="text-section uppercase text-content-muted px-1">Note</h3>
      <textarea bind:value={note} rows="2" maxlength="300" placeholder="Eat in a small surplus; protein at every meal" class="field resize-none" aria-label="Goal note"></textarea>
    </section>

    {#if error}<p class="text-caption text-danger px-1" role="alert">{error}</p>{/if}
    <div class="flex justify-end">
      <button type="submit" class="btn btn-primary">Save goals for {isPhase ? scopeName : 'Always'}</button>
    </div>
  </form>
</div>
