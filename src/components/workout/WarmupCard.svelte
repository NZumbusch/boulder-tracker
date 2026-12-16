<script lang="ts">
  /**
   * The session's warm-up at the top of the list: while it runs (and one is planned) what to do, its time against
   * the plan and Done; afterwards one quiet line with how long it took. Nothing planned and not over yet: no card -
   * the header says "Warm-up", and starting the first exercise ends it.
   */
  import { trainingState } from '../../lib/state.svelte';
  import { formatClock, formatMinutes } from '../../lib/session/formatSession';
  import Icon from '@iconify/svelte';

  const store = trainingState.sessionStore;
  const plan = $derived(store.workout?.warmup);
  const planned = $derived(!!plan && (!!plan.minutes || !!plan.notes?.trim()));
  const minutes = $derived(store.warmupMinutes);
  const over = $derived(!!plan?.minutes && minutes > plan.minutes);
</script>

{#if !store.warmupDone && planned}
  <section class="rounded-card border border-border bg-surface p-3.5 space-y-2" aria-label="Warm-up">
    <div class="flex items-center gap-3">
      <span class="shrink-0 w-8 h-8 rounded-full grid place-items-center bg-tertiary/15 text-tertiary" aria-hidden="true"><Icon icon="ic:baseline-whatshot" class="text-base" /></span>
      <div class="min-w-0 flex-1">
        <p class="text-body font-bold text-content">Warm-up</p>
        <p class="text-caption text-content-subtle tabular-nums">
          <span class={over ? 'text-warning' : ''}>{formatClock(minutes * 60_000)}</span>{plan?.minutes ? ` of ~${formatMinutes(plan.minutes)}` : ''}
        </p>
      </div>
      <button type="button" onclick={() => store.endWarmup()} class="btn btn-secondary shrink-0 px-4" aria-label="Warm-up done">Done</button>
    </div>
    {#if plan?.notes?.trim()}
      <p class="text-body text-content-muted whitespace-pre-line leading-relaxed pl-11">{plan.notes.trim()}</p>
    {/if}
  </section>
{:else if store.warmupDone && minutes >= 1}
  <p class="flex items-center gap-1.5 px-2 text-caption text-content-subtle tabular-nums">
    <Icon icon="ic:baseline-whatshot" class="text-sm shrink-0" /><span>Warm-up {formatMinutes(Math.round(minutes))}{plan?.minutes ? ` of ~${formatMinutes(plan.minutes)}` : ''}</span>
  </p>
{/if}
