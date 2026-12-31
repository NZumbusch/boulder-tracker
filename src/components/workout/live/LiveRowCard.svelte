<script lang="ts" module>
  /**
   * How a row looks, one look per state, the same for an exercise, a circuit, the warm-up and a break
   * (`lib/session/liveRows`): blue is what's next, green what runs, a break under way blue (orange once over its time),
   * flat once done.
   */
  export type RowTone = 'waiting' | 'next' | 'running' | 'paused' | 'done' | 'skipped' | 'break' | 'break-due' | 'break-running' | 'break-over';
</script>

<script lang="ts">
  /**
   * The one card every row of the live session is: pip · name and a line · a time · one action, and below that, for
   * the row whose turn it is, what to do and its buttons. The pip and the name are one target (`onTap`).
   */
  import Icon from '@iconify/svelte';
  import type { Snippet } from 'svelte';

  let { tone, icon, number, title, sub, label, onTap, aside, trailing, children, open = false, muted = false, accent = false }: {
    tone: RowTone;
    /** The pip's icon; without one it shows `number`. */
    icon?: string;
    number?: number;
    title: string;
    /** The line under the name. */
    sub?: Snippet | string;
    /** What a tap on the pip and name does, said for screen readers. */
    label?: string;
    onTap?: () => void;
    /** A time or a chip at the right of the name. */
    aside?: Snippet;
    /** The one button at the right (reopen, start, a chevron). */
    trailing?: Snippet;
    /** The open row's content: details and buttons (shown while `open`). */
    children?: Snippet;
    open?: boolean;
    /** Settled: the name greys out. */
    muted?: boolean;
    /** A circuit: a bar down its left edge, as everywhere circuits show. */
    accent?: boolean;
  } = $props();

  const card = $derived(
    {
      waiting: 'bg-surface/40 border-border',
      next: 'bg-surface border-primary/50 shadow-card',
      running: 'bg-surface border-success/60 shadow-card ring-1 ring-success/20',
      paused: 'bg-surface border-border-strong shadow-card',
      done: 'bg-surface/20 border-border/60',
      skipped: 'bg-surface/20 border-border/60',
      break: 'bg-surface/40 border-border',
      'break-due': 'bg-surface border-primary/50 shadow-card',
      'break-running': 'bg-primary/5 border-primary/40 shadow-card',
      'break-over': 'bg-warning/5 border-warning/50 shadow-card',
    }[tone],
  );
  const pip = $derived(
    {
      waiting: 'bg-surface-elevated text-content-subtle',
      next: 'bg-primary text-on-primary',
      running: 'bg-success text-on-primary',
      paused: 'bg-surface-elevated text-content-muted',
      done: 'bg-success/15 text-success',
      skipped: 'bg-surface-elevated text-content-subtle',
      break: 'bg-surface-elevated text-content-subtle',
      'break-due': 'bg-primary text-on-primary',
      'break-running': 'bg-primary text-on-primary',
      'break-over': 'bg-warning text-on-primary',
    }[tone],
  );
  /** Something is going on in this row: its pip pulses (not with reduced motion). */
  const live = $derived(tone === 'running' || tone === 'break-running' || tone === 'break-over');
  const ping = $derived(tone === 'running' ? 'bg-success/50' : tone === 'break-over' ? 'bg-warning/50' : 'bg-primary/50');
</script>

<div class="rounded-card border transition-colors {card} {accent ? 'border-l-4 border-l-primary/60' : ''}">
  <div class="flex items-center gap-2 p-3.5 {open && children ? 'pb-2' : ''}">
    <svelte:element
      this={onTap ? 'button' : 'div'}
      type={onTap ? 'button' : undefined}
      onclick={onTap}
      class="min-w-0 flex-1 min-h-11 flex items-center gap-3 text-left"
      aria-label={onTap ? label : undefined}
      role={onTap ? undefined : 'group'}
    >
      <span class="relative shrink-0 w-8 h-8 rounded-full grid place-items-center text-caption font-bold transition-colors {pip}" aria-hidden="true">
        {#if live}<span class="absolute inset-0 rounded-full {ping} motion-safe:animate-ping"></span>{/if}
        {#if icon}<Icon {icon} class="relative text-base" />{:else}<span class="relative">{number ?? ''}</span>{/if}
      </span>
      <span class="min-w-0 flex-1">
        <span class="block text-body font-bold truncate {muted ? 'text-content-muted' : 'text-content'}">{title}</span>
        {#if typeof sub === 'string'}
          {#if sub}<span class="block text-caption text-content-subtle truncate">{sub}</span>{/if}
        {:else if sub}
          <span class="block text-caption text-content-subtle truncate">{@render sub()}</span>
        {/if}
      </span>
    </svelte:element>
    {#if aside}{@render aside()}{/if}
    {#if trailing}{@render trailing()}{/if}
  </div>
  {#if open && children}
    <div class="px-3.5 pb-3.5 space-y-3 animate-in fade-in duration-200">{@render children()}</div>
  {/if}
</div>
