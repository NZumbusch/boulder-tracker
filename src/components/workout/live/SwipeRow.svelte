<script lang="ts">
  /**
   * A live session row that swipes: right for done (as planned), left for skip - an exercise and a break alike. The
   * solid backing hides the coloured layer until the row slides off it (`lib/ui/swipeRow`).
   */
  import Icon from '@iconify/svelte';
  import type { Snippet } from 'svelte';
  import { swipeRow } from '../../../lib/ui/swipeRow';

  let { enabled, onRight, onLeft, rightLabel = 'Done as prescribed', leftLabel = 'Skip', children }: {
    enabled: boolean;
    onRight?: () => void;
    onLeft?: () => void;
    rightLabel?: string;
    leftLabel?: string;
    children: Snippet;
  } = $props();
</script>

<div class="relative">
  <div class="peer relative z-10 bg-app-bg rounded-card" use:swipeRow={{ enabled, onRight: onRight ?? null, onLeft: onLeft ?? null }}>
    {@render children()}
  </div>
  {#if enabled}
    {#if onRight}
      <div class="absolute inset-0 z-0 rounded-card bg-success/80 text-on-primary flex items-center px-5 gap-2 text-label font-bold opacity-0 peer-data-[swipe=right]:opacity-100 transition-opacity" aria-hidden="true">
        <Icon icon="ic:baseline-check" class="text-xl" /> {rightLabel}
      </div>
    {/if}
    {#if onLeft}
      <div class="absolute inset-0 z-0 rounded-card bg-surface-elevated text-content-muted flex items-center justify-end px-5 gap-2 text-label font-bold opacity-0 peer-data-[swipe=left]:opacity-100 transition-opacity" aria-hidden="true">
        {leftLabel} <Icon icon="ic:baseline-skip-next" class="text-xl" />
      </div>
    {/if}
  {/if}
</div>
