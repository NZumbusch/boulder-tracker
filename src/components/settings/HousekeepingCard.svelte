<script lang="ts">
  /** Settings → Sync & backup: the housekeeping alerts (a backup to make, data gone quiet, an import to refresh) - Home only points here. */
  import { trainingState } from '../../lib/state.svelte';
  import { currentAlerts } from '../../lib/alerts/current.svelte';
  import { splitAlerts } from '../../lib/alerts/split';
  import AlertRow from '../common/AlertRow.svelte';

  const housekeeping = $derived(splitAlerts(currentAlerts(trainingState.today)).housekeeping);
</script>

{#if housekeeping.length > 0}
  <div class="card space-y-1" data-testid="housekeeping">
    <h2 class="text-section uppercase text-content-muted">Needs a look</h2>
    {#each housekeeping as alert (alert.id)}<AlertRow {alert} />{/each}
  </div>
{/if}
