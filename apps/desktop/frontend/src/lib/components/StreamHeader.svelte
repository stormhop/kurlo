<script lang="ts" module>
  export type StreamHeaderTab<T extends string = string> = {
    id: T;
    label: string;
    badge?: number | string;
    badgeClass?: string;
    badgeLabel?: string;
    className?: string;
    controls?: string;
  };
</script>

<script lang="ts" generics="T extends string, F extends string">
  import type { Snippet } from 'svelte';
  import Select from './Select.svelte';
  import { tabListKeyboard } from '../a11y';
  import { formatSize } from '../utils';
  import { streamCountLabel } from '../streamPanel';
  import { fixedPopover } from '../fixedPopover';
  import { droppedSummary } from '../streamRetention';

  let {
    count,
    total,
    noun,
    size,
    tabs,
    tab = $bindable(),
    ontab,
    messagesTab = 'messages' as T,
    filter = $bindable(),
    filterOptions,
    filterLabel = 'Message filter',
    query = $bindable(''),
    searchOpen = $bindable(false),
    matched,
    searchLabel,
    onsearchkeydown,
    onClear,
    clearDisabled = false,
    canRestore = false,
    onRestore,
    status,
    meta,
    tools,
    actions,
  }: {
    count: number;
    total?: number;
    noun: string;
    size: number;
    tabs: StreamHeaderTab<T>[];
    tab: T;
    ontab?: (id: T) => void;
    messagesTab?: T;
    filter?: F;
    filterOptions?: { value: F; label: string; icon?: string }[];
    filterLabel?: string;
    query?: string;
    searchOpen?: boolean;
    matched: number;
    searchLabel?: string;
    onsearchkeydown?: (event: KeyboardEvent) => void;
    onClear?: () => void;
    clearDisabled?: boolean;
    canRestore?: boolean;
    onRestore?: () => void;
    status?: Snippet;
    meta?: Snippet;
    tools?: Snippet;
    actions?: Snippet;
  } = $props();

  let searchInput = $state<HTMLInputElement | undefined>();
  const onMessages = $derived(tab === messagesTab);
  const shownTotal = $derived(Math.max(count, total ?? 0));

  $effect(() => {
    if (searchOpen) setTimeout(() => searchInput?.focus(), 0);
  });

  function select(id: T) {
    if (ontab) ontab(id);
    else tab = id;
  }

  function toggleSearch() {
    searchOpen = !searchOpen;
    if (!searchOpen) query = '';
  }

  function searchKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      searchOpen = false;
      query = '';
    }
    onsearchkeydown?.(event);
  }
</script>

<div class="sse-postman-bar stream-header" data-testid="stream-header">
  <div class="sse-summary">
    {#if status}{@render status()}<span class="sse-summary-dot"></span>{/if}
    {#if shownTotal > count}
      <span class="resp-info" use:fixedPopover>
        <span class="status-meta stream-count stream-count-dropped" tabindex="0" role="button" aria-describedby="stream-count-info">{streamCountLabel(shownTotal, noun)}</span>
        <span class="resp-info-popover" id="stream-count-info" role="tooltip">
          <span class="resp-info-text">{droppedSummary(count, shownTotal, noun)}</span>
        </span>
      </span>
    {:else}
      <span class="stream-count">{streamCountLabel(count, noun)}</span>
    {/if}
    <span class="sse-summary-dot"></span>
    <span class="stream-size">{formatSize(size)}</span>
    {#if meta}{@render meta()}{/if}
  </div>
  <div class="tab-bar response-tabs sse-tabs" role="tablist" use:tabListKeyboard>
    {#each tabs as item (item.id)}
      <button
        class={['tab', item.className]}
        role="tab"
        class:active={tab === item.id}
        aria-selected={tab === item.id}
        aria-controls={item.controls}
        tabindex={tab === item.id ? 0 : -1}
        onclick={() => select(item.id)}
        type="button"
      >
        {item.label}{#if item.badge !== undefined && item.badge !== ''}<span class={['badge', item.badgeClass]} aria-label={item.badgeLabel}>{typeof item.badge === 'number' ? item.badge.toLocaleString('en-US') : item.badge}</span>{/if}
      </button>
    {/each}
  </div>

  {#if onMessages && searchOpen}
    <div class="field field-md field-wrap response-search-box">
      <svg width="0.8125rem" height="0.8125rem" viewBox="0 0 13 13" fill="none" aria-hidden="true">
        <circle cx="5.8" cy="5.8" r="3.8" stroke="currentColor" stroke-width="1.3"/>
        <path d="M8.7 8.7l2.7 2.7" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
      </svg>
      <input
        bind:this={searchInput}
        bind:value={query}
        onkeydown={searchKeydown}
        placeholder="Search…"
        aria-label={searchLabel ?? `Search ${noun}s`}
        type="search"
        autocomplete="off"
        autocorrect="off"
        autocapitalize="none"
        spellcheck={false}
      />
      <span class="response-search-count">{matched}/{count}</span>
    </div>
  {/if}

  {#if onMessages && filterOptions && filter !== undefined}
    <Select className="ws-filter-menu" ariaLabel={filterLabel} bind:value={filter} options={filterOptions} />
  {/if}

  {#if onMessages && tools}{@render tools()}{/if}

  <div class="resp-actions">
    {#if onMessages}
      <button class="btn btn-icon" aria-label="Search response" aria-pressed={searchOpen} onclick={toggleSearch} type="button">
        <svg width="0.8125rem" height="0.8125rem" viewBox="0 0 13 13" fill="none" aria-hidden="true">
          <circle cx="5.8" cy="5.8" r="3.8" stroke="currentColor" stroke-width="1.3"/>
          <path d="M8.7 8.7l2.7 2.7" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
        </svg>
      </button>
    {/if}
    {#if actions}{@render actions()}{/if}
    {#if canRestore && onRestore}
      <button class="btn btn-secondary btn-sm sse-clear-btn sse-restore-btn" type="button" onclick={onRestore}>
        <svg width="0.75rem" height="0.75rem" viewBox="0 0 13 13" fill="none" aria-hidden="true">
          <path d="M3 6a3.5 3.5 0 116.1 2.3M3 6H1.5M3 6V4.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
        Restore
      </button>
    {/if}
    {#if onMessages && onClear}
      <button class="btn btn-icon" type="button" onclick={onClear} disabled={clearDisabled || count === 0} aria-label={`Clear ${noun}s`}>
        <svg width="0.8125rem" height="0.8125rem" viewBox="0 0 13 13" fill="none" aria-hidden="true">
          <path d="M2 3h9M5 3V2h3v1M4 3v7a1 1 0 001 1h3a1 1 0 001-1V3" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </button>
    {/if}
  </div>
</div>
