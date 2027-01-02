<script lang="ts">
  /**
   * The slim rail on the left of wide screens (tablet, laptop, a phone on its
   * side): the five destinations as icons with labels (a
   * landscape phone drops them unless Settings asks for them), Settings at the bottom with a dot when sync
   * needs attention. No menu button: the drawer would only repeat these rows (C2); a running session has its strip, and
   * the tour starts from Settings -> About.
   */
  import Icon from '@iconify/svelte';
  import { trainingState } from '../../lib/state.svelte';
  import { MAIN_ITEMS, SETTINGS_ITEM, type NavItem } from '../../lib/navigation/navItems';
  import { accentClasses } from '../../lib/navigation/accent';
  import { driveSync } from '../../lib/sync/driveSync.svelte';

  const accent = $derived(accentClasses(trainingState.navAccent));
</script>

{#snippet item(it: NavItem)}
  {@const active = trainingState.view === it.view}
  {@const attention = it.id === 'settings' && driveSync.status === 'error'}
  <button
    onclick={() => trainingState.navigate(it.view)}
    class="relative w-14 h-14 {trainingState.navLabels ? '' : 'short:h-12'} shrink-0 flex flex-col items-center justify-center gap-0.5 rounded-2xl transition-colors {active ? `${accent.tint} ${accent.text}` : 'text-content-muted hover:bg-surface-elevated/70 hover:text-content'}"
    aria-label={attention ? `${it.label} - sync needs attention` : it.label}
    aria-current={active ? 'page' : undefined}
    title={it.label}
    data-tour="nav-{it.view}"
  >
    <Icon icon={it.icon} class="text-[24px]" />
    {#if attention}<span class="absolute top-1.5 right-2.5 w-2.5 h-2.5 rounded-full border-2 border-surface bg-warning" aria-hidden="true"></span>{/if}
    <!-- The rail has the room for labels: always on, except on a landscape phone (short) where the setting decides. -->
    <span class="text-caption font-semibold leading-none {trainingState.navLabels ? '' : 'short:hidden'}">{it.label}</span>
  </button>
{/snippet}

<nav class="w-[72px] shrink-0 pb-safe pl-[env(safe-area-inset-left)] flex flex-col items-center py-3 gap-1 bg-surface overflow-y-auto no-scrollbar" aria-label="Main">
  {#each MAIN_ITEMS as it (it.id)}{@render item(it)}{/each}
  <div class="flex-1 min-h-0"></div>
  {@render item(SETTINGS_ITEM)}
</nav>
