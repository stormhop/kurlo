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

function scrollableAncestor(node: HTMLElement, delta: number): HTMLElement | null {
  for (let parent = node.parentElement; parent; parent = parent.parentElement) {
    const overflow = getComputedStyle(parent).overflowY;
    if ((overflow === 'auto' || overflow === 'scroll') && canScrollBy(parent.scrollTop, parent.scrollHeight, parent.clientHeight, delta)) return parent;
  }
  return null;
}

export function chainWheel(node: HTMLElement) {
  function onWheel(event: WheelEvent) {
    if (event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
    const delta = wheelPixels(event, node);
    if (delta === 0 || canScrollBy(node.scrollTop, node.scrollHeight, node.clientHeight, delta)) return;
    const target = scrollableAncestor(node, delta);
    if (!target) return;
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
