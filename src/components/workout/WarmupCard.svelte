<script lang="ts">
  /**
   * The session's warm-up, the first row of the live list (`LiveRowCard`): while it runs (and one is planned) it is the
   * green running row - its time against the plan, what to do, Done; afterwards a settled row with how long it took.
   * Nothing planned and not over yet: no row - the header says "Warm-up", and starting the first exercise ends it.
   */
  import { trainingState } from '../../lib/state.svelte';
  import { formatClock } from '../../lib/session/formatSession';
  import LiveRowCard from './live/LiveRowCard.svelte';
  import { formatMinutes } from '../../lib/format';

  let { breakNow = false }: { breakNow?: boolean } = $props();
  const store = trainingState.sessionStore;
  const plan = $derived(store.workout?.warmup);
  const planned = $derived(!!plan && (!!plan.minutes || !!plan.notes?.trim()));
  const minutes = $derived(store.warmupMinutes);
  const over = $derived(!!plan?.minutes && minutes > plan.minutes);
  const of = $derived(plan?.minutes ? `of ~${formatMinutes(plan.minutes)}` : '');
</script>

{#if !store.warmupDone && planned}
  <section aria-label="Warm-up">
    <LiveRowCard tone={store.isPaused ? 'paused' : 'running'} icon="ic:baseline-whatshot" title="Warm-up" sub={over ? `Over the plan ${of}` : of} open={!breakNow}>
      {#snippet aside()}
        <span class="shrink-0 text-title font-bold tabular-nums {over ? 'text-warning' : store.isPaused ? 'text-content-subtle' : 'text-success'}">{formatClock(minutes * 60_000)}</span>
      {/snippet}
      {#snippet children()}
        {#if plan?.notes?.trim()}
          <p class="text-body text-content-muted whitespace-pre-line leading-relaxed">{plan.notes.trim()}</p>
        {/if}
        <button type="button" onclick={() => store.endWarmup()} class="btn btn-secondary w-full" aria-label="Warm-up done">Warm-up done</button>
      {/snippet}
    </LiveRowCard>
  </section>
{:else if store.warmupDone && minutes >= 1}
  <LiveRowCard tone="done" icon="ic:baseline-check" title="Warm-up" sub={of} muted>
    {#snippet aside()}
      <span class="shrink-0 text-caption text-content-subtle tabular-nums">{formatMinutes(Math.round(minutes))}</span>
    {/snippet}
  </LiveRowCard>
{/if}
