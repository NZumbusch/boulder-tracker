<script lang="ts">
  /**
   * A note that folds to a few lines with "more" under it; tapping "more" shows the rest, "less" folds it again.
   * "more" appears only when the text is really cut (measured), so a short note reads as plain text. Folded, blank
   * lines are left out so the three lines hold words rather than a gap (and no "…" on an empty line).
   */
  let { text, lines = 3, class: cls = '' }: { text: string; lines?: number; class?: string } = $props();

  let open = $state(false);
  let cut = $state(false);
  let el: HTMLParagraphElement | undefined = $state();
  const folded = $derived(text.trim().replace(/\n\s*\n/g, '\n'));

  $effect(() => {
    void text;
    if (!el || open) return;
    const measure = () => { if (el) cut = el.scrollHeight > el.clientHeight + 1; };
    measure();
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    ro?.observe(el);
    return () => ro?.disconnect();
  });
</script>

<div>
  <p
    bind:this={el}
    class="whitespace-pre-wrap break-words {cls}"
    style={open ? '' : `display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:${lines};overflow:hidden;`}
  >{open ? text : folded}</p>
  {#if cut || open}
    <button
      onclick={(e) => { e.stopPropagation(); open = !open; }}
      aria-expanded={open}
      class="tap mt-0.5 text-label font-bold text-primary hover:underline"
    >{open ? 'less' : 'more'}</button>
  {/if}
</div>
