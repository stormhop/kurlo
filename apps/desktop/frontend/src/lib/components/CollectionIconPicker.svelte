<script lang="ts">
  import { tick } from 'svelte';
  import { trapFocus } from '../a11y';
  import { rowLeftScrollView } from '../floatingMenu';
  import { portal } from '../portal';
  import { collectionIcons, type CollectionIconDraft, type CollectionRef } from '../collectionIcons.svelte';
  import { collectionIconColors, collectionIconPaths, defaultAppearance, type CollectionAppearance } from '../collectionIconSet';
  import AddCloseIcon from './AddCloseIcon.svelte';
  import CheckIcon from './CheckIcon.svelte';
  import CollectionIcon from './CollectionIcon.svelte';

  let { collection, draft }: { collection: CollectionRef & { name: string }; draft: CollectionIconDraft } = $props();
  const colors = Object.keys(collectionIconColors) as CollectionAppearance['color'][];
  const icons = Object.keys(collectionIconPaths) as CollectionAppearance['icon'][];
  let error = $state(false);
  let row: HTMLElement;

  async function close(save = false) {
    if (save && !collectionIcons.save()) {
      error = true;
      return;
    }
    collectionIcons.draft = null;
    await tick();
    row.querySelector<HTMLButtonElement>('.folder-glyph, .collection-glyph, .folder-menu-btn, .collection-menu-btn')?.focus({ preventScroll: true });
  }

  function position(node: HTMLElement) {
    row = node.parentElement!;
    const list = row.closest('.collection-list');
    const container = portal(node);
    const editing = draft;
    function place() {
      const anchor = row.getBoundingClientRect();
      const bounds = node.getBoundingClientRect();
      const left = Math.min(anchor.right + 8, window.innerWidth - bounds.width - 4);
      const top = Math.min(anchor.top - bounds.height / 4, window.innerHeight - bounds.height - 4);
      node.style.left = Math.max(4, left) + 'px';
      node.style.top = Math.max(4, top) + 'px';
    }
    function dismissOutside(event: PointerEvent) {
      const target = event.target;
      if (!(target instanceof Element) || node.contains(target)) return;
      if (event.button === 0 && row.contains(target) && target.closest('.collection-glyph, .folder-glyph')) return;
      collectionIcons.draft = null;
    }
    function onScroll() {
      if (list && rowLeftScrollView(row.getBoundingClientRect(), list.getBoundingClientRect())) {
        collectionIcons.draft = null;
      } else {
        place();
      }
    }
    place();
    const observer = new ResizeObserver(place);
    observer.observe(node);
    observer.observe(row);
    window.addEventListener('resize', place);
    document.addEventListener('pointerdown', dismissOutside, true);
    list?.addEventListener('scroll', onScroll);
    return {
      destroy() {
        observer.disconnect();
        window.removeEventListener('resize', place);
        document.removeEventListener('pointerdown', dismissOutside, true);
        list?.removeEventListener('scroll', onScroll);
        container.destroy();
        if (collectionIcons.draft === editing) collectionIcons.draft = null;
      },
    };
  }

  function preview(value: CollectionAppearance) {
    error = false;
    if (collectionIcons.draft) collectionIcons.draft.value = value;
  }

  function onKeydown(event: KeyboardEvent) {
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      void close();
      return;
    }
    const target = event.target;
    if (!(target instanceof HTMLButtonElement)) return;
    const group = target.closest('[role="group"]');
    if (!group) return;
    const step = group.classList.contains('icons') ? 6 : 1;
    const delta = { ArrowRight: 1, ArrowLeft: -1, ArrowDown: step, ArrowUp: -step }[event.key];
    if (!delta) return;
    event.preventDefault();
    const options = Array.from(group.querySelectorAll('button'));
    options[(options.indexOf(target) + delta + options.length) % options.length].focus();
  }
</script>

<div class="menu icon-picker" use:position use:trapFocus={{ restoreFocus: false }} role="dialog" aria-label={collection.folderPath ? 'Folder icon and color' : 'Collection icon and color'} tabindex="-1" onkeydown={onKeydown}>
  <div class="picker-head">
    <CollectionIcon {collection} size="1.1875rem" />
    <span>{collection.name}</span>
    <button class="btn btn-ghost btn-icon btn-xs" type="button" aria-label="Cancel" onclick={() => close()}><AddCloseIcon /></button>
  </div>
  <div class="picker-label">Color</div>
  <div class="colors" role="group" aria-label="Color">
    {#each colors as color (color)}
      <button class="btn btn-icon swatch" type="button" style:--swatch={collectionIconColors[color]} aria-label={color[0].toUpperCase() + color.slice(1)} aria-pressed={draft.value.color === color} tabindex={draft.value.color === color ? 0 : -1} onclick={() => preview({ ...draft.value, color })}>
        <span>{#if draft.value.color === color}<CheckIcon />{/if}</span>
      </button>
    {/each}
  </div>
  <div class="picker-label">Icon</div>
  <div class="icons" role="group" aria-label="Icon">
    {#each icons as icon (icon)}
      <button class="btn btn-icon" type="button" data-autofocus={draft.value.icon === icon ? '' : undefined} aria-label={icon} aria-pressed={draft.value.icon === icon} tabindex={draft.value.icon === icon ? 0 : -1} onclick={() => preview({ ...draft.value, icon })}>
        <svg width="1.125rem" height="1.125rem" style:color={draft.value.icon === icon ? collectionIconColors[draft.value.color] : undefined} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d={collectionIconPaths[icon]} />
        </svg>
      </button>
    {/each}
  </div>
  {#if error}<div class="error" role="alert">Could not save this icon on this device.</div>{/if}
  <div class="picker-foot">
    <button class="btn btn-ghost btn-sm" type="button" onclick={() => preview({ ...defaultAppearance })}>Reset to default</button>
    <button class="btn btn-primary btn-sm" type="button" onclick={() => close(true)}>Done</button>
  </div>
</div>

<style>
  .icon-picker {
    position: fixed;
    z-index: 300;
    width: 18.5rem;
    max-width: calc(100vw - var(--space-2));
    max-height: calc(100vh - var(--space-2));
    overflow: auto;
    padding: var(--space-3);
    font-size: var(--text-body);
    font-weight: var(--weight-medium);
  }

  .picker-head, .picker-foot, .colors {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .picker-head {
    gap: var(--space-2);
  }

  .picker-head span {
    flex: 1;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .picker-label, .error {
    color: var(--text-2);
    font-size: var(--text-label);
    margin: var(--space-3) 0 var(--space-2);
  }

  .error {
    color: var(--danger);
  }

  .colors {
    flex-wrap: wrap;
  }

  .swatch {
    width: 1.625rem;
    height: 1.625rem;
    border-radius: var(--radius-full);
  }

  .swatch[aria-pressed=true] {
    border-color: var(--swatch, var(--text-2));
    background: transparent;
  }

  .swatch span {
    display: grid;
    place-items: center;
    width: 1.125rem;
    height: 1.125rem;
    border-radius: var(--radius-full);
    background: var(--swatch, var(--text-2));
    color: var(--modal-bg);
  }

  .icons {
    display: grid;
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: var(--space-1);
  }

  .icons .btn {
    width: 100%;
    height: 2.125rem;
    color: var(--text-2);
  }

  .icons .btn[aria-pressed=true] {
    background: var(--accent-dim);
    border-color: var(--accent-text);
  }

  .picker-foot {
    border-top: 1px solid var(--border);
    margin: var(--space-3) calc(-1 * var(--space-3)) calc(-1 * var(--space-1));
    padding: var(--space-2) var(--space-3) 0;
  }
</style>
