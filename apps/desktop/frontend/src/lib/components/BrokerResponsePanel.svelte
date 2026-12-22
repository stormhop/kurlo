<script module lang="ts">
  export type BrokerMessage = {
    value: string | null; encoding?: string; headers?: { key: string; value: string }[];
    sequence?: string; schema?: string; issue?: string; timestamp: string; size: number;
  };
</script>

<script lang="ts" generics="Message extends BrokerMessage">
  import { untrack } from 'svelte';
  import { tabListKeyboard } from '../a11y';
  import type { ResponseIdleKind } from '../streamPanel';
  import { editorVm } from '../stores/editorVm';
  import { hideCleared, messagePreview, MESSAGE_SHOWN_CHARS } from '../streamPanel';
  import { byteLength, clipboardCopy, prettyJson } from '../utils';
  import EmptyState from './EmptyState.svelte';
  import KurloBird from './KurloBird.svelte';
  import ResponseIdleState from './ResponseIdleState.svelte';
  import ScriptResults from './ScriptResults.svelte';
  import StreamHeader from './StreamHeader.svelte';
  import VirtualList from './VirtualList.svelte';

  const vm = editorVm();

  type DetailTab = 'value' | 'headers' | 'metadata';

  let { broker, address, addressOf, streamed, idleKind, listening, waitingLabel, endLabel, stopReason }: {
    broker: string;
    address: string;
    addressOf: (message: Message) => string;
    streamed: Message[] | undefined;
    idleKind: ResponseIdleKind;
    listening: boolean;
    waitingLabel: string;
    endLabel: string;
    stopReason: string | undefined;
  } = $props();

  const REASONS: Record<string, string> = { records: 'message count reached', duration: 'time is up', idle: 'no new messages', match: 'match found', timeout: 'request timeout' };

  const initial = vm.brokerPanelStates.get(vm.activeRequestId);
  let query = $state(initial?.query ?? '');
  let chosenAddress = $state(initial?.address ?? '');
  let detail = $state<DetailTab>(initial?.detail ?? 'value');
  let tab = $state<'messages' | 'scripts'>(initial?.tab ?? 'messages');
  let searchOpen = $state(initial?.searchOpen ?? false);
  let clearedCount = $state(initial?.clearedCount ?? 0);
  let selectedIndex = $state(initial?.selectedIndex ?? -1);
  let ranListening = $state(initial?.ranListening);
  let testResultsPanel = $state<HTMLDivElement | null>(null);

  $effect(() => {
    const id = vm.activeRequestId;
    if (id) vm.brokerPanelStates.set(id, { query, address: chosenAddress, detail, tab, searchOpen, clearedCount, selectedIndex, ranListening });
  });

  let all = $derived.by((): Message[] => {
    if (vm.loading) return streamed ?? [];
    try {
      const parsed = JSON.parse(vm.response?.body || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  });
  let numbered = $derived(all.map((message, index) => ({ message, index })));
  let shown = $derived(hideCleared(numbered, clearedCount));
  let addressOptions = $derived([{ value: '', label: `All ${address}s` }, ...[...new Set(all.map(addressOf))].filter(Boolean).map(value => ({ value, label: value }))]);
  let size = $derived(shown.reduce((total, { message }) => total + (message.size ?? byteLength(message.value ?? '')), 0));
  let filtered = $derived.by(() => {
    const needle = query.trim().toLowerCase();
    if (!needle && !chosenAddress) return shown;
    return shown.filter(({ message }) => (!chosenAddress || addressOf(message) === chosenAddress) && (!needle || [addressOf(message), message.value, message.sequence].some(value => value?.toLowerCase().includes(needle))));
  });
  let rows = $derived(filtered.map(item => ({ key: String(item.index), height: 30, item })));
  let currentItem = $derived(filtered.find(item => item.index === selectedIndex) ?? filtered[0]);
  let current = $derived(currentItem?.message);
  let currentIndex = $derived(currentItem?.index ?? -1);
  let stored = $derived(all.some(message => message.sequence));
  let testCount = $derived((vm.response?.testResult?.tests?.length ?? 0) + (vm.response?.preRequestResult?.tests?.length ?? 0));
  let error = $derived(vm.requestError || vm.response?.error);
  $effect(() => {
    if (vm.loading || (error && ranListening === undefined)) ranListening = untrack(() => listening);
  });

  let status = $derived(vm.loading ? waitingLabel : vm.response?.status ?? '');
  let reason = $derived(vm.loading ? '' : { ...REASONS, end: endLabel }[stopReason ?? ''] ?? '');

  $effect(() => {
    if (vm.loading) {
      clearedCount = 0;
      selectedIndex = -1;
    }
  });

  let detailText = $derived.by(() => {
    if (!current) return '';
    if (detail === 'headers') return current.headers?.length ? current.headers.map(header => `${header.key}: ${header.value}`).join('\n') : 'No headers';
    if (detail === 'metadata') {
      const { value: _value, headers: _headers, ...rest } = current;
      return JSON.stringify(rest, null, 2);
    }
    return prettyJson(current.value ?? '');
  });

  function clearFilters() {
    query = '';
    searchOpen = false;
    chosenAddress = '';
  }

  function time(value: string) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleTimeString('en-US', { hour12: false });
  }
</script>

{#snippet brokerStatus()}
  <span class="broker-status" class:live={vm.loading} class:stopped={!vm.loading && status === 'Stopped'}>{#if vm.loading}<span class="live-dot" aria-hidden="true"></span>{/if}{status}</span>
{/snippet}

{#snippet brokerMeta()}
  {#if reason}<span class="stream-meta-item"><span class="sse-summary-dot"></span><span>{reason}</span></span>{/if}
  {#if !vm.loading && vm.response?.duration}<span class="stream-meta-item"><span class="sse-summary-dot"></span><span>{vm.response.duration} ms</span></span>{/if}
{/snippet}

<div class="response-area ws-panel broker-response" aria-label={`${broker} response`}>
  {#if !vm.loading && !vm.response && !error}
    <ResponseIdleState kind={idleKind} />
  {:else if error && !all.length && !vm.loading}
    <div class="response-placeholder error" role="textbox" aria-readonly="true" tabindex="0">
      <div class="request-error-shell">
        <div class="request-error-title">{ranListening ?? listening ? 'Could not read messages' : 'Could not send request'}</div>
        <div class="request-error-card">
          <svg width="1.25rem" height="1.25rem" viewBox="0 0 20 20" fill="none" aria-hidden="true">
            <path d="M10 2l8 14H2L10 2z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
            <path d="M10 7v4M10 14v.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
          <span>{error}</span>
        </div>
      </div>
    </div>
  {:else}
    <StreamHeader
      count={shown.length}
      noun="message"
      {size}
      tabs={[{ id: 'messages', label: 'Messages', badge: shown.length }, { id: 'scripts', label: 'Scripts', badge: testCount || undefined }]}
      bind:tab
      bind:filter={chosenAddress}
      filterOptions={addressOptions}
      filterLabel={`Filter by ${address}`}
      bind:query
      bind:searchOpen
      matched={filtered.length}
      onClear={() => (clearedCount = all.length)}
      canRestore={clearedCount > 0}
      onRestore={() => (clearedCount = 0)}
      status={brokerStatus}
      meta={brokerMeta}
    />

    {#if error}<div class="stream-error" role="status">{error}</div>{/if}
    {#if !vm.loading}{#each vm.response?.warnings ?? [] as warning (warning)}<p class="message-cut" role="status">{warning}</p>{/each}{/if}

    {#if tab === 'scripts'}
      <div class="response-tab-panel test-results-panel" role="tabpanel" bind:this={testResultsPanel}><ScriptResults preRequestResult={vm.response?.preRequestResult} testResult={vm.response?.testResult} stateKey={vm.activeRequestId} scrollEl={testResultsPanel} /></div>
    {:else if !shown.length}
      <div class="response-placeholder response-loading-state" role="status">
        {#if vm.loading}
          <span class="response-waiting-bird"><KurloBird mode="flying" envelope size="3.25rem" /></span>
          <span class="response-placeholder-text">Waiting for messages…</span>
        {:else}
          <EmptyState title="No messages received" />
        {/if}
      </div>
    {:else}
      <div class="stream-columns" role="tabpanel">
        <section class="message-list" class:stored aria-label={`${broker} messages`}>
          <div class="message-head" aria-hidden="true"><span>Time</span>{#if stored}<span>Sequence</span>{/if}<span>{address[0].toUpperCase() + address.slice(1)}</span><span>Data</span></div>
          {#if rows.length}
            <VirtualList {rows} rowHeight={30} className="message-rows" role="listbox" ariaLabel="Messages" selectedKey={String(currentIndex)} onSelectKey={key => selectedIndex = Number(key)}>
              {#snippet row({ item })}
                <button type="button" class="broker-message" class:chosen={item.message === current} role="option" aria-selected={item.message === current} onclick={() => selectedIndex = item.index}>
                  <time>{time(item.message.timestamp)}</time>
                  {#if stored}<span class="message-sequence">{item.message.sequence}</span>{/if}
                  <span class="message-address">{addressOf(item.message)}</span>
                  <span class="message-preview" class:muted={!item.message.value} class:undecoded={item.message.issue}>{messagePreview(item.message.value || 'Empty message')}</span>
                </button>
              {/snippet}
            </VirtualList>
          {:else}
            <EmptyState title={query.trim() ? `No messages match “${query.trim()}”` : `No messages with this ${address}`}>
              <button class="btn btn-ghost btn-sm" type="button" onclick={clearFilters}>Clear filter</button>
            </EmptyState>
          {/if}
        </section>
        <section class="message-detail" aria-label={`Selected ${broker} message`}>
          <div class="detail-bar">
            <div class="tab-bar detail-tabs" role="tablist" aria-label="Message part" use:tabListKeyboard>
              {#each [['value', 'Data'], ['headers', 'Headers'], ['metadata', 'Metadata']] as [id, label] (id)}
                <button type="button" role="tab" class="tab" class:active={detail === id} aria-selected={detail === id} tabindex={detail === id ? 0 : -1} onclick={() => detail = id as DetailTab}>{label}{#if id === 'headers' && current?.headers?.length}<span class="badge">{current.headers.length}</span>{/if}</button>
              {/each}
            </div>
            {#if detail === 'value' && current?.schema}<span class="detail-meta">{current.schema}</span>{/if}
            {#if detail === 'value' && current?.encoding}<span class="detail-meta">{current.encoding}</span>{/if}
            <button type="button" class="btn btn-ghost btn-sm copy" disabled={!current} onclick={() => clipboardCopy(detailText)}>Copy</button>
          </div>
          {#if detail === 'value' && current?.issue}<p class="message-issue" role="status">{current.issue}</p>{/if}
          {#if detailText.length > MESSAGE_SHOWN_CHARS}<p class="message-cut" role="status">The first 256 KB are shown. Copy takes the whole text.</p>{/if}
          <pre>{detailText.slice(0, MESSAGE_SHOWN_CHARS)}</pre>
        </section>
      </div>
    {/if}
  {/if}
</div>

<style>
  .broker-response { display: flex; flex: 1; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; container-type: inline-size; }
  .broker-status { display: inline-flex; align-items: center; gap: var(--space-1-5); color: var(--success); font-size: var(--text-label); font-weight: var(--weight-medium); }
  .broker-status.live { color: var(--accent-text); }
  .broker-status.stopped { color: var(--text-2); }
  .live-dot { width: 0.4375rem; height: 0.4375rem; border-radius: 50%; background: currentColor; animation: broker-pulse 1.2s ease-in-out infinite; }
  @keyframes broker-pulse { 50% { opacity: 0.3; } }
  .stream-columns { flex: 1; display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); min-height: 0; }
  section { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
  .message-detail { border-inline-start: 0.0625rem solid var(--border); }
  .message-head, .broker-message { display: grid; grid-template-columns: 4.5rem minmax(5rem, 1fr) minmax(0, 2fr); align-items: center; gap: var(--space-2); padding: 0 var(--space-2-5); }
  .stored .message-head, .stored .broker-message { grid-template-columns: 4.5rem 4.5rem minmax(5rem, 1fr) minmax(0, 2fr); }
  .message-head { height: 1.75rem; border-bottom: 0.0625rem solid var(--border-subtle); color: var(--text-3); font-size: var(--text-micro); font-weight: var(--weight-medium); }
  section > :global(.message-rows) { flex: 1 1 0; min-height: 0; }
  .broker-message { width: 100%; height: 1.875rem; border: none; border-bottom: 0.0625rem solid var(--border-subtle); background: transparent; color: var(--text); font: inherit; font-size: var(--text-caption); text-align: start; cursor: pointer; }
  .broker-message:hover { background: var(--hover); }
  .broker-message.chosen { background: var(--accent-dim); }
  .broker-message > span, .broker-message > time { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .broker-message time, .message-sequence { color: var(--text-3); font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
  .message-address { color: var(--accent-badge-text); }
  .message-preview { font-family: var(--font-mono); }
  .muted { color: var(--text-3); }
  .undecoded { color: var(--warning); }
  .message-issue { margin: 0; padding: var(--space-2) var(--space-3); border-bottom: 0.0625rem solid var(--border-subtle); color: var(--warning); font-size: var(--text-caption); overflow-wrap: anywhere; }
  .message-cut { margin: 0; padding: var(--space-2) var(--space-3); border-bottom: 0.0625rem solid var(--border-subtle); color: var(--text-3); font-size: var(--text-caption); }
  .detail-bar { display: flex; flex-wrap: nowrap; align-items: center; gap: var(--space-2); padding: 0 var(--space-2) 0 var(--space-3); border-bottom: 0.0625rem solid var(--border-subtle); }
  .detail-tabs { flex: 0 1 auto; min-width: 0; overflow-x: auto; scrollbar-width: none; border-bottom: none; }
  .detail-meta { color: var(--text-3); font-size: var(--text-caption); }
  .copy { flex: none; margin-inline-start: auto; }
  pre { flex: 1; margin: 0; overflow: auto; padding: var(--space-2) var(--space-3); white-space: pre-wrap; overflow-wrap: anywhere; color: var(--text); font: var(--text-code) / var(--leading-normal) var(--font-mono); -webkit-user-select: text; user-select: text; }
  .stream-error { padding: var(--space-2) var(--space-3); color: var(--danger); font-size: var(--text-label); overflow-wrap: anywhere; }
  @container (max-width: 46rem) {
    .stream-columns { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 3fr) minmax(0, 2fr); }
    .message-detail { border-inline-start: none; border-top: 0.0625rem solid var(--border); }
  }
  @container (max-width: 30rem) {
    .message-head, .broker-message, .stored .message-head, .stored .broker-message { grid-template-columns: 4rem minmax(3rem, 1fr) minmax(0, 1.5fr); padding-inline: var(--space-2); }
    .stored .message-head > :nth-child(2), .message-sequence { display: none; }
  }
</style>
