<script lang="ts">
  /**
   * Things worth a look (lib/alerts/alerts.ts). The card hides when there are none. Housekeeping (backups, data gone
   * quiet, imports) lives in Settings → Sync & backup: here it is one row that goes there (§2.9 of the UX overhaul
   * plan). The count is the rows shown.
   */
  import { trainingState } from '../../../lib/state.svelte';
  import type { HomeData } from './homeData.svelte';
  import { currentAlerts } from '../../../lib/alerts/current.svelte';
  import { splitAlerts, shownAlertCount } from '../../../lib/alerts/split';
  import SectionHeader from './SectionHeader.svelte';
  import AlertRow from '../../common/AlertRow.svelte';
  import Icon from '@iconify/svelte';

  let { data }: { data: HomeData } = $props();

  const split = $derived(splitAlerts(currentAlerts(data.asOf, data.tripConflicts)));
  const count = $derived(shownAlertCount(split));
</script>

{#if count > 0}
  <div class="card space-y-2">
    <SectionHeader label="Alerts" subtitle={`${count} to look at`} />
    {#each split.signals as alert (alert.id)}<AlertRow {alert} />{/each}
    {#if split.housekeeping.length > 0}
      <button onclick={() => trainingState.uiStore.openSettingsPage('sync')} class="w-full min-h-11 flex items-start gap-2.5 text-left py-2 hover:bg-surface-elevated/40 rounded-control -mx-1 px-1 transition-colors {split.signals.length > 0 ? 'border-t border-border/60' : ''}">
        <span class="text-body h-[1lh] shrink-0 flex items-center text-status-neutral" aria-hidden="true"><Icon icon="ic:baseline-inventory-2" class="text-base" /></span>
        <span class="text-body text-content flex-1">Housekeeping: {split.housekeeping.length === 1 ? split.housekeeping[0].text : `${split.housekeeping.length} things`} <span class="text-content-subtle">· in Settings</span></span>
        <span class="text-body h-[1lh] shrink-0 flex items-center"><Icon icon="ic:baseline-chevron-right" class="text-content-subtle text-lg" /></span>
      </button>
    {/if}
  </div>
{/if}
