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

export type WheelBox = {
  overflow: string;
  overscroll: string;
  position: string;
  scroll: number;
  scrollSize: number;
  clientSize: number;
};

export type WheelStep = 'scrolls' | 'stops' | 'blocks' | 'passes';

export function wheelStep(box: WheelBox, delta: number): WheelStep {
  if (box.overflow === 'visible' || box.overflow === 'clip') return 'passes';
  const userScrollable = box.overflow === 'auto' || box.overflow === 'scroll';
  if (userScrollable && box.scrollSize > box.clientSize + 1) {
    return canScrollBy(box.scroll, box.scrollSize, box.clientSize, delta) ? 'scrolls' : 'stops';
  }
  return box.overscroll === 'none' || box.overscroll === 'contain' ? 'blocks' : 'passes';
}

export function wheelChainTarget(boxes: WheelBox[], delta: number): number {
  let blocked = false;
  for (let index = 0; index < boxes.length; index += 1) {
    const step = wheelStep(boxes[index], delta);
    if (step === 'scrolls') return blocked ? index : -1;
    if (step === 'stops') return -1;
    if (step === 'blocks') blocked = true;
    if (boxes[index].position === 'fixed') return -1;
  }
  return -1;
}

function wheelBox(node: HTMLElement, vertical: boolean): WheelBox {
  const style = getComputedStyle(node);
  return {
    overflow: vertical ? style.overflowY : style.overflowX,
    overscroll: vertical ? style.overscrollBehaviorY : style.overscrollBehaviorX,
    position: style.position,
    scroll: vertical ? node.scrollTop : node.scrollLeft,
    scrollSize: vertical ? node.scrollHeight : node.scrollWidth,
    clientSize: vertical ? node.clientHeight : node.clientWidth,
  };
}

export function installClippedWheelChain(win: Window = window): () => void {
  function onWheel(event: WheelEvent) {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (!(event.target instanceof Element)) return;
    const vertical = Math.abs(event.deltaY) >= Math.abs(event.deltaX);
    const nodes: HTMLElement[] = [];
    for (let current: Element | null = event.target; current && current !== win.document.body; current = current.parentElement) {
      if (current instanceof HTMLElement) nodes.push(current);
    }
    const first = nodes[0];
    if (!first) return;
    const raw = vertical ? event.deltaY : event.deltaX;
    const delta = event.deltaMode === 1 ? raw * (Number.parseFloat(getComputedStyle(first).lineHeight) || 16) : event.deltaMode === 2 ? raw * (vertical ? first.clientHeight : first.clientWidth) : raw;
    if (delta === 0) return;
    const index = wheelChainTarget(nodes.map(node => wheelBox(node, vertical)), delta);
    if (index < 0) return;
    event.preventDefault();
    if (vertical) nodes[index].scrollTop += delta;
    else nodes[index].scrollLeft += delta;
  }
  win.addEventListener('wheel', onWheel, { passive: false });
  return () => win.removeEventListener('wheel', onWheel);
}
