<script lang="ts">
  /**
   * Needs a look: at most three things, and no card at all when nothing does - what to recover from, pain, sessions on a
   * trip's days (lib/alerts), the weekly review with the AI coach when it is due (lib/home/checkin), and one row for the
   * housekeeping that lives in Settings → Sync & backup. Anything over three opens in a sheet.
   */
  import { trainingState } from '../../../lib/state.svelte';
  import type { HomeData } from './homeData.svelte';
  import { currentAlerts } from '../../../lib/alerts/current.svelte';
  import { needsLook, type LookItem } from '../../../lib/home/needsLook';
  import { checkinDue, loadCheckinDone, markCheckinDone } from '../../../lib/home/checkin';
  import SectionHeader from './SectionHeader.svelte';
  import AlertRow from '../../common/AlertRow.svelte';
  import Sheet from '../../ui/Sheet.svelte';
  import Icon from '@iconify/svelte';

  let { data }: { data: HomeData } = $props();

  let doneWeek = $state(loadCheckinDone());
  let coachOpen = $state(false);
  let allOpen = $state(false);
  const reviewDue = $derived(checkinDue(trainingState.today, trainingState.tunable('checkin.day'), doneWeek, trainingState.completedWorkouts.length > 0));
  const look = $derived(needsLook(currentAlerts(data.asOf, data.tripConflicts), reviewDue));

  function notThisWeek() {
    doneWeek = trainingState.currentWeekId;
    markCheckinDone(doneWeek);
  }
  function coachClosed() {
    coachOpen = false;
    doneWeek = loadCheckinDone();
  }
  const ROW = 'min-h-11 flex items-start gap-2.5 text-left py-2 rounded-control hover:bg-surface-elevated/40 transition-colors';
</script>

{#snippet lead(icon: string, tone: string)}
  <span class="text-body h-[1lh] shrink-0 flex items-center {tone}" aria-hidden="true"><Icon {icon} class="text-base" /></span>
{/snippet}
{#snippet chevron()}
  <span class="text-body h-[1lh] shrink-0 flex items-center"><Icon icon="ic:baseline-chevron-right" class="text-content-subtle text-lg" /></span>
{/snippet}

{#snippet rows(items: LookItem[])}
  <div class="divide-y divide-border/60">
    {#each items as item (item.id)}
      {#if item.kind === 'alert'}
        <AlertRow alert={item.alert} />
      {:else if item.kind === 'review'}
        <div class="flex items-center gap-1">
          <button onclick={() => { allOpen = false; coachOpen = true; }} class="{ROW} flex-1 min-w-0 -ml-1 pl-1">
            {@render lead('ic:baseline-auto-awesome', 'text-primary')}
            <span class="text-body text-content flex-1">Review the week and plan the next</span>
          </button>
          <button onclick={notThisWeek} class="btn-quiet shrink-0 px-2 text-label text-content-subtle">Not this week</button>
        </div>
      {:else}
        <button onclick={() => { allOpen = false; trainingState.uiStore.openSettingsPage('sync'); }} class="{ROW} w-full -mx-1 px-1">
          {@render lead('ic:baseline-inventory-2', 'text-status-neutral')}
          <span class="text-body text-content flex-1">Housekeeping: {item.text} <span class="text-content-subtle">· in Settings</span></span>
          {@render chevron()}
        </button>
      {/if}
    {/each}
  </div>
{/snippet}

{#if look.all.length > 0}
  <div class="card space-y-1" data-testid="needs-a-look">
    <SectionHeader label="Needs a look" />
    {@render rows(look.shown)}
    {#if look.more > 0}
      <button onclick={() => (allOpen = true)} class="btn-quiet px-0.5 text-label text-primary">{look.more} more</button>
    {/if}
  </div>
{/if}

{#if allOpen && look.more > 0}
  <Sheet title="Needs a look" onClose={() => (allOpen = false)}>{@render rows(look.all)}</Sheet>
{/if}

{#if coachOpen}
  {#await import('../../plan/AICoachModal.svelte') then { default: AICoachModal }}
    <AICoachModal preset="checkin" onClose={coachClosed} />
  {/await}
{/if}
