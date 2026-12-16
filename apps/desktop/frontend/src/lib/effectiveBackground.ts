export function colorAlpha(color: string): number {
  const value = color.trim().toLowerCase();
  if (!value || value === 'transparent') return 0;
  const slash = /\/\s*([\d.]+)(%?)\s*\)$/.exec(value);
  if (slash) return Number(slash[1]) / (slash[2] ? 100 : 1);
  const rgba = /^rgba?\(\s*[^,]+,\s*[^,]+,\s*[^,]+,\s*([\d.]+)(%?)\s*\)$/.exec(value);
  if (rgba) return Number(rgba[1]) / (rgba[2] ? 100 : 1);
  return 1;
}

export function backgroundLayers(node: Element | null, read: (element: Element) => string = element => getComputedStyle(element).backgroundColor): string[] {
  const layers: string[] = [];
  for (let current = node; current; current = current.parentElement) {
    const color = read(current);
    const alpha = colorAlpha(color);
    if (alpha <= 0) continue;
    layers.push(color);
    if (alpha >= 1) break;
  }
  return layers;
}

export function effectiveBackground(node: Element | null): string {
  const layers = backgroundLayers(node);
  if (!layers.length) return '';
  if (colorAlpha(layers[0]) >= 1) return layers[0];
  const canvas = document.createElement('canvas');
  canvas.width = 1;
  canvas.height = 1;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return layers[layers.length - 1];
  for (const color of [...layers].reverse()) {
    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
  }
  const [red, green, blue, alpha] = context.getImageData(0, 0, 1, 1).data;
  return `rgba(${red}, ${green}, ${blue}, ${Math.round((alpha / 255) * 1000) / 1000})`;
}

export function syncGutterBackground(editor: HTMLElement, scroller: HTMLElement): () => void {
  const apply = () => {
    const color = effectiveBackground(editor.parentElement);
    if (color) editor.style.setProperty('--cm-gutter-bg', color);
    else editor.style.removeProperty('--cm-gutter-bg');
  };
  let lastLeft = scroller.scrollLeft;
  const onScroll = () => {
    if (lastLeft === 0 && scroller.scrollLeft !== 0) apply();
    lastLeft = scroller.scrollLeft;
  };
  const frame = requestAnimationFrame(apply);
  const themeObserver = new MutationObserver(apply);
  themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-theme-variant'] });
  scroller.addEventListener('scroll', onScroll, { passive: true });
  apply();
  return () => {
    cancelAnimationFrame(frame);
    themeObserver.disconnect();
    scroller.removeEventListener('scroll', onScroll);
  };
}
