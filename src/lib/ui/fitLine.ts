/**
 * Keeps a one-line text on one line by dropping its least important parts while it overflows: the node gets
 * `data-fit="0"` (everything) up to `data-fit="<levels>"`, and its CSS hides parts by level. Re-checked when the
 * node resizes (e.g. the clock beside it grows) or its text changes.
 */
export function fitLine(node: HTMLElement, levels = 3) {
  let busy = false;
  const fit = () => {
    if (busy) return;
    busy = true;
    for (let level = 0; level <= levels; level++) {
      node.dataset.fit = String(level);
      if (node.scrollWidth <= node.clientWidth + 1) break;
    }
    busy = false;
  };
  fit();
  const ro = new ResizeObserver(fit);
  ro.observe(node);
  const mo = new MutationObserver(fit);
  mo.observe(node, { subtree: true, childList: true, characterData: true });
  return {
    update(next: number) {
      levels = next;
      fit();
    },
    destroy() {
      ro.disconnect();
      mo.disconnect();
    },
  };
}
