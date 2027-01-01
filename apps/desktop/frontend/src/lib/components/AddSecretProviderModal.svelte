<script lang="ts">
  import AddCloseIcon from './AddCloseIcon.svelte';
  import ProviderLogo from './ProviderLogo.svelte';
  import { trapFocus } from '../a11y';
  import { portal } from '../portal';
  import { SECRET_PROVIDER_TYPES, type SecretProviderType } from '../secretProviderTypes';

  let { onChoose, onDismiss }: { onChoose: (type: SecretProviderType) => void; onDismiss: () => void } = $props();
  let selected = $state<SecretProviderType>('vault');
  let grid = $state<HTMLDivElement>();
  let moreAbove = $state(false);
  let moreBelow = $state(false);

  function updateScrollHints() {
    if (!grid) return;
    moreAbove = grid.scrollTop > 1;
    moreBelow = grid.scrollTop + grid.clientHeight < grid.scrollHeight - 1;
  }

  $effect(() => {
    const element = grid;
    if (!element) return;
    updateScrollHints();
    const observer = new ResizeObserver(updateScrollHints);
    observer.observe(element);
    return () => observer.disconnect();
  });

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      onDismiss();
      return;
    }
    if (!grid || !(event.target instanceof HTMLButtonElement) || !grid.contains(event.target)) return;
    const tiles = Array.from(grid.querySelectorAll<HTMLButtonElement>('[role="radio"]'));
    const current = tiles.indexOf(event.target);
    let next: number;
    if (event.key === 'Home') next = 0;
    else if (event.key === 'End') next = tiles.length - 1;
    else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (current + tiles.length - 1) % tiles.length;
    else if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (current + 1) % tiles.length;
    else return;
    event.preventDefault();
    event.stopPropagation();
    selected = SECRET_PROVIDER_TYPES[next].type;
    tiles[next].focus();
    tiles[next].scrollIntoView({ block: 'nearest' });
  }
</script>

<div class="dialog-backdrop" role="presentation" use:portal onmousedown={(event) => event.target === event.currentTarget && onDismiss()} onkeydown={onKeydown}>
  <div class="modal secret-add-modal" role="dialog" aria-modal="true" aria-labelledby="secret-add-title" tabindex="-1" use:trapFocus>
    <div class="modal-head dialog-head">
      <div>
        <h2 class="modal-title" id="secret-add-title">Add a secret provider</h2>
        <p class="secret-modal-sub">Choose where the values live. You link variables to it in an environment.</p>
      </div>
      <button type="button" class="btn btn-ghost btn-icon dialog-close" onclick={onDismiss} data-combo="Escape" aria-label="Close dialog"><AddCloseIcon /></button>
    </div>
    <div class="secret-type-grid" class:more-above={moreAbove} class:more-below={moreBelow} role="radiogroup" aria-label="Provider type" bind:this={grid} onscroll={updateScrollHints}>
      {#each SECRET_PROVIDER_TYPES as item (item.type)}
        <button class="secret-type-tile" class:active={selected === item.type} type="button" role="radio" tabindex={selected === item.type ? 0 : -1} aria-checked={selected === item.type} onclick={() => (selected = item.type)} ondblclick={() => onChoose(item.type)} data-autofocus={item.type === 'vault' ? '' : undefined}>
          <ProviderLogo type={item.type} size="lg" />
          <span class="secret-type-text">
            <span class="secret-type-name">{item.name}</span>
            <span class="secret-type-desc">{item.description}</span>
          </span>
        </button>
      {/each}
    </div>
    <p class="secret-modal-note">Kurlo talks to each service over its API or its official CLI. No credentials go into workspace.yml.</p>
    <div class="modal-foot dialog-actions">
      <button class="btn btn-secondary btn-lg" type="button" onclick={onDismiss}>Cancel</button>
      <button class="btn btn-primary btn-lg" type="button" onclick={() => onChoose(selected)}>Continue</button>
    </div>
  </div>
</div>
