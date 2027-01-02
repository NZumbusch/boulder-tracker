/**
 * The stack of open overlays (sheets, full-screen modals, the drawer). It replaces the z-index classes that used to
 * decide what was on top (`z-[110]`, `z-[130]`, ... ten magic numbers) and that the dialog layer parsed out of class
 * strings to find "the top dialog".
 *
 * The rule is the one a person expects: **what opened last is on top.** Each open layer gets a z-index from its place
 * in the stack (`BASE`, `BASE + STEP`, ...), so a sheet opened from the session viewer sits over it, and a second sheet
 * over the first, with no level to pick. Two kinds of layer keep a fixed z-index instead (`pinned`): the first-run
 * welcome and the busy screen, which must stay over anything opened under them.
 *
 * A layer can be hidden while it stays mounted (the circuit runner steps aside for the session): hidden, it is not the
 * top; shown again, it moves to the top, because showing it is opening it again.
 *
 * `Dialog.svelte` is the only caller of `openLayer`; the dialog layer (`dialogLayer.ts`) reads `topLayer()`.
 */

import { untrack } from 'svelte';

/** z-index of the lowest layer; each layer above adds `STEP` (the odd numbers in between are for `zAbove`). */
export const BASE = 100;
export const STEP = 2;
/** The highest z-index a stacked layer gets, whatever the depth: under the tour (170) and the toast (190). */
export const CAP = 158;

interface Layer {
  id: number;
  el: HTMLElement | null;
  name?: string;
  pinned?: number;
  hidden: boolean;
  /** Back closes it (it has an `onClose`): Escape may step back only when the top layer is one of these. */
  closable: boolean;
}

export interface LayerHandle {
  readonly id: number;
  /** The element, once mounted (the dialog layer moves focus into it and makes the rest inert). */
  attach(el: HTMLElement | null): void;
  /** Hide (still mounted, not the top) or show again (moves to the top). */
  setHidden(hidden: boolean): void;
  close(): void;
}

let nextId = 1;
let layers = $state.raw<Layer[]>([]);

function zOfLayer(layer: Layer, list: Layer[]): number {
  if (layer.pinned !== undefined) return layer.pinned;
  const rank = list.filter((l) => l.pinned === undefined && l.id !== layer.id && list.indexOf(l) < list.indexOf(layer)).length;
  return Math.min(CAP, BASE + rank * STEP);
}

/** Opens a layer for `el`: it goes on top. `name` lets others find it (`zAbove`); `pinned` fixes its z-index. */
export function openLayer(el: HTMLElement | null, opts: { name?: string; pinned?: number; hidden?: boolean; closable?: boolean } = {}): LayerHandle {
  const layer: Layer = { id: nextId++, el, name: opts.name, pinned: opts.pinned, hidden: !!opts.hidden, closable: opts.closable ?? true };
  // Changes are made from components' effects: read the stack untracked, or the effect would depend on what it writes.
  const update = (fn: (list: Layer[]) => Layer[]) => untrack(() => (layers = fn(layers)));
  update((list) => [...list, layer]);
  const id = layer.id;
  return {
    id,
    attach(el: HTMLElement | null) {
      update((list) => (list.some((l) => l.id === id && l.el !== el) ? list.map((l) => (l.id === id ? { ...l, el } : l)) : list));
    },
    setHidden(hidden: boolean) {
      update((list) => {
        const current = list.find((l) => l.id === id);
        if (!current || current.hidden === hidden) return list;
        const moved = { ...current, hidden };
        // Shown again = opened again: to the top. Hidden: stays where it is.
        return hidden ? list.map((l) => (l.id === id ? moved : l)) : [...list.filter((l) => l.id !== id), moved];
      });
    },
    close() {
      update((list) => list.filter((l) => l.id !== id));
    },
  };
}

/** The z-index a layer has now (reactive: it changes as layers under it close). */
export function zOf(id: number): number {
  const layer = layers.find((l) => l.id === id);
  return layer ? zOfLayer(layer, layers) : BASE;
}

/** One above the named layer (the floating timer over the live session), or undefined when it is not open. */
export function zAbove(name: string): number | undefined {
  const layer = layers.findLast((l) => l.name === name && !l.hidden);
  return layer ? zOfLayer(layer, layers) + 1 : undefined;
}

/** The visible layer on top: the highest z-index, the later-opened on a tie. */
function top(): Layer | null {
  let best: Layer | null = null;
  let bestZ = -Infinity;
  for (const layer of layers) {
    if (layer.hidden) continue;
    const z = zOfLayer(layer, layers);
    if (z >= bestZ) {
      best = layer;
      bestZ = z;
    }
  }
  return best;
}

/** The element of the visible layer on top, or null. */
export function topLayer(): HTMLElement | null {
  return top()?.el ?? null;
}

/** Whether back closes the layer on top (false with nothing open, or a layer back must not close). */
export function topLayerClosable(): boolean {
  return top()?.closable ?? false;
}

/** How many layers are open and visible. */
export function openLayerCount(): number {
  return layers.filter((l) => !l.hidden).length;
}

/** Test hook. */
export function _resetLayersForTests() {
  layers = [];
  nextId = 1;
}
