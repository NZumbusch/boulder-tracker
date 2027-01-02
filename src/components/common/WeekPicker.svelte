<script lang="ts" module>
  export interface WeekOption {
    id: string;
    /** The week for people: its dates. */
    label: string;
    /** A small second line: "W53 · Power wk 2/4 · now". */
    detail?: string;
  }
</script>

<script lang="ts">
  /**
   * Picks one week from a list: a field that shows the week's dates in full (with a small second line - the ISO week,
   * the phase week), and a sheet of the weeks to choose from. It replaces native selects whose one-line options were
   * cut off on a phone ("W53 · Dec 28, 2…"). The sheet brings Back and Escape (`Sheet`).
   */
  import Icon from '@iconify/svelte';
  import { tick } from 'svelte';
  import Sheet from '../ui/Sheet.svelte';

  let { value, options, label, onChange }: {
    value: string;
    options: WeekOption[];
    /** The field's name for the screen reader and the sheet's title ("From", "To"). */
    label: string;
    onChange: (id: string) => void;
  } = $props();

  let open = $state(false);
  let list = $state<HTMLElement>();
  const selected = $derived(options.find((o) => o.id === value));

  async function show() {
    open = true;
    await tick();
    list?.querySelector<HTMLElement>('[aria-checked="true"]')?.scrollIntoView({ block: 'center' });
  }
  function pick(id: string) {
    onChange(id);
    open = false;
  }
</script>

<button type="button" onclick={show} class="field min-w-0 text-left flex items-center gap-2" aria-haspopup="dialog" aria-label="{label}: {selected ? `${selected.label}${selected.detail ? `, ${selected.detail}` : ''}` : 'choose a week'}">
  <span class="min-w-0 flex-1">
    <span class="block text-body text-content truncate">{selected?.label ?? 'Choose a week'}</span>
    {#if selected?.detail}<span class="block text-caption text-content-subtle truncate">{selected.detail}</span>{/if}
  </span>
  <Icon icon="ic:baseline-expand-more" class="text-lg text-content-subtle shrink-0" />
</button>

{#if open}
  <Sheet title={label} onClose={() => (open = false)}>
    <div bind:this={list} class="divide-y divide-border -mx-1" role="radiogroup" aria-label={label}>
      {#each options as opt (opt.id)}
        <button
          type="button"
          role="radio"
          aria-checked={opt.id === value}
          onclick={() => pick(opt.id)}
          class="w-full min-h-11 px-1 py-2 flex items-center gap-3 text-left rounded-control {opt.id === value ? 'bg-primary/10' : 'hover:bg-surface-elevated/60'}"
        >
          <span class="min-w-0 flex-1">
            <span class="block text-body {opt.id === value ? 'text-primary font-semibold' : 'text-content'}">{opt.label}</span>
            {#if opt.detail}<span class="block text-caption text-content-subtle">{opt.detail}</span>{/if}
          </span>
          {#if opt.id === value}<Icon icon="ic:baseline-check" class="text-lg text-primary shrink-0" />{/if}
        </button>
      {/each}
    </div>
  </Sheet>
{/if}
