export function centeredScrollOffset(scroll: number, viewport: number, start: number, size: number): number {
  if (start >= scroll && start + size <= scroll + viewport) return scroll;
  return Math.max(0, Math.round(start - (viewport - size) / 2));
}

export function nearestScrollOffset(scroll: number, viewport: number, start: number, size: number): number {
  if (start < scroll) return Math.max(0, Math.round(start));
  if (start + size > scroll + viewport) return Math.max(0, Math.round(start + size - viewport));
  return scroll;
}

export function scrollIntoViewWithin(container: HTMLElement, target: HTMLElement) {
  const box = container.getBoundingClientRect();
  const rect = target.getBoundingClientRect();
  const top = rect.top - box.top - container.clientTop + container.scrollTop;
  const left = rect.left - box.left - container.clientLeft + container.scrollLeft;
  const nextTop = centeredScrollOffset(container.scrollTop, container.clientHeight, top, rect.height);
  const nextLeft = nearestScrollOffset(container.scrollLeft, container.clientWidth, left, rect.width);
  if (nextTop !== container.scrollTop) container.scrollTop = nextTop;
  if (nextLeft !== container.scrollLeft) container.scrollLeft = nextLeft;
}
