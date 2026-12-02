<script lang="ts">
  import { tick } from 'svelte';
  import { floatingMenu } from '../floatingMenu';
  import { focusFirstMenuItem, handleMenuKeydown } from '../menuKeyboard';
  import { editorVm } from '../stores/editorVm';
  import type { RequestHistoryEntry } from '../types/models';
  import { historyDayLabel, localDateKey, statusClass } from '../utils';

  const vm = editorVm();

  let open = $state(false);
  let root = $state<HTMLDivElement>();
  let trigger = $state<HTMLButtonElement>();
  let menu = $state<HTMLDivElement>();
  let runs = $derived(vm.requestRuns(vm.activeRequestId));

  $effect(() => {
    vm.activeRequestId;
    open = false;
  });

  async function toggle() {
    open = !open;
    if (!open) return;
    await tick();
    focusFirstMenuItem(menu);
  }

  function close() {
    open = false;
    trigger?.focus();
  }

  function sentAt(entry: RequestHistoryEntry) {
    const time = new Date(entry.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
    return `${historyDayLabel(localDateKey(entry.createdAt))}, ${time}`;
  }

  function show(entry: RequestHistoryEntry) {
    open = false;
    void vm.openHistoryDetail(entry.id);
  }
</script>

<svelte:window onpointerdown={event => { if (open && event.target instanceof Node && !root?.contains(event.target)) open = false; }} />

{#if runs.length}
  <div class="request-runs" bind:this={root} onfocusout={event => { if (event.relatedTarget instanceof Node && !root?.contains(event.relatedTarget)) open = false; }}>
    <button class="btn btn-ghost btn-sm request-runs-trigger" type="button" bind:this={trigger} aria-label="Request runs" aria-haspopup="menu" aria-expanded={open} onclick={toggle}>
      <svg width="0.8125rem" height="0.8125rem" viewBox="0 0 13 13" fill="none" aria-hidden="true">
        <circle cx="6.5" cy="6.5" r="5" stroke="currentColor" stroke-width="1.2"/>
        <path d="M6.5 3.6v3.1l2 1.2" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
      </svg>
      Runs
    </button>
    {#if open}
      <div class="menu request-runs-menu" role="menu" tabindex="-1" aria-label="Request runs" bind:this={menu} use:floatingMenu={'end'} onkeydown={event => handleMenuKeydown(event, close)}>
        {#each runs as entry (entry.id)}
          <button class="menu-item request-run" type="button" role="menuitem" onclick={() => show(entry)}>
            <span class="request-run-status {entry.statusCode ? statusClass(entry.statusCode) : ''}">{entry.statusCode || entry.status || 'No response'}</span>
            <span class="request-run-time">{sentAt(entry)}</span>
            <span class="request-run-duration">{Math.round(entry.duration)} ms</span>
          </button>
        {/each}
      </div>
    {/if}
  </div>
{/if}

<style>
  .request-runs {
    position: relative;
    flex-shrink: 0;
    margin-left: auto;
  }
  .request-runs + :global(.save-actions) {
    margin-left: 0;
  }
  .request-runs-trigger {
    gap: var(--space-1);
  }
  .request-runs-menu {
    z-index: 60;
    width: 19rem;
  }
  .request-run {
    display: grid;
    grid-template-columns: minmax(2.5rem, auto) minmax(0, 1fr) auto;
    gap: var(--space-2);
    width: 100%;
    height: 1.75rem;
    font-variant-numeric: tabular-nums;
  }
  .request-run-status {
    overflow: hidden;
    background: transparent;
    font-weight: var(--weight-medium);
    text-overflow: ellipsis;
  }
  .request-run-time {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .request-run-duration {
    color: var(--text-3);
  }
</style>
