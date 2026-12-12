function wheelPixels(event: WheelEvent, node: HTMLElement): number {
  if (event.deltaMode === 1) return event.deltaY * (Number.parseFloat(getComputedStyle(node).lineHeight) || 16);
  if (event.deltaMode === 2) return event.deltaY * node.clientHeight;
  return event.deltaY;
}

export function canScrollBy(scrollTop: number, scrollHeight: number, clientHeight: number, delta: number): boolean {
  if (delta > 0) return scrollTop + clientHeight < scrollHeight - 1;
  if (delta < 0) return scrollTop > 0;
  return false;
}

function scrollableFrom(node: Element, delta: number): HTMLElement | null {
  for (let current: Element | null = node; current; current = current.parentElement) {
    if (!(current instanceof HTMLElement) || !canScrollBy(current.scrollTop, current.scrollHeight, current.clientHeight, delta)) continue;
    const overflow = getComputedStyle(current).overflowY;
    if (overflow === 'auto' || overflow === 'scroll') return current;
  }
  return null;
}

export function chainWheel(node: HTMLElement, selector?: string) {
  function onWheel(event: WheelEvent) {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    if (!(event.target instanceof Element)) return;
    const source = selector ? event.target.closest<HTMLElement>(selector) : node;
    if (!source || !node.contains(source)) return;
    const delta = wheelPixels(event, source);
    if (delta === 0 || canScrollBy(source.scrollTop, source.scrollHeight, source.clientHeight, delta)) return;
    const target = scrollableFrom(event.target, delta);
    if (!target || source.contains(target)) return;
    event.preventDefault();
    target.scrollTop += delta;
  }
  node.addEventListener('wheel', onWheel, { passive: false });
  return {
    destroy() {
      node.removeEventListener('wheel', onWheel);
    },
  };
}
