<script lang="ts">
  /**
   * A forecast day's climbing conditions in a strip: a dot with the word under it, so the colour is never the only cue. One mark for the trip, crag and weather strips.
   */
  import type { Friction } from '../../../lib/weather/friction';
  import { FRICTION_STYLE } from './format';

  let { friction }: { friction: Friction } = $props();
  const style = $derived(FRICTION_STYLE[friction.label]);
</script>

<span class="flex flex-col items-center gap-0.5" title="Conditions: {friction.label}">
  <span class="w-2 h-2 rounded-full {style.dot}" aria-hidden="true"></span>
  <span class="text-caption leading-none {style.text}">{friction.label}</span>
</span>
