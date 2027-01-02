import { describe, it, expect, beforeEach } from 'vitest';
import { openLayer, zOf, zAbove, topLayer, topLayerClosable, openLayerCount, _resetLayersForTests, BASE, STEP, CAP } from './layerStack.svelte';

const el = (name: string) => ({ name }) as unknown as HTMLElement;

describe('layer stack', () => {
  beforeEach(() => _resetLayersForTests());

  it('puts what opened last on top', () => {
    const a = openLayer(el('viewer'));
    const b = openLayer(el('sheet'));
    expect(zOf(a.id)).toBe(BASE);
    expect(zOf(b.id)).toBe(BASE + STEP);
    expect((topLayer() as unknown as { name: string }).name).toBe('sheet');
    b.close();
    expect((topLayer() as unknown as { name: string }).name).toBe('viewer');
    a.close();
    expect(topLayer()).toBeNull();
  });

  it('moves the layers above down when one under them closes', () => {
    const a = openLayer(el('a'));
    const b = openLayer(el('b'));
    const c = openLayer(el('c'));
    b.close();
    expect(zOf(a.id)).toBe(BASE);
    expect(zOf(c.id)).toBe(BASE + STEP);
  });

  it('keeps a pinned layer at its z-index and over the stack', () => {
    const welcome = openLayer(el('welcome'), { pinned: 180 });
    const sheet = openLayer(el('sheet'));
    expect(zOf(welcome.id)).toBe(180);
    expect(zOf(sheet.id)).toBe(BASE);
    expect((topLayer() as unknown as { name: string }).name).toBe('welcome');
  });

  it('never stacks past the cap', () => {
    const handles = Array.from({ length: 50 }, (_, i) => openLayer(el(`l${i}`)));
    expect(zOf(handles[49].id)).toBe(CAP);
    expect((topLayer() as unknown as { name: string }).name).toBe('l49');
  });

  it('skips a hidden layer and brings it to the top when it shows again', () => {
    const session = openLayer(el('session'));
    const runner = openLayer(el('runner'));
    runner.setHidden(true);
    expect((topLayer() as unknown as { name: string }).name).toBe('session');
    expect(openLayerCount()).toBe(1);
    const sheet = openLayer(el('sheet'));
    sheet.close();
    session.setHidden(true);
    session.setHidden(false);
    runner.setHidden(false);
    expect((topLayer() as unknown as { name: string }).name).toBe('runner');
    expect(zOf(runner.id)).toBeGreaterThan(zOf(session.id));
  });

  it('gives a companion the z-index just above a named layer', () => {
    expect(zAbove('session')).toBeUndefined();
    const session = openLayer(el('s'), { name: 'session' });
    expect(zAbove('session')).toBe(zOf(session.id) + 1);
    const sheet = openLayer(el('sheet'));
    expect(zAbove('session')!).toBeLessThan(zOf(sheet.id));
  });

  it('takes the element once it is mounted', () => {
    const h = openLayer(null);
    expect(topLayer()).toBeNull();
    h.attach(el('late'));
    expect((topLayer() as unknown as { name: string }).name).toBe('late');
  });

  it('says whether back closes the layer on top', () => {
    expect(topLayerClosable()).toBe(false);
    const sheet = openLayer(el('sheet'));
    expect(topLayerClosable()).toBe(true);
    const welcome = openLayer(el('welcome'), { pinned: 180, closable: false });
    expect(topLayerClosable()).toBe(false);
    welcome.close();
    sheet.close();
  });
});
