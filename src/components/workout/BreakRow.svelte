<script lang="ts">
  /** A break among a session's items: a planned one (to start, under way, taken) or one that was taken unplanned. */
  import Icon from '@iconify/svelte';
  import type { PlannedBreak, SessionBreak } from '../../lib/types';
  import { BREAK_REASONS, breakReasonLabel, plannedBreakLabel } from '../../lib/session/breaks';
  import { formatMinutes } from '../../lib/session/formatSession';

  let { planned, taken, due = false, running = false, over = false, missed = false, onStart, onEdit }: {
    planned?: PlannedBreak;
    taken?: SessionBreak;
    /** A finished session: this planned break wasn't taken. */
    missed?: boolean;
    due?: boolean;
    running?: boolean;
    /** Under way and past its planned time: the only state shown orange. */
    over?: boolean;
    onStart?: () => void;
    onEdit?: () => void;
  } = $props();
  const kind = $derived(taken?.reason ?? planned?.kind);
  const icon = $derived(BREAK_REASONS.find((r) => r.id === kind)?.icon ?? 'ic:baseline-pause');
  const title = $derived(planned ? plannedBreakLabel(planned) : `Break · ${breakReasonLabel(taken?.reason).replace('Break', 'no reason')}`);
  const sub = $derived(taken ? `${formatMinutes(Math.max(1, Math.round(taken.minutes)))}${planned && Math.round(taken.minutes) !== planned.minutes ? ` (planned ${planned.minutes})` : ''}${taken.note ? ` · ${taken.note}` : ''}` : running ? (over ? 'Over its time' : 'Under way') : missed ? `Not taken${planned?.note ? ` · ${planned.note}` : ''}` : planned?.note ?? '');
</script>

<div class="flex items-center gap-2 rounded-card border border-dashed {running && over ? 'border-warning/60 bg-warning/5' : due || running ? 'border-primary/50 bg-primary/5' : 'border-border'} px-3 py-2 min-h-12">
  <span class="shrink-0 w-8 h-8 rounded-full grid place-items-center {taken ? 'bg-success/10 text-success' : running && over ? 'bg-warning/15 text-warning' : running || due ? 'bg-primary/15 text-primary' : 'bg-surface-elevated text-content-subtle'}" aria-hidden="true">
    <Icon icon={taken ? 'ic:baseline-check' : icon} class="text-base" />
  </span>
  <button type="button" class="min-w-0 flex-1 text-left min-h-10" onclick={onEdit} disabled={!onEdit} aria-label="{title}{onEdit ? ': change it' : ''}">
    <span class="block text-label {taken || missed ? 'text-content-muted' : 'text-content'} truncate">{title}</span>
    {#if sub}<span class="block text-caption text-content-subtle truncate">{sub}</span>{/if}
  </button>
  <!-- Tappable to change it, like the warm-up row above the exercises. -->
  {#if onEdit && !onStart}<Icon icon="ic:baseline-chevron-right" class="text-lg text-content-subtle shrink-0" aria-hidden="true" />{/if}
  {#if onStart && !taken && !running}
    <button type="button" class="btn {due ? 'btn-primary' : 'btn-secondary'} shrink-0 px-3 min-h-10" onclick={onStart} aria-label="Start the break: {title}">
      Start
    </button>
  {/if}
</div>
