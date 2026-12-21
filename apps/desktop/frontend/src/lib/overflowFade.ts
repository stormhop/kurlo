import { horizontalWheel } from './horizontalWheel';

export function overflowFade(node: HTMLElement) {
  let selected: Element | null = null;

  function update() {
    const end = node.scrollWidth - node.clientWidth;
    node.toggleAttribute('data-fade-start', node.scrollLeft > 1);
    node.toggleAttribute('data-fade-end', node.scrollLeft < end - 1);
  }

  function reveal(tab: Element) {
    if (node.scrollWidth > node.clientWidth) {
      const box = node.getBoundingClientRect();
      const target = tab.getBoundingClientRect();
      const margin = 2 * (Number.parseFloat(getComputedStyle(document.documentElement).fontSize) || 16);
      if (target.left < box.left + margin) node.scrollLeft -= box.left + margin - target.left;
      else if (target.right > box.right - margin) node.scrollLeft += target.right - box.right + margin;
    }
    update();
  }

  function revealSelected() {
    const tab = node.querySelector('[role="tab"][aria-selected="true"]');
    if (tab && tab !== selected) reveal(tab);
    else update();
    selected = tab;
  }

  function onFocus(event: FocusEvent) {
    const tab = event.target instanceof Element ? event.target.closest('[role="tab"]') : null;
    if (tab?.matches(':focus-visible')) reveal(tab);
  }

  const wheel = horizontalWheel(node, update);
  const resize = new ResizeObserver(() => {
    selected = null;
    revealSelected();
  });
  const mutations = new MutationObserver(revealSelected);
  resize.observe(node);
  mutations.observe(node, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-selected'] });
  node.addEventListener('scroll', update, { passive: true });
  node.addEventListener('focusin', onFocus);
  revealSelected();

  return {
    destroy() {
      wheel.destroy();
      resize.disconnect();
      mutations.disconnect();
      node.removeEventListener('scroll', update);
      node.removeEventListener('focusin', onFocus);
    },
  };
}
