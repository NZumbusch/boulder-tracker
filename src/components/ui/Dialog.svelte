<script lang="ts">
  /**
   * The one overlay primitive: a fixed layer over the whole screen. Every sheet and full-screen modal is one (`Sheet`
   * is a Dialog with the bottom-sheet look). What it brings, so no overlay has to remember it:
   *
   * - **Stacking** from the layer stack (`lib/ui/layerStack`): what opened last is on top; no z-index class to pick.
   *   `pinned` keeps a fixed z-index for the few layers that must stay over anything opened under them (the welcome).
   * - **Back**: while open (and not hidden) it registers with `backWhile`, so Android Back, the browser's back and
   *   Escape run `onClose`. Without `onClose` back leaves it alone (the welcome, the busy screen).
   * - **Dialog semantics**: `role="dialog"`, `aria-modal`, a name (`label`, else its first heading); the dialog layer
   *   (`lib/ui/dialogLayer`) makes the page behind inert, moves focus in, and owns Escape. An overlay never listens for
   *   Escape itself - two handlers each stepping back was how Escape on the session viewer also left the tab.
   * - `hidden` keeps it mounted but out of the way (not the top, no back entry); shown again, it is on top.
   * - `portal` moves it to `<body>`, for an overlay opened inside a transformed card (see `lib/ui/portal`).
   *
   * The look is the caller's: `class` is the layer's own classes (scrim or page background, layout).
   */
  import type { Snippet } from 'svelte';
  import { backWhile } from '../../lib/navigation/backStack.svelte';
  import { openLayer, zOf } from '../../lib/ui/layerStack.svelte';
  import { portal as portalAction } from '../../lib/ui/portal';

  let {
    label,
    onClose,
    name,
    pinned,
    hidden = false,
    portal = false,
    role = 'dialog',
    class: className = '',
    style = '',
    element = $bindable(),
    children,
    ...rest
  }: {
    /** The accessible name; without it the dialog layer names it after its first heading. */
    label?: string;
    /** What back (and Escape) does; leave it out for a layer back must not close. */
    onClose?: () => unknown;
    /** A name others can find it by (`zAbove('session')` for the floating timer). */
    name?: string;
    /** A fixed z-index instead of a place in the stack. */
    pinned?: number;
    hidden?: boolean;
    portal?: boolean;
    role?: string;
    class?: string;
    style?: string;
    element?: HTMLElement;
    children: Snippet;
    [key: string]: unknown;
  } = $props();

  // Opened when created (so it is on top from its first frame), closed when it goes.
  // svelte-ignore state_referenced_locally
  const layer = openLayer(null, { name, pinned, hidden, closable: !!onClose });
  $effect(() => () => layer.close());
  $effect(() => layer.attach(element ?? null));
  $effect(() => layer.setHidden(hidden));

  backWhile(() => !!onClose && !hidden, () => onClose?.());

  const maybePortal = (node: HTMLElement, on: boolean) => (on ? portalAction(node) : undefined);
</script>

<div
  bind:this={element}
  use:maybePortal={portal}
  {role}
  aria-modal="true"
  aria-label={label}
  class="fixed inset-0 {hidden ? 'hidden' : ''} {className}"
  style="z-index: {zOf(layer.id)};{style ? ` ${style}` : ''}"
  {...rest}
>
  {@render children()}
</div>
