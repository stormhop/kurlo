<script lang="ts">
  import type { RequestSortMode } from '../types/models';
  import CheckIcon from './CheckIcon.svelte';
  import MenuIcon from './MenuIcon.svelte';
  import TreeHeadMenu from './TreeHeadMenu.svelte';

  let { requestSortMode, setRequestSortMode, openPostmanImport, openPostmanReport, workspaceBlocked, anyOpen, canFold, toggleAll, deletedCount, openRecentlyDeleted, trigger = $bindable() }: {
    requestSortMode: RequestSortMode;
    setRequestSortMode: (mode: RequestSortMode) => void;
    openPostmanImport: () => void;
    openPostmanReport?: () => void;
    workspaceBlocked: boolean;
    anyOpen: boolean;
    canFold: boolean;
    toggleAll: () => void;
    deletedCount: number;
    openRecentlyDeleted: () => void;
    trigger?: HTMLButtonElement;
  } = $props();

  const modes = [{ value: 'manual', label: 'Manual' }, { value: 'name', label: 'By name' }] as const;
</script>

<TreeHeadMenu label="Collection tree menu" bind:trigger>
  {#snippet children(close)}
    <div class="menu-label">Sort requests</div>
    {#each modes as mode (mode.value)}
      <button class="menu-item app-select-option" class:active={requestSortMode === mode.value} type="button" role="menuitemradio" aria-checked={requestSortMode === mode.value} onclick={() => { setRequestSortMode(mode.value); close(); }}>
        <span class="app-select-check">{#if requestSortMode === mode.value}<CheckIcon />{/if}</span>
        <span>{mode.label}</span>
      </button>
    {/each}
    <div class="menu-separator" role="separator"></div>
    <button class="menu-item" type="button" role="menuitem" disabled={workspaceBlocked} onclick={() => { close(); openPostmanImport(); }}>
      <MenuIcon name="import" />Import collection…
    </button>
    {#if openPostmanReport}
      <button class="menu-item" type="button" role="menuitem" onclick={() => { close(); openPostmanReport?.(); }}>
        <MenuIcon name="docs" />Last Postman report
      </button>
    {/if}
    <div class="menu-separator" role="separator"></div>
    <button class="menu-item" type="button" role="menuitem" disabled={workspaceBlocked || !canFold} onclick={() => { close(); toggleAll(); }}>
      <MenuIcon name={anyOpen ? 'fold' : 'unfold'} />{anyOpen ? 'Collapse all' : 'Expand all'}
    </button>
    {#if deletedCount}
      <button class="menu-item" type="button" role="menuitem" disabled={workspaceBlocked} onclick={() => { close(); openRecentlyDeleted(); }}>
        <MenuIcon name="trash" />Recently deleted…
      </button>
    {/if}
  {/snippet}
</TreeHeadMenu>
