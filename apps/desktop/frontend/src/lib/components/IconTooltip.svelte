<script lang="ts">
  import { onMount } from 'svelte';
  import { placeFixedPopover } from '../fixedPopover';
  import { vm } from '../stores/app.svelte';
  import type { ShortcutId } from '../types/models';
  import Keycaps from './Keycaps.svelte';

  let anchor = $state<HTMLElement>();
  let tip = $state<HTMLElement>();
  let shortcut = $derived(anchor?.matches('.saved-request-tab.active .tab-close')
    ? 'close-tab'
    : anchor?.dataset.shortcut as ShortcutId | undefined);
  let combo = $derived(shortcut ? vm.shortcutCombo(shortcut) : anchor?.dataset.combo ?? '');

  function control(target: EventTarget | null) {
    if (!(target instanceof Element)) return null;
    const button = target.closest<HTMLElement>('button, a, [role="button"]');
    if (button) return button.hasAttribute('aria-label') ? button : null;
    return target.closest<HTMLElement>('span[role="img"][aria-label]:not(.keycaps)');
  }

  onMount(() => {
    const controller = new AbortController();
    const options = { capture: true, signal: controller.signal };
    let timer: ReturnType<typeof setTimeout>;
    let current: HTMLElement | null = null;

    function hide() {
      clearTimeout(timer);
      current = null;
      anchor = undefined;
    }

    function enter(event: PointerEvent | FocusEvent) {
      const button = control(event.target);
      if (!button || current === button) return;
      hide();
      if ('pointerType' in event ? event.pointerType === 'touch' || event.buttons : !button.matches(':focus-visible')) return;
      if (button.querySelector('[role="tooltip"]') || button.closest('[aria-hidden="true"], [inert]')) return;
      if (button.matches('.theme-menu-scrim')) return;
      if (!button.matches('.btn-icon, .activity-rail-btn, .status-bar button, [data-shortcut], [data-combo]') &&
          /[\p{L}\p{N}]/u.test(button.innerText)) return;
      current = button;
      timer = setTimeout(() => {
        if (button.isConnected && button.getClientRects().length) anchor = button;
      }, 400);
    }

    function leave(event: PointerEvent | FocusEvent) {
      if (current && control(event.target) === current && control(event.relatedTarget) !== current) hide();
    }

    document.addEventListener('pointerover', enter, options);
    document.addEventListener('pointerout', leave, options);
    document.addEventListener('focusin', enter, options);
    document.addEventListener('focusout', leave, options);
    document.addEventListener('pointerdown', hide, options);
    document.addEventListener('keydown', hide, options);
    document.addEventListener('scroll', hide, options);
    window.addEventListener('resize', hide, options);
    window.addEventListener('blur', hide, { signal: controller.signal });
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  });

  $effect(() => {
    if (!tip || !anchor) return;
    const observer = new ResizeObserver(() => {
      if (!anchor?.getClientRects().length) anchor = undefined;
    });
    observer.observe(anchor);
    const rect = anchor.getBoundingClientRect();
    const size = tip.getBoundingClientRect();
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const position = placeFixedPopover({
      left: rect.left + (rect.width - size.width) / 2, top: rect.top, bottom: rect.bottom,
    }, size, viewport);
    if (anchor.closest('.activity-rail')) {
      position.left = rect.right + 8;
      position.top = rect.top + (rect.height - size.height) / 2;
    }
    tip.style.left = Math.max(8, Math.min(position.left, viewport.width - size.width - 8)) + 'px';
    tip.style.top = Math.max(8, Math.min(position.top, viewport.height - size.height - 8)) + 'px';
    return () => observer.disconnect();
  });
</script>

{#if anchor}
  <div class="icon-tooltip" role="tooltip" bind:this={tip}>
    <span>{anchor.getAttribute('aria-label')}</span>
    {#if combo}<Keycaps {combo} runtime={vm.appRuntime} />{/if}
  </div>
{/if}

<style>
  .icon-tooltip {
    position: fixed;
    inset: 0 auto auto 0;
    z-index: 1300;
    pointer-events: none;
    display: flex;
    align-items: center;
    gap: var(--space-2);
    width: max-content;
    max-width: min(24rem, calc(100vw - 1rem));
    overflow-wrap: anywhere;
    padding: var(--space-1-5) var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--surface);
    box-shadow: var(--shadow-popover);
    color: var(--text);
    font-size: var(--text-label);
    line-height: var(--leading-tight);
  }
</style>
