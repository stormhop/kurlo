const GAP_PX = 10;
const EDGE_PX = 8;

export function placeFixedPopover(anchor: { left: number; top: number; bottom: number }, popover: { width: number; height: number }, viewport: { width: number; height: number }) {
  const left = Math.max(EDGE_PX, Math.min(anchor.left, viewport.width - popover.width - EDGE_PX));
  const below = anchor.bottom + GAP_PX;
  const top = below + popover.height > viewport.height - EDGE_PX && anchor.top - GAP_PX - popover.height >= EDGE_PX
    ? anchor.top - GAP_PX - popover.height
    : below;
  return { left, top };
}

export function fixedPopover(node: HTMLElement, { delay = 0 }: { delay?: number } = {}) {
  let frame = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const place = () => {
    const popover = node.querySelector<HTMLElement>(':scope > [role="tooltip"]');
    if (!popover) return;
    const anchor = node.getBoundingClientRect();
    popover.style.left = `${anchor.left}px`;
    popover.style.top = `${anchor.bottom + GAP_PX}px`;
    cancelAnimationFrame(frame);
    frame = requestAnimationFrame(() => {
      const { left, top } = placeFixedPopover(anchor, { width: popover.offsetWidth, height: popover.offsetHeight }, { width: window.innerWidth, height: window.innerHeight });
      popover.style.left = `${left}px`;
      popover.style.top = `${top}px`;
    });
  };
  const hide = () => {
    clearTimeout(timer);
    window.removeEventListener('scroll', hide, true);
    delete node.dataset.tipOpen;
  };
  const show = () => {
    if (!delay) {
      place();
      return;
    }
    if (node.dataset.tipOpen !== undefined) return;
    clearTimeout(timer);
    window.addEventListener('scroll', hide, true);
    timer = setTimeout(() => {
      node.dataset.tipOpen = '';
      place();
    }, delay);
  };
  node.addEventListener('pointerenter', show);
  node.addEventListener('focusin', show);
  if (delay) {
    node.addEventListener('pointermove', show);
    for (const type of ['pointerleave', 'pointerdown', 'focusout'] as const) node.addEventListener(type, hide);
  }
  return {
    destroy() {
      hide();
      cancelAnimationFrame(frame);
      node.removeEventListener('pointerenter', show);
      node.removeEventListener('focusin', show);
      node.removeEventListener('pointermove', show);
      for (const type of ['pointerleave', 'pointerdown', 'focusout'] as const) node.removeEventListener(type, hide);
    },
  };
}
