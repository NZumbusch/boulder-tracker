import { goBack } from "../navigation/backStack.svelte";
import { topLayer, topLayerClosable } from "./layerStack.svelte";

/**
 * Makes the app's overlays behave as dialogs for keyboards and screen readers, in one place rather than in each of
 * them: the top layer of the layer stack (`layerStack.svelte.ts`, filled by `Dialog.svelte`) gets `role="dialog"` and
 * `aria-modal`, everything behind it is made `inert` (so Tab no longer walks through the page underneath), focus moves
 * into it when it opens, and **Escape steps back** - the one Escape handler for every overlay. It used to find "the
 * top overlay" by parsing `fixed inset-0 z-[…]` out of class strings, and overlays listened for Escape themselves, so
 * on the session viewer two handlers each stepped back and Escape also left the tab.
 *
 * Something inside a dialog that takes Escape for itself (an open menu, an autocomplete list) handles it first, in
 * the capture phase, and calls `preventDefault`; the dialog layer then leaves the dialog open.
 *
 * Two extras: an overlay without a name gets one from its first heading (or `[data-sheet-title]`), so a screen reader
 * hears "Phases, dialog" and not just "dialog"; and anything marked `data-dialog-keep` (the toast with its Undo) stays
 * usable behind a dialog.
 */
const MARK = "data-dialog-inert";

/** Names an unnamed dialog after its title: `[data-sheet-title]`, else the first h1-h3 inside it. */
export function nameDialog(dialog: HTMLElement): void {
  const has = (el: Element) => el.hasAttribute("aria-label") || el.hasAttribute("aria-labelledby");
  // The panel inside a wrapper can carry the role itself (InfoSheet): then that panel is the one to name.
  const target = dialog.querySelector<HTMLElement>('[role="dialog"]') ?? dialog;
  if (has(target)) return;
  const title = target.querySelector<HTMLElement>("[data-sheet-title]") ?? target.querySelector<HTMLElement>("h1, h2, h3");
  if (!title || !(title.textContent ?? "").trim()) return;
  if (!title.id) title.id = `dlg-title-${Math.random().toString(36).slice(2, 8)}`;
  target.setAttribute("aria-labelledby", title.id);
}

let lastTop: HTMLElement | null = null;

function update() {
  document.querySelectorAll(`[${MARK}]`).forEach((el) => {
    el.removeAttribute("inert");
    el.removeAttribute(MARK);
  });
  const top = topLayer();
  if (!top || !top.isConnected) {
    lastTop = null;
    return;
  }
  if (!top.getAttribute("role")) top.setAttribute("role", "dialog");
  top.setAttribute("aria-modal", "true");
  nameDialog(top);
  // Everything that is not the overlay or one of its ancestors.
  for (let node: HTMLElement = top; node.parentElement; node = node.parentElement) {
    for (const sibling of node.parentElement.children) {
      if (sibling === node || sibling.tagName === "SCRIPT" || sibling.tagName === "STYLE" || sibling.hasAttribute("data-dialog-keep")) continue;
      sibling.setAttribute("inert", "");
      sibling.setAttribute(MARK, "");
    }
  }
  if (top !== lastTop) {
    lastTop = top;
    if (!top.contains(document.activeElement)) {
      if (!top.hasAttribute("tabindex")) top.setAttribute("tabindex", "-1");
      top.focus({ preventScroll: true });
    }
  }
}

/**
 * Escape closes the top layer the way Back does (through the back stack, so its history entry goes with it), and
 * nothing else: it is marked handled so no other listener acts on the same key.
 */
export function onEscape(e: KeyboardEvent): void {
  if (e.key !== "Escape" || e.defaultPrevented || !topLayerClosable()) return;
  e.preventDefault();
  void goBack();
}

/** Starts watching; returns the stop function. */
export function installDialogLayer(): () => void {
  if (typeof document === "undefined") return () => {};
  let queued = false;
  const schedule = () => {
    if (queued) return;
    queued = true;
    // A timer, not a frame: frames stop in a background tab, and the layer should still be right when it returns.
    setTimeout(() => {
      queued = false;
      update();
    }, 16);
  };
  // The stack changing (a layer opens, closes, hides) and the page changing under a dialog (new siblings to make inert).
  const stopStack = $effect.root(() => {
    $effect(() => {
      void topLayer();
      schedule();
    });
  });
  const observer = new MutationObserver(schedule);
  observer.observe(document.body, { childList: true, subtree: true });
  document.addEventListener("keydown", onEscape);
  schedule();
  return () => {
    stopStack();
    observer.disconnect();
    document.removeEventListener("keydown", onEscape);
  };
}
