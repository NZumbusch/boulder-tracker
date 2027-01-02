<script lang="ts">
  /** The colour swatches of the phase and category editors: named, 40 px, the chosen one ringed in the text colour. */
  import { COLOR_CHOICES } from './colorChoices';

  /** `className` is the class drawn, when that is not the value itself. */
  type Choice = { value: string; name: string; className?: string };

  let { value, onChange, label = 'Colour', choices = COLOR_CHOICES }: { value: string; choices?: Choice[]; onChange: (v: string) => void; label?: string } = $props();
</script>

<div role="group" aria-label={label} class="flex flex-wrap gap-2.5">
  {#each choices as c (c.value)}
    <button
      type="button"
      aria-label={c.name}
      aria-pressed={value === c.value}
      onclick={() => onChange(c.value)}
      class="w-10 h-10 rounded-full {c.className ?? c.value} transition-shadow {value === c.value ? 'ring-2 ring-content ring-offset-2 ring-offset-surface' : 'hover:ring-2 hover:ring-border-strong hover:ring-offset-2 hover:ring-offset-surface'}"
    ></button>
  {/each}
</div>
