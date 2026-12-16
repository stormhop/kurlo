import { describe, expect, it } from 'vitest';
import { backgroundLayers, colorAlpha } from '../lib/effectiveBackground';

describe('colorAlpha', () => {
  it('reads the alpha of computed colours in every syntax', () => {
    expect(colorAlpha('rgb(10, 20, 30)')).toBe(1);
    expect(colorAlpha('rgba(10, 20, 30, 0.5)')).toBe(0.5);
    expect(colorAlpha('rgba(0, 0, 0, 0)')).toBe(0);
    expect(colorAlpha('transparent')).toBe(0);
    expect(colorAlpha('color(srgb 0.1 0.2 0.3 / 0.25)')).toBe(0.25);
    expect(colorAlpha('oklab(0.5 0.1 0.1 / 40%)')).toBe(0.4);
    expect(colorAlpha('color(srgb 0.1 0.2 0.3)')).toBe(1);
  });
});

describe('backgroundLayers', () => {
  it('collects see-through backgrounds up to the first solid one', () => {
    const node = (parentElement: Element | null) => ({ parentElement }) as unknown as Element;
    const root = node(null);
    const panel = node(root);
    const card = node(panel);
    const editor = node(card);
    const colors = new Map<Element, string>([[root, 'rgb(1, 1, 1)'], [panel, 'rgb(2, 2, 2)'], [card, 'rgba(255, 255, 255, 0.5)'], [editor, 'rgba(0, 0, 0, 0)']]);
    expect(backgroundLayers(editor, element => colors.get(element) ?? '')).toEqual(['rgba(255, 255, 255, 0.5)', 'rgb(2, 2, 2)']);
  });
});
