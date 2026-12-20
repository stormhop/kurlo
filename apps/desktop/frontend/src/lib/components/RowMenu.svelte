<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { focusFirstMenuItem, handleMenuKeydown } from '../menuKeyboard';

  type RowMenuItem = { label: string; hint?: string; icon?: Snippet; danger?: boolean; separator?: boolean; onselect: () => void };

  let {
    label,
    items,
    text = '',
  }: {
    label: string;
    items: RowMenuItem[];
    text?: string;
  } = $props();

  let open = $state(false);
  let trigger = $state<HTMLButtonElement>();
  let menu = $state<HTMLDivElement>();

  async function toggle() {
    open = !open;
    if (!open) return;
    await tick();
    focusFirstMenuItem(menu);
  }

  function close(focus = true) {
    open = false;
    if (focus) trigger?.focus();
  }

  function pick(item: RowMenuItem) {
    close(false);
    item.onselect();
  }

  $effect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      const target = event.target;
      if (target instanceof Node && (menu?.contains(target) || trigger?.contains(target))) return;
      open = false;
    };
    window.addEventListener('mousedown', outside, true);
    window.addEventListener('blur', () => (open = false), { once: true });
    return () => window.removeEventListener('mousedown', outside, true);
  });
</script>

<div class="row-menu">
  {#if text}
    <button class="btn btn-secondary btn-sm row-menu-text" type="button" bind:this={trigger} aria-haspopup="menu" aria-expanded={open} onclick={() => void toggle()}>
      <svg width="0.75rem" height="0.75rem" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>
      {text}
    </button>
  {:else}
    <button class="btn btn-ghost btn-icon btn-sm row-menu-dots" type="button" bind:this={trigger} aria-label={label} aria-haspopup="menu" aria-expanded={open} onclick={() => void toggle()}>
      <svg width="0.875rem" height="0.875rem" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="3" cy="8" r="1.25"/><circle cx="8" cy="8" r="1.25"/><circle cx="13" cy="8" r="1.25"/></svg>
    </button>
  {/if}
  {#if open}
    <div class="menu row-menu-list" role="menu" aria-label={label} tabindex="-1" bind:this={menu} onkeydown={event => handleMenuKeydown(event, close)}>
      {#each items as item (item.label)}
        {#if item.separator}<div class="menu-separator" role="separator"></div>{/if}
        <button class="menu-item" class:danger={item.danger} class:row-menu-rich={item.hint} class:with-icon={item.icon} type="button" role="menuitem" onclick={() => pick(item)}>
          {@render item.icon?.()}
          {#if item.hint}
            <span class="row-menu-label">{item.label}</span>
            <span class="row-menu-hint">{item.hint}</span>
          {:else}
            {item.label}
          {/if}
        </button>
      {/each}
    </div>
  {/if}
</div>

<style>
  .row-menu { position: relative; display: inline-flex; }
  .row-menu-text { gap: var(--space-1-5); }
  .row-menu-dots { color: var(--text-3); }
  .row-menu-dots:hover, .row-menu-dots[aria-expanded='true'] { color: var(--text); }
  .row-menu-list {
    position: absolute;
    z-index: 40;
    top: calc(100% + var(--space-1));
    right: 0;
    min-width: 11rem;
  }
  .row-menu-rich {
    flex-direction: column;
    align-items: flex-start;
    gap: 0;
    min-width: 16rem;
    padding-block: var(--space-1-5);
    white-space: normal;
  }
  .row-menu-rich.with-icon {
    display: grid;
    grid-template-columns: 1rem minmax(0, 1fr);
    column-gap: var(--space-2);
    text-align: left;
  }
  .row-menu-rich.with-icon > :global(:first-child) {
    grid-row: span 2;
    align-self: center;
  }
  .row-menu-label { color: var(--text); }
  .row-menu-hint { color: var(--text-3); font-size: var(--text-label); line-height: var(--leading-normal); }
</style>
