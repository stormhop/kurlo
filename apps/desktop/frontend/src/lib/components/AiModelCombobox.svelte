<script lang="ts">
  import Chevron from './Chevron.svelte';
  import BirdSpinner from './BirdSpinner.svelte';
  import { tick } from 'svelte';
  import type { AiConnectionModel } from '../backend';

  let {
    models = [],
    value = '',
    loading = false,
    error = '',
    ariaLabel = 'Model',
    placeholder = 'Choose a model',
    source = '',
    onOpen = () => {},
    onRetry,
    onChange = () => {},
  }: {
    models: AiConnectionModel[];
    value: string;
    loading?: boolean;
    error?: string;
    ariaLabel?: string;
    placeholder?: string;
    source?: string;
    onOpen?: () => void;
    onRetry?: () => void;
    onChange?: (value: string) => void;
  } = $props();

  const MENU_HEIGHT = 360;
  const MENU_WIDTH_REM = 28;
  let menuStyle = $state('');
  let open = $state(false);
  let upward = $state(false);
  let query = $state('');
  let fixedHeight = $state('');
  let menu = $state<HTMLDivElement>();
  let highlighted = $state(0);
  let wrap = $state<HTMLDivElement>();
  let search = $state<HTMLInputElement>();
  let trigger = $state<HTMLButtonElement>();

  const selected = $derived(models.find(model => model.id === value));
  const label = $derived(selected?.name || value);
  const filtered = $derived.by(() => {
    const terms = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return models;
    return models.filter(model => {
      const text = `${model.name} ${model.id}`.toLowerCase();
      return terms.every(term => text.includes(term));
    });
  });

  function clipBox(element: HTMLElement) {
    let box = { top: 0, bottom: window.innerHeight, left: 0, right: window.innerWidth };
    let node = element.parentElement;
    while (node && node !== document.body) {
      const style = getComputedStyle(node);
      if (style.overflowX !== 'visible' || style.overflowY !== 'visible') {
        const rect = node.getBoundingClientRect();
        const left = rect.left + node.clientLeft;
        const top = rect.top + node.clientTop;
        box = {
          top: Math.max(box.top, top),
          bottom: Math.min(box.bottom, top + node.clientHeight),
          left: Math.max(box.left, left),
          right: Math.min(box.right, left + node.clientWidth),
        };
      }
      node = node.parentElement;
    }
    return box;
  }

  function placeMenu(element: HTMLElement) {
    const rect = element.getBoundingClientRect();
    const box = clipBox(element);
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const gutter = rem * 0.5;
    const spaceRight = box.right - rect.left - gutter;
    const spaceLeft = rect.right - box.left - gutter;
    const anchorRight = spaceLeft > spaceRight;
    const width = Math.max(rect.width, Math.min(MENU_WIDTH_REM * rem, anchorRight ? spaceLeft : spaceRight));
    const below = box.bottom - rect.bottom - gutter;
    const above = rect.top - box.top - gutter;
    upward = below < MENU_HEIGHT && above > below;
    const height = Math.max(rem * 8, Math.min(MENU_HEIGHT, upward ? above : below));
    menuStyle = `${anchorRight ? 'left: auto; right: 0;' : 'left: 0; right: auto;'} width: ${width}px; max-height: ${height}px;`;
  }

  async function toggle() {
    open = !open;
    if (!open) return;
    query = '';
    onOpen();
    fixedHeight = loading ? `${MENU_HEIGHT}px` : '';
    await tick();
    search?.focus({ preventScroll: true });
  }

  function filterModels(value: string) {
    if (!fixedHeight && menu) fixedHeight = `${menu.getBoundingClientRect().height}px`;
    query = value;
  }

  function close() {
    open = false;
    trigger?.focus({ preventScroll: true });
  }

  function choose(model: AiConnectionModel) {
    close();
    onChange(model.id);
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
    } else if (event.key === 'ArrowDown' && filtered.length) {
      event.preventDefault();
      highlighted = Math.min(filtered.length - 1, highlighted + 1);
      void revealHighlighted();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      highlighted = Math.max(0, highlighted - 1);
      void revealHighlighted();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const model = filtered[highlighted];
      if (model) choose(model);
    }
  }

  async function revealHighlighted() {
    await tick();
    const item = wrap?.querySelector<HTMLElement>('.ai-combo-option.active');
    const list = item?.parentElement;
    if (!item || !list) return;
    const rect = item.getBoundingClientRect();
    const box = list.getBoundingClientRect();
    if (rect.top < box.top) list.scrollTop += Math.floor(rect.top - box.top);
    else if (rect.bottom > box.bottom) list.scrollTop += Math.ceil(rect.bottom - box.bottom);
  }

  $effect(() => {
    if (!open || loading) return;
    highlighted = query ? 0 : Math.max(0, models.findIndex(model => model.id === value));
    void revealHighlighted();
  });

  $effect(() => {
    if (!open || !wrap) return;
    const element = wrap;
    const update = () => placeMenu(element);
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  });

  function closeOnFocusOut(event: FocusEvent) {
    const next = event.relatedTarget;
    if (!(next instanceof Node) || wrap?.contains(next) || (wrap && next.contains(wrap))) return;
    open = false;
  }

  $effect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (event.target instanceof Node && wrap?.contains(event.target)) return;
      open = false;
    };
    window.addEventListener('mousedown', outside, true);
    return () => window.removeEventListener('mousedown', outside, true);
  });
</script>

<div class="ai-combo" bind:this={wrap} onfocusout={closeOnFocusOut}>
  <button class="field ai-combo-trigger" bind:this={trigger} type="button" aria-label={ariaLabel} aria-haspopup="listbox" aria-expanded={open} onclick={toggle}>
    <span class="ai-combo-value" class:ai-combo-placeholder={!label}>{label || placeholder}</span>
    <Chevron />
  </button>
  {#if open}
    <div
      class="ai-combo-menu"
      class:ai-combo-up={upward}
      bind:this={menu}
      style={menuStyle}
      style:height={fixedHeight || undefined}
      role="dialog"
      aria-label={ariaLabel}
      tabindex="-1"
      onkeydown={onKeydown}
      onwheel={event => event.stopPropagation()}
    >
      <input
        class="field ai-combo-search"
        bind:this={search}
        bind:value={() => query, filterModels}
        placeholder="Filter models…"
        aria-label="Filter models"
        autocomplete="off"
        spellcheck="false"
        autocorrect="off"
        autocapitalize="none"
      />
      {#if loading}
        <div class="ai-combo-loading">
          <span class="ai-combo-loading-text"><BirdSpinner size="0.875rem" label={source ? `Loading models from ${source}` : 'Loading models'} /></span>
          {#each [70, 52, 62] as width (width)}<span class="ai-combo-skeleton" style:width={`${width}%`}></span>{/each}
        </div>
      {:else if error}
        <div class="ai-combo-empty ai-combo-error" role="alert">
          <span>{error}</span>
          {#if onRetry}<button class="btn btn-secondary btn-sm" type="button" onclick={onRetry}>Try again</button>{/if}
        </div>
      {:else if !filtered.length}
        <div class="ai-combo-empty">{models.length ? 'No model matches.' : 'This connection listed no models.'}</div>
      {:else}
        <div class="ai-combo-list" role="listbox" aria-label="Models">
          {#each filtered as model, index (model.id)}
            <button
              class="ai-combo-option"
              class:active={index === highlighted}
              class:selected={model.id === value}
              role="option"
              aria-selected={model.id === value}
              type="button"
              onmousemove={() => (highlighted = index)}
              onclick={() => choose(model)}
            >
              <span class="ai-combo-option-main">
                <span class="ai-combo-option-name">{model.name}</span>
                {#if model.name !== model.id}<span class="ai-combo-option-id">{model.id}</span>{/if}
              </span>
              {#if model.recommended}
                <span class="ai-combo-tag ai-combo-tag-good">Recommended</span>
              {:else if model.weakTools}
                <span class="ai-combo-tag">No tools</span>
              {/if}
            </button>
          {/each}
        </div>
      {/if}
    </div>
  {/if}
</div>

<style>
  .ai-combo {
    position: relative;
    min-width: 0;
    width: 100%;
  }
  .ai-combo-trigger {
    width: 100%;
    display: flex;
    align-items: center;
    gap: var(--space-1-5);
    text-align: left;
    cursor: pointer;
    color: var(--text);
  }
  .ai-combo-trigger :global(svg) { flex: 0 0 auto; color: var(--text-3); }
  .ai-combo-value {
    flex: 1 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .ai-combo-placeholder { color: var(--text-3); }
  .ai-combo-menu {
    box-sizing: border-box;
    position: absolute;
    z-index: 30;
    top: calc(100% + var(--space-1));
    left: 0;
    width: 100%;
    display: flex;
    flex-direction: column;
    gap: var(--space-1-5);
    padding: var(--space-1-5);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--bg);
    box-shadow: var(--shadow-popover);
    overflow: hidden;
  }
  .ai-combo-up {
    top: auto;
    bottom: calc(100% + var(--space-1));
  }
  .ai-combo-search { width: 100%; flex: 0 0 auto; }
  .ai-combo-list {
    flex: 1 1 auto;
    min-height: 0;
    max-height: 20rem;
    padding-bottom: 1px;
    overflow-y: auto;
    scrollbar-gutter: stable;
    display: flex;
    flex-direction: column;
  }
  .ai-combo-option {
    display: flex;
    align-items: flex-start;
    gap: var(--space-2);
    width: 100%;
    padding: var(--space-1-5) var(--space-2);
    border: 0;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--text);
    text-align: left;
    cursor: pointer;
  }
  .ai-combo-option.active { background: var(--hover); }
  .ai-combo-option.selected .ai-combo-option-name { color: var(--accent-text); }
  .ai-combo-option-main {
    flex: 1 1 auto;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .ai-combo-option-name { line-height: 1.4; overflow-wrap: anywhere; }
  .ai-combo-option-id {
    word-break: break-all;
    line-height: 1.35;
    font-family: var(--font-mono);
    font-size: var(--text-caption);
    color: var(--text-3);
  }
  .ai-combo-tag {
    flex: 0 0 auto;
    margin-top: var(--space-0-5);
    font-size: var(--text-micro);
    padding: 0 var(--space-1-5);
    border-radius: var(--radius-sm);
    border: 1px solid var(--border);
    color: var(--text-3);
  }
  .ai-combo-tag-good {
    border-color: transparent;
    background: var(--accent-dim);
    color: var(--accent-badge-text);
  }
  .ai-combo-empty {
    display: flex;
    align-items: center;
    gap: var(--space-1-5);
    padding: var(--space-2);
    color: var(--text-2);
    font-size: var(--text-label);
  }
  .ai-combo-loading {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-2);
  }
  .ai-combo-loading-text {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1-5);
    color: var(--text-2);
    font-size: var(--text-label);
  }
  .ai-combo-skeleton {
    display: block;
    height: 0.625rem;
    border-radius: var(--radius-sm);
    background: var(--border-subtle);
    animation: ai-combo-pulse 1.2s ease-in-out infinite alternate;
  }
  @keyframes ai-combo-pulse { from { opacity: 0.45; } to { opacity: 1; } }
  @media (prefers-reduced-motion: reduce) { .ai-combo-skeleton { animation: none; } }
  .ai-combo-error {
    flex-direction: column;
    align-items: flex-start;
    color: var(--s5xx);
    overflow-wrap: anywhere;
    max-height: 10rem;
    overflow-y: auto;
  }
</style>
