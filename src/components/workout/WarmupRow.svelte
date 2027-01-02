<script lang="ts">
  /**
   * The warm-up of a planned session or template, as one quiet row above its exercises ("Warm-up · 15 min · Easy
   * circuits…"), and the sheet that edits it together with the changeover between exercises - the parts of a session's
   * time that are no exercise. Empty, it is a small "+ Warm-up". (Warm-up "exercises" are no longer needed.)
   */
  import type { SessionWarmup } from '../../lib/types';
  import { trainingState } from '../../lib/state.svelte';
  import Sheet from '../ui/Sheet.svelte';
  import Icon from '@iconify/svelte';
  import { formatMinutes } from '../../lib/format';

  let { warmup, changeover, onChange }: {
    warmup?: SessionWarmup;
    changeover?: number;
    onChange: (warmup: SessionWarmup | undefined, changeover: number | undefined) => void;
  } = $props();

  const hasWarmup = $derived(!!warmup?.minutes || !!warmup?.notes?.trim());
  // A changeover set for this session shows too: nothing is set without being visible.
  const has = $derived(hasWarmup || typeof changeover === 'number');
  const firstLine = $derived(warmup?.notes?.trim().split('\n')[0] ?? '');
  const caption = $derived([firstLine, typeof changeover === 'number' ? `${formatMinutes(changeover)} changeovers` : ''].filter(Boolean).join(' · '));
  const defaultChangeover = $derived(trainingState.tunable('session.changeoverMin'));

  let open = $state(false);
  let minutes = $state('');
  let notes = $state('');
  let gap = $state('');
  function edit() {
    minutes = warmup?.minutes ? String(warmup.minutes) : '';
    notes = warmup?.notes ?? '';
    gap = typeof changeover === 'number' ? String(changeover) : '';
    open = true;
  }
  function save() {
    const m = Math.round(Number(minutes));
    const n = notes.trim().slice(0, 600);
    const w: SessionWarmup | undefined = (m > 0 && m <= 120) || n ? { ...(m > 0 && m <= 120 ? { minutes: m } : {}), ...(n ? { notes: n } : {}) } : undefined;
    const g = gap.trim() === '' ? undefined : Math.max(0, Math.min(30, Math.round(Number(gap))));
    onChange(w, Number.isFinite(g) ? g : undefined);
    open = false;
  }
</script>

{#if has}
  <button type="button" onclick={edit} class="w-full flex items-center gap-3 px-3 py-2.5 min-h-12 rounded-card bg-surface-elevated/40 hover:bg-surface-elevated/70 text-left transition-colors" aria-label="Warm-up: change it">
    <Icon icon="ic:baseline-whatshot" class="text-lg text-tertiary shrink-0" />
    <span class="min-w-0 flex-1">
      <span class="block text-label {hasWarmup ? 'text-content' : 'text-content-subtle'}">{hasWarmup ? 'Warm-up' : 'No warm-up'}{warmup?.minutes ? ` · ${formatMinutes(warmup.minutes)}` : ''}</span>
      {#if caption}<span class="block text-caption text-content-subtle truncate">{caption}</span>{/if}
    </span>
    <Icon icon="ic:baseline-chevron-right" class="text-lg text-content-subtle shrink-0" />
  </button>
{:else}
  <button type="button" onclick={edit} class="inline-flex items-center gap-1.5 min-h-10 px-2 text-label text-content-subtle hover:text-content transition-colors">
    <Icon icon="ic:baseline-add" class="text-base" /> Warm-up
  </button>
{/if}

{#if open}
  <Sheet title="Warm-up & changeover" level="nested" onClose={() => (open = false)}>
    <form id="warmup-form" class="space-y-4" onsubmit={(e) => { e.preventDefault(); save(); }}>
      <label class="block space-y-1">
        <span class="text-label text-content-subtle ml-1">What to do</span>
        <!-- svelte-ignore a11y_autofocus -->
        <textarea bind:value={notes} rows="4" maxlength="600" autofocus placeholder={'Easy circuits on the slab\nShoulder bands, 2x15\n3 hangs at 70%'} class="field resize-none"></textarea>
      </label>
      <div class="grid grid-cols-2 gap-2">
        <label class="block space-y-1 min-w-0">
          <span class="text-label text-content-subtle ml-1">Warm-up (min)</span>
          <input type="text" inputmode="numeric" bind:value={minutes} placeholder="15" class="field" />
        </label>
        <label class="block space-y-1 min-w-0">
          <span class="text-label text-content-subtle ml-1">Changeover (min)</span>
          <input type="text" inputmode="numeric" bind:value={gap} placeholder={String(defaultChangeover)} class="field" />
        </label>
      </div>
      <p class="text-caption text-content-subtle px-1">In the session the warm-up is timed on its own before the first exercise. Changeover is the time between two exercises - setting up, chalking; empty uses your default ({formatMinutes(defaultChangeover)}).</p>
    </form>
    {#snippet footer()}
      {#if hasWarmup}<button type="button" class="btn btn-ghost text-danger" onclick={() => { notes = ''; minutes = ''; save(); }}>Remove warm-up</button>{/if}
      <button type="submit" form="warmup-form" class="btn btn-primary flex-1">Save</button>
    {/snippet}
  </Sheet>
{/if}
