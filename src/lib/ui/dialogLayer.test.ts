import { describe, it, expect, beforeEach } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { onEscape } from './dialogLayer.svelte';
import { openLayer, _resetLayersForTests } from './layerStack.svelte';

const key = (k: string, prevented = false) => {
  let defaultPrevented = prevented;
  return {
    key: k,
    get defaultPrevented() { return defaultPrevented; },
    preventDefault() { defaultPrevented = true; },
  } as unknown as KeyboardEvent;
};

describe('Escape belongs to the dialog layer', () => {
  beforeEach(() => _resetLayersForTests());

  it('takes Escape when a layer back can close is on top, and marks it handled', () => {
    openLayer(null, { closable: true });
    const e = key('Escape');
    onEscape(e);
    expect(e.defaultPrevented).toBe(true);
  });

  it('leaves Escape alone with nothing open, under a layer back must not close, and when something took it first', () => {
    const nothing = key('Escape');
    onEscape(nothing);
    expect(nothing.defaultPrevented).toBe(false);

    openLayer(null, { closable: false });
    const welcome = key('Escape');
    onEscape(welcome);
    expect(welcome.defaultPrevented).toBe(false);

    _resetLayersForTests();
    openLayer(null, { closable: true });
    const other = key('Enter');
    onEscape(other);
    expect(other.defaultPrevented).toBe(false);
  });
});

/*
 * Every overlay is a `Dialog` (or a `Sheet`, which is one): its stacking comes from the layer stack and Escape from
 * the dialog layer. A hand-made `fixed inset-0 z-[…]` overlay, or an overlay listening for Escape to close itself,
 * brings back the two bugs this replaced (the top found from class names; Escape stepping back twice).
 */
const COMPONENTS = resolve(__dirname, '../../components');
function svelteFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? svelteFiles(path) : name.endsWith('.svelte') ? [path] : [];
  });
}
const sources = svelteFiles(COMPONENTS).map((p) => ({ file: relative(COMPONENTS, p).replaceAll('\\', '/'), text: readFileSync(p, 'utf8') }));

describe('overlays go through Dialog', () => {
  it('has no hand-made full-screen overlay with a z-index class', () => {
    // The tour points at the page and is not a dialog: it keeps its own layer over everything.
    const allowed = new Set(['tour/TourOverlay.svelte']);
    const found = sources.filter(({ file, text }) => !allowed.has(file) && /class="[^"]*\bfixed inset-0\b[^"]*\bz-\[\d+\]/.test(text)).map((s) => s.file);
    expect(found).toEqual([]);
  });

  it('has no overlay closing itself on Escape', () => {
    const found = sources
      .filter(({ text }) => /<svelte:window[^>]*onkeydown[\s\S]{0,200}Escape/.test(text))
      .map((s) => s.file);
    expect(found).toEqual([]);
  });
});
