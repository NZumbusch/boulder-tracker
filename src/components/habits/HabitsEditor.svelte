<script lang="ts">
  /**
   * The habit list: drag to reorder, tap a row to edit it in place. The form
   * shows only what the chosen type needs - a yes/no is a name; a counter or
   * an amount adds a target and a unit (and whether the target is a cap); a
   * 1-5 needs nothing more. A habit with entries is archived, never deleted;
   * archived ones wait at the bottom to come back.
   * Used by Settings → Habits & food → Habits and by the Home card's pencil.
   */
  import { trainingState } from '../../lib/state.svelte';
  import type { HabitDef, HabitKind } from '../../lib/types';
  import { HABIT_KINDS, activeHabits, cleanHabit, habitGroups, hasTarget, sameHabitName, MAX_HABITS } from '../../lib/habits/habits';
  import { HABIT_PRESETS } from '../../lib/habits/presets';
  import { generateId, showConfirm } from '../../lib/utils';
  import { motionMs } from '../../lib/motion';
  import { dragHandleZone, dragHandle, type DndEvent } from 'svelte-dnd-action';
  import Segmented from '../ui/Segmented.svelte';
  import Icon from '@iconify/svelte';

  const all = $derived(trainingState.habitDefs);
  let items = $state<HabitDef[]>([]);
  $effect(() => { items = activeHabits(trainingState.habitDefs); });
  const archived = $derived(all.filter((d) => d.archived));
  const groups = $derived(habitGroups(all));

  function summary(d: HabitDef): string {
    const kind = HABIT_KINDS.find((k) => k.kind === d.kind)!.label;
    if (!hasTarget(d.kind)) return d.group ? `${kind} · ${d.group}` : kind;
    const t = d.target !== undefined ? `${d.direction === 'atMost' ? 'at most' : 'target'} ${d.target}${d.unit ? ` ${d.unit}` : ''}` : d.unit ?? '';
    return [kind, t, d.group].filter(Boolean).join(' · ');
  }

  async function saveAll(next: HabitDef[]) {
    await trainingState.saveHabitDefs(next.map((d, i) => (d.archived ? d : { ...d, order: i })));
  }
  function onConsider(e: CustomEvent<DndEvent<HabitDef>>) { items = e.detail.items; }
  async function onFinalize(e: CustomEvent<DndEvent<HabitDef>>) {
    items = e.detail.items;
    await saveAll([...items, ...archived]);
  }

  // --- The form (a new habit or the one being edited) ---
  let editingId = $state<string | null>(null);
  let name = $state('');
  let kind = $state<HabitKind>('check');
  let unit = $state('');
  let target = $state('');
  let cap = $state(false);
  let group = $state('');
  let error = $state('');
  const isNew = $derived(editingId === 'new');

  function startNew() { editingId = 'new'; name = ''; kind = 'check'; unit = ''; target = ''; cap = false; group = ''; error = ''; }
  function startEdit(d: HabitDef) {
    editingId = d.id; name = d.name; kind = d.kind; unit = d.unit ?? ''; target = d.target === undefined ? '' : String(d.target);
    cap = d.direction === 'atMost'; group = d.group ?? ''; error = '';
  }
  function cancel() { editingId = null; error = ''; }

  async function save() {
    const id = isNew ? generateId() : editingId!;
    const t = target.trim() === '' ? undefined : parseFloat(target.replace(',', '.'));
    if (t !== undefined && !Number.isFinite(t)) { error = 'The target must be a number.'; return; }
    const r = cleanHabit({ id, name, kind, unit, target: t, direction: cap ? 'atMost' : undefined, group }, items.length);
    if ('error' in r) { error = r.error; return; }
    const clash = all.find((d) => d.id !== id && !d.archived && sameHabitName(d.name, r.name));
    if (clash) { error = `There is a habit called ${clash.name} already.`; return; }
    if (isNew && items.length >= MAX_HABITS) { error = `Up to ${MAX_HABITS} habits - archive one first.`; return; }
    const next = isNew ? [...items, r, ...archived] : all.map((d) => (d.id === id ? { ...r, order: d.order, ...(d.archived ? { archived: true } : {}) } : d));
    await saveAll(isNew ? next : [...activeHabits(next), ...next.filter((d) => d.archived)]);
    editingId = null;
  }

  async function archive(d: HabitDef) {
    const used = trainingState.habitEntries.some((e) => e.habitId === d.id);
    if (!used) {
      if (!(await showConfirm(`Delete ${d.name}?`, 'It has no entries yet, so nothing is lost.', { ok: 'Delete' }))) return;
      await saveAll(all.filter((x) => x.id !== d.id));
    } else {
      await saveAll([...items.filter((x) => x.id !== d.id), ...archived, { ...d, archived: true }]);
    }
    editingId = null;
  }
  async function restore(d: HabitDef) {
    await saveAll([...items, { ...d, archived: undefined }, ...archived.filter((x) => x.id !== d.id)]);
  }
  async function addPreset(p: (typeof HABIT_PRESETS)[number]) {
    const old = archived.find((d) => sameHabitName(d.name, p.name));
    if (old) return restore(old);
    await saveAll([...items, { ...p, id: generateId(), order: items.length }, ...archived]);
  }
  const unusedPresets = $derived(HABIT_PRESETS.filter((p) => !items.some((d) => sameHabitName(d.name, p.name))));
</script>

{#snippet form()}
  <form class="space-y-3 py-3" onsubmit={(e) => { e.preventDefault(); save(); }}>
    <label class="block space-y-1">
      <span class="text-label text-content-subtle ml-1">Name</span>
      <!-- svelte-ignore a11y_autofocus -->
      <input type="text" bind:value={name} maxlength="40" autofocus={isNew} placeholder="Creatine, protein, water..." class="field" oninput={() => (error = '')} />
    </label>
    <div class="space-y-1">
      <span class="text-label text-content-subtle ml-1">Type</span>
      <Segmented full label="Habit type" options={HABIT_KINDS.map((k) => ({ value: k.kind, label: k.label }))} value={kind} onChange={(v) => (kind = v)} />
      <p class="text-caption text-content-subtle px-1">{HABIT_KINDS.find((k) => k.kind === kind)!.hint}</p>
    </div>
    {#if hasTarget(kind)}
      <div class="grid grid-cols-2 gap-2">
        <label class="block space-y-1 min-w-0">
          <span class="text-label text-content-subtle ml-1">{cap ? 'At most' : 'Daily target'}</span>
          <input type="text" inputmode="decimal" bind:value={target} placeholder="Optional" class="field" />
        </label>
        <label class="block space-y-1 min-w-0">
          <span class="text-label text-content-subtle ml-1">Unit</span>
          <input type="text" bind:value={unit} maxlength="16" placeholder={kind === 'count' ? 'glasses' : 'g'} class="field" />
        </label>
      </div>
      <label class="flex items-center gap-2 px-1 min-h-10 text-label text-content-muted">
        <input type="checkbox" bind:checked={cap} class="w-4 h-4 accent-[var(--color-primary)]" />
        The target is a limit (at most - drinks, coffee)
      </label>
    {/if}
    <div class="space-y-1">
      <label class="block space-y-1">
        <span class="text-label text-content-subtle ml-1">Group <span class="text-content-faint">(optional)</span></span>
        <input type="text" bind:value={group} maxlength="24" placeholder="Supplements, Food, Recovery" class="field" />
      </label>
      {#if groups.filter((g) => g !== group).length}
        <div class="flex flex-wrap gap-1.5 px-0.5">
          {#each groups.filter((g) => g !== group) as g}
            <button type="button" class="chip min-h-8 text-caption" onclick={() => (group = g)}>{g}</button>
          {/each}
        </div>
      {/if}
    </div>
    {#if error}<p class="text-caption text-danger px-1" role="alert">{error}</p>{/if}
    <div class="flex items-center gap-2">
      {#if !isNew}
        {@const d = all.find((x) => x.id === editingId)}
        {#if d}<button type="button" class="btn btn-ghost text-danger mr-auto" onclick={() => archive(d)}>{trainingState.habitEntries.some((e) => e.habitId === d.id) ? 'Archive' : 'Delete'}</button>{/if}
      {/if}
      <button type="button" class="btn btn-ghost {isNew ? 'ml-auto' : ''}" onclick={cancel}>Cancel</button>
      <button type="submit" class="btn btn-primary">{isNew ? 'Add' : 'Save'}</button>
    </div>
  </form>
{/snippet}

<div class="space-y-4">
  {#if items.length}
    <div
      class="divide-y divide-border"
      use:dragHandleZone={{ items, flipDurationMs: motionMs(150), dropTargetClasses: ['ring-2', 'ring-primary/40'], dragDisabled: editingId !== null }}
      onconsider={onConsider}
      onfinalize={onFinalize}
    >
      {#each items as d (d.id)}
        <div>
          {#if editingId === d.id}
            {@render form()}
          {:else}
            <div class="flex items-center gap-1">
              <div use:dragHandle class="cursor-grab active:cursor-grabbing text-content-subtle touch-none grid place-items-center min-w-11 min-h-11" aria-label="Drag to reorder {d.name}">
                <Icon icon="ic:baseline-drag-indicator" class="text-xl" />
              </div>
              <button type="button" class="flex-1 min-w-0 text-left py-2 min-h-11" onclick={() => startEdit(d)} aria-label="Edit {d.name}">
                <span class="block text-label text-content truncate">{d.name}</span>
                <span class="block text-caption text-content-subtle truncate">{summary(d)}</span>
              </button>
              <Icon icon="ic:baseline-chevron-right" class="text-xl text-content-subtle mr-2" />
            </div>
          {/if}
        </div>
      {/each}
    </div>
  {:else if !isNew}
    <p class="text-body text-content-muted px-1">No habits yet. Add your own or start from one below.</p>
  {/if}

  {#if isNew}
    <div class="rounded-card bg-surface-elevated/40 px-3">{@render form()}</div>
  {:else}
    <button type="button" class="btn btn-secondary w-full" onclick={startNew}><Icon icon="ic:baseline-add" class="text-lg" /> Add a habit</button>
  {/if}

  {#if unusedPresets.length && !isNew}
    <div class="space-y-1.5">
      <h4 class="text-caption uppercase tracking-wide text-content-subtle px-1">Quick add</h4>
      <div class="flex flex-wrap gap-1.5">
        {#each unusedPresets as p (p.name)}
          <button type="button" class="chip min-h-9" onclick={() => addPreset(p)}><Icon icon="ic:baseline-add" class="text-base text-primary" /> {p.name}</button>
        {/each}
      </div>
    </div>
  {/if}

  {#if archived.length}
    <details class="group">
      <summary class="text-label text-content-muted cursor-pointer min-h-10 flex items-center gap-1 px-1">
        <Icon icon="ic:baseline-chevron-right" class="text-lg transition-transform group-open:rotate-90" /> Archived ({archived.length})
      </summary>
      <div class="divide-y divide-border">
        {#each archived as d (d.id)}
          <div class="flex items-center justify-between gap-2 py-2 pl-7">
            <span class="text-label text-content-muted truncate">{d.name}</span>
            <button type="button" class="btn btn-ghost text-primary" onclick={() => restore(d)}>Restore</button>
          </div>
        {/each}
      </div>
    </details>
  {/if}
</div>
