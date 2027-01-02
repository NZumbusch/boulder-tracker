<script lang="ts">
  /**
   * The floating +, bottom right: the screen's one + with the drawer or rail (the bottom bar has its own in the
   * middle, so there this shows only on Plan while a running session holds that place). What a tap does depends on the
   * screen and a hold opens the menu with the rest (`lib/navigation/plus`). It tells the rest of the shell how much room it takes (`--fab-b`), so the
   * toast and the timer pill sit above it instead of on it.
   */
  import Icon from '@iconify/svelte';
  import { trainingState } from '../../lib/state.svelte';
  import { holdForMenu, plus } from '../../lib/navigation/plus.svelte';
  import { scrollChrome } from '../../lib/navigation/scrollChrome.svelte';
  import { accentClasses } from '../../lib/navigation/accent';

  const accent = $derived(accentClasses(trainingState.navAccent));

  const shown = $derived(plus.action !== null && (trainingState.navStyle === 'drawer' || trainingState.isSessionActive));

  $effect(() => {
    document.documentElement.style.setProperty('--fab-b', shown ? '76px' : '0px');
    return () => document.documentElement.style.setProperty('--fab-b', '0px');
  });
</script>

{#if shown}
  <button
    onclick={() => plus.tap()}
    use:holdForMenu
    class="fixed right-[max(1rem,env(safe-area-inset-right))] bottom-[calc(var(--chrome-b)+16px+env(safe-area-inset-bottom))] z-[80] w-14 h-14 rounded-full {accent.solid} shadow-card flex items-center justify-center active:scale-90 transition-[transform,opacity] duration-200 animate-in zoom-in-75 {scrollChrome.hidden ? 'translate-y-24 opacity-0 pointer-events-none' : ''}"
    tabindex={scrollChrome.hidden ? -1 : 0}
    aria-hidden={scrollChrome.hidden}
    aria-label={plus.label}
    aria-haspopup={plus.rows.length ? 'dialog' : undefined}
    title={plus.rows.length ? `${plus.label} (hold for more)` : plus.label}
    data-tour="fab-add"
  >
    <Icon icon="ic:baseline-plus" class="text-[32px]" />
  </button>
{/if}
