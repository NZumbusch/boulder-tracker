<script lang="ts">
  /**
   * One alert (lib/alerts/alerts.ts) as a row: its severity as an icon (and, for a warning or caution, a word for screen
   * readers - a plain note is read as it is, with no "Note:" before it), the text, and a chevron when a tap does
   * something (rate the session, open the pain issue, save a backup, open the import).
   */
  import type { HomeAlert, AlertSeverity } from '../../lib/alerts/alerts';
  import { trainingState } from '../../lib/state.svelte';
  import { openPainIssue } from '../../lib/pain/painUi.svelte';
  import Icon from '@iconify/svelte';

  let { alert }: { alert: HomeAlert } = $props();

  const SEVERITY: Record<AlertSeverity, { icon: string; color: string; word?: string }> = {
    risk: { icon: 'ic:baseline-warning', color: 'text-status-risk', word: 'Warning' },
    caution: { icon: 'ic:baseline-warning-amber', color: 'text-status-caution', word: 'Caution' },
    info: { icon: 'ic:baseline-info', color: 'text-status-neutral' },
  };
  const sev = $derived(SEVERITY[alert.severity]);
  const tappable = $derived(!!(alert.exportBackup || alert.openImport || alert.painIssueId || alert.rateWorkoutId));

  function run() {
    if (alert.exportBackup) void trainingState.exportData();
    else if (alert.openImport) trainingState.uiStore.openSettingsPage('activityImport');
    else if (alert.painIssueId) openPainIssue(alert.painIssueId);
    else if (alert.rateWorkoutId) {
      const workout = trainingState.workouts.find((w) => w.id === alert.rateWorkoutId);
      if (workout) trainingState.openFatigueModal(workout);
    }
  }
</script>

{#snippet inner()}
  <span class="text-body h-[1lh] shrink-0 flex items-center {sev.color}" aria-hidden={sev.word ? undefined : 'true'}><Icon icon={sev.icon} class="text-base" />{#if sev.word}<span class="sr-only">{sev.word}: </span>{/if}</span>
  <span class="text-body text-content flex-1">{alert.text}</span>
  {#if tappable}<span class="text-body h-[1lh] shrink-0 flex items-center"><Icon icon="ic:baseline-chevron-right" class="text-content-subtle text-lg" /></span>{/if}
{/snippet}
{#if tappable}
  <button onclick={run} class="w-full min-h-11 flex items-start gap-2.5 text-left py-2 hover:bg-surface-elevated/40 rounded-control -mx-1 px-1 transition-colors">{@render inner()}</button>
{:else}
  <div class="flex items-start gap-2.5 py-1.5">{@render inner()}</div>
{/if}
