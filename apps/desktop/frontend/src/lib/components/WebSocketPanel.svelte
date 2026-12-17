<script lang="ts">
  import { droppedSummary } from '../streamRetention';
  import { chainWheel } from '../chainWheel';
  import ShowMore from './ShowMore.svelte';
  import Chevron from './Chevron.svelte';
  import BirdSpinner from './BirdSpinner.svelte';
  import EmptyState from './EmptyState.svelte';
  import ResponseIdleState from './ResponseIdleState.svelte';
  import StreamHeader from './StreamHeader.svelte';
  import { tick, untrack } from 'svelte';
  import { editorVm } from '../stores/editorVm';
  import { matchesStreamFilter, streamEmptyLabel, streamFilterOptions, type StreamFilter } from '../streamPanel';
  import { renderResponseBodyLines } from '../response-render';
  import { byteLength, formatSize } from '../utils';
  import type { KeyValue, WebSocketMessageEntry, WebSocketStatus } from '../types/models';

  type WSTab = 'messages' | 'headers';
  const REALTIME_PAGE_SIZE = 200;
  const messageFilterOptions = streamFilterOptions('message');

  let {
    status,
    connectedAt,
    messages,
    headers,
    error,
    responseTab = $bindable<WSTab>('messages'),
    canRestore,
    received = 0,
    idleKind = 'ws',
    onClear,
    onRestore,
  }: {
    status: WebSocketStatus;
    connectedAt: number;
    messages: WebSocketMessageEntry[];
    headers: KeyValue[];
    error: string;
    responseTab: WSTab;
    canRestore: boolean;
    received?: number;
    idleKind?: 'ws' | 'graphql-subscription';
    onClear: () => void;
    onRestore: () => void;
  } = $props();

  const vm = editorVm();

  let searchQuery = $state('');
  let searchOpen = $state(false);
  let messageFilter = $state<StreamFilter>('all');
  let listEl = $state<HTMLElement | undefined>();
  let atTop = $state(true);
  let newMessagesBadge = $state(0);
  let expandedIds = $state<Set<string>>(new Set());
  let lastSeenCount = $state(0);
  let visibleMessageCount = $state(REALTIME_PAGE_SIZE);
  let loadedRequestId = '';
  let listScrollTop = 0;

  function saveWsState(id: string) {
    if (!id) return;
    vm.streamPanelStates.set(id, {
      searchQuery,
      searchOpen,
      filter: messageFilter,
      responseTab: responseTab === 'headers' ? 'headers' : 'messages',
      topicFilter: '',
      atTop,
      following: atTop,
      expandedIds: [...expandedIds],
      visibleCount: visibleMessageCount,
      listScrollTop,
      secondaryScrollTop: 0,
    });
  }

  $effect.pre(() => {
    const id = vm.activeRequestId;
    if (id === loadedRequestId) return;
    untrack(() => {
      if (loadedRequestId) saveWsState(loadedRequestId);
      loadedRequestId = id;
      const saved = id ? vm.streamPanelStates.get(id) : undefined;
      searchQuery = saved?.searchQuery ?? '';
      searchOpen = saved?.searchOpen ?? false;
      messageFilter = saved?.filter ?? 'all';
      responseTab = saved?.responseTab === 'headers' ? 'headers' : 'messages';
      atTop = saved?.atTop ?? true;
      expandedIds = new Set(saved?.expandedIds ?? []);
      visibleMessageCount = saved?.visibleCount ?? REALTIME_PAGE_SIZE;
      listScrollTop = saved?.listScrollTop ?? 0;
      newMessagesBadge = 0;
      lastSeenCount = filteredMessages.length;
    });
  });

  $effect(() => {
    const id = vm.activeRequestId;
    void searchQuery;
    void searchOpen;
    void messageFilter;
    void responseTab;
    void atTop;
    void expandedIds;
    void visibleMessageCount;
    untrack(() => {
      if (id && id === loadedRequestId) saveWsState(id);
    });
  });

  $effect(() => {
    const id = vm.activeRequestId;
    const el = listEl;
    if (!id || !el || responseTab !== 'messages') return;
    if (!atTop && listScrollTop > 0) el.scrollTop = listScrollTop;
  });

  let streamSize = $derived.by(() => messages.reduce((total, message) => total + byteLength(message.data || message.message || ''), 0));
  let filteredMessages = $derived.by(() => {
    const q = searchQuery.trim().toLowerCase();
    return messages.filter((message) => {
      if (!matchesStreamFilter(messageFilter, message.direction)) return false;
      if (!q) return true;
      const haystack = [
        message.type,
        message.direction,
        message.encoding ?? '',
        message.message ?? '',
        messagePreview(message),
        displayData(message),
      ].join('\n').toLowerCase();
      return haystack.includes(q);
    });
  });
  let reversedMessages = $derived([...filteredMessages].reverse());
  let visibleReversedMessages = $derived(reversedMessages.slice(0, visibleMessageCount));

  $effect(() => {
    const count = filteredMessages.length;
    untrack(() => {
      if (count === 0) {
        lastSeenCount = 0;
        newMessagesBadge = 0;
        atTop = true;
        return;
      }
      if (count === lastSeenCount) return;
      const delta = lastSeenCount === 0 ? 0 : Math.max(1, count - lastSeenCount);
      lastSeenCount = count;
      if (responseTab === 'messages' && atTop) {
        newMessagesBadge = 0;
        void scrollToTop();
      } else if (delta > 0) {
        newMessagesBadge = Math.min(9999, newMessagesBadge + delta);
      }
    });
  });

  $effect(() => {
    searchQuery;
    messageFilter;
    visibleMessageCount = REALTIME_PAGE_SIZE;
  });

  async function scrollToTop() {
    await tick();
    requestAnimationFrame(() => {
      if (!listEl) return;
      listEl.scrollTop = 0;
      atTop = true;
      newMessagesBadge = 0;
      lastSeenCount = filteredMessages.length;
    });
  }

  function onScroll() {
    if (!listEl) return;
    listScrollTop = listEl.scrollTop;
    atTop = listEl.scrollTop < 96;
    if (atTop) {
      newMessagesBadge = 0;
      lastSeenCount = filteredMessages.length;
    }
    saveWsState(vm.activeRequestId);
  }

  function jumpToTop() {
    responseTab = 'messages';
    atTop = true;
    newMessagesBadge = 0;
    lastSeenCount = filteredMessages.length;
    void scrollToTop();
  }

  function toggleExpand(id: string) {
    expandedIds = expandedIds.has(id)
      ? new Set([...expandedIds].filter(item => item !== id))
      : new Set([...expandedIds, id]);
  }

  function clearFilters() {
    searchQuery = '';
    searchOpen = false;
    messageFilter = 'all';
  }

  function formatTime(ts: number): string {
    return new Date(ts).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  }

  function isJson(data: string): boolean {
    const trimmed = data.trim();
    if (!trimmed || (trimmed[0] !== '{' && trimmed[0] !== '[')) return false;
    try { JSON.parse(trimmed); return true; } catch { return false; }
  }

  function tryFormatJson(data: string): string {
    try { return JSON.stringify(JSON.parse(data), null, 2); } catch { return data; }
  }

  function displayData(message: WebSocketMessageEntry): string {
    if (message.message) return message.message;
    if (message.type === 'binary' && message.encoding === 'base64') return `[base64 ${formatSize(message.size)}] ${message.data}`;
    if (message.type === 'binary') return `[binary ${formatSize(message.size)}] ${message.data}`;
    return message.data;
  }

  function friendlyWebSocketClose(message: string): string {
    const raw = message.trim().replace(/^Error:\s*/i, '').replace(/^websocket:\s*/i, '');
    const lower = raw.toLowerCase();

    if (!raw) return 'Connection closed.';
    if (lower === 'disconnected') return 'Disconnected';
    if (lower.includes('connection closed unexpectedly') && lower.includes('close frame')) return raw;
    if (lower.includes('unexpected eof') || lower.includes('abnormal closure') || lower.includes('close 1006')) {
      return 'Connection closed unexpectedly. The server ended the connection without a close frame.';
    }
    if (lower.includes('close 1000') || lower.includes('normal closure')) return 'Connection closed normally.';
    if (lower.includes('close 1001') || lower.includes('going away')) return 'Server closed the connection.';
    if (lower.includes('read limit') || lower.includes('message too big')) return 'Message is too large for this WebSocket connection.';
    if (lower.includes('policy violation')) return 'Server closed the connection because of a policy violation.';
    if (lower.includes('protocol error')) return 'WebSocket protocol error.';
    return raw;
  }

  function friendlyWebSocketError(message: string): string {
    const raw = message.trim().replace(/^Error:\s*/i, '').replace(/^websocket:\s*/i, '');
    const lower = raw.toLowerCase();

    if (!raw) return 'WebSocket error. Check the URL and try again.';
    if (lower.includes('empty url')) return 'Enter a WebSocket URL.';
    if (lower.includes('invalid url') || lower.includes('unsupported websocket url scheme') || lower.includes('missing host')) {
      return 'Invalid WebSocket URL. Use ws:// or wss://.';
    }
    if (lower.includes('no such host') || lower.includes('enotfound')) return 'Host not found. Check the domain name.';
    if (lower.includes('no route to host') || lower.includes('network is unreachable') || lower.includes('ehostunreach') || lower.includes('enetunreach')) {
      return 'Host unreachable. Check the URL or network.';
    }
    if (lower.includes('connection refused') || lower.includes('econnrefused')) return 'Connection refused. Make sure the WebSocket server is running.';
    if (lower.includes('timeout') || lower.includes('etimedout')) return 'Connection timed out. Check the URL or network.';
    if (lower.includes('certificate') || lower.includes('tls:')) return 'TLS certificate error. Check SSL settings or the certificate.';
    if (lower.includes('handshake failed')) return raw.replace(/^WebSocket handshake failed:\s*/i, 'Handshake failed: ');
    return friendlyWebSocketClose(raw);
  }

  function messagePreview(message: WebSocketMessageEntry): string {
    const value = displayData(message);
    if (message.type === 'disconnected') return friendlyWebSocketClose(value);
    if (message.isError || message.type === 'error') return friendlyWebSocketError(value);
    if (message.isSystem) return value;
    return value;
  }

  function preview(message: WebSocketMessageEntry): string {
    const value = messagePreview(message);
    return value.length > 160 ? value.slice(0, 160) + '…' : value;
  }

  function renderMessageHtml(message: WebSocketMessageEntry): string {
    const data = displayData(message);
    const json = message.type !== 'binary' && isJson(data);
    return renderResponseBodyLines(json ? tryFormatJson(data) : data, json, searchQuery, 0)
      .map((line) => line.html)
      .join('\n');
  }

  function badgeClass(message: WebSocketMessageEntry): string {
    if (message.isError) return 'sse-badge-error';
    if (message.type === 'connected') return 'sse-badge-connected';
    if (message.type === 'reconnecting') return 'sse-badge-system';
    if (message.type === 'disconnected' || message.type === 'close') return 'sse-badge-disconnected';
    if (message.type === 'ping' || message.type === 'pong') return 'sse-badge-ping';
    if (message.type === 'binary') return 'sse-badge-notification';
    if (message.type === 'text' && isJson(displayData(message))) return 'sse-badge-default';
    if (message.isSystem) return 'sse-badge-system';
    return 'sse-badge-message';
  }

  function badgeLabel(message: WebSocketMessageEntry): string {
    if (message.type === 'text' && isJson(displayData(message))) return 'json';
    return message.type;
  }

  function isDisconnected(message: WebSocketMessageEntry): boolean {
    return message.type === 'disconnected' || message.type === 'close';
  }

  function isExpandable(message: WebSocketMessageEntry): boolean {
    if (message.handshake) return true;
    if (message.isSystem || message.isError || message.type === 'error' || isDisconnected(message)) return !!messagePreview(message);
    return !!displayData(message);
  }

  function detailStatusCode(message: WebSocketMessageEntry): number | undefined {
    if (message.handshake?.statusCode) return message.handshake.statusCode;
    const raw = message.handshake?.statusText ?? message.message ?? message.data ?? '';
    const parsed = Number(raw.match(/\b(\d{3})\b/)?.[1] ?? 0);
    return parsed || undefined;
  }

  function detailStatusText(message: WebSocketMessageEntry): string {
    if (message.type === 'connected') return '101 Switching Protocols';
    if (message.type === 'error') return friendlyWebSocketError(message.message ?? message.data);
    if (isDisconnected(message)) return friendlyWebSocketClose(message.message ?? message.data);
    if (message.handshake?.statusText) return message.handshake.statusText;
    return message.type;
  }

  function detailTone(message: WebSocketMessageEntry): 'ok' | 'error' | 'neutral' {
    if (message.isError || message.type === 'error') return 'error';
    if (message.type === 'connected') return 'ok';
    return 'neutral';
  }

  function statusLabel(): string {
    if (status === 'connecting') return 'Connecting';
    if (status === 'reconnecting') return 'Reconnecting';
    if (status === 'connected') return 'Connected';
    if (status === 'error') return 'Error';
    return 'Idle';
  }

  function elapsedTime(from: number): string {
    const secs = Math.floor((Date.now() - from) / 1000);
    const h = Math.floor(secs / 3600);
    const m = Math.floor((secs % 3600) / 60);
    const s = secs % 60;
    return [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
  }

  let pristine = $derived(status === 'idle' && messages.length === 0 && headers.length === 0 && !canRestore && !error);

  let elapsed = $state('00:00:00');
  $effect(() => {
    if (status !== 'connected') { elapsed = '00:00:00'; return; }
    elapsed = elapsedTime(connectedAt);
    const id = setInterval(() => { elapsed = elapsedTime(connectedAt); }, 1000);
    return () => clearInterval(id);
  });
</script>

{#snippet statusSummary()}
  <span class="status-badge {status === 'error' ? 'status-5xx' : status === 'connected' ? 'status-2xx' : 'sse-status-neutral'}">{statusLabel()}</span>
  {#if status === 'reconnecting'}<BirdSpinner size="0.875rem" />{/if}
{/snippet}

{#snippet streamMeta()}
  {#if status === 'connected'}<span class="stream-meta-item"><span class="sse-summary-dot"></span><span>{elapsed}</span></span>{/if}
  {#if status === 'error' && error}<span class="stream-meta-item"><span class="sse-summary-dot"></span><span class="sse-status-error">{friendlyWebSocketError(error)}</span></span>{/if}
{/snippet}

{#if pristine}
<div class="sse-panel ws-panel">
  <ResponseIdleState kind={idleKind} />
</div>
{:else}
<div class="sse-panel ws-panel">
  <StreamHeader
    count={messages.length}
    total={received}
    noun="message"
    size={streamSize}
    tabs={[{ id: 'messages', label: 'Messages', badge: Math.max(messages.length, received) }, { id: 'headers', label: 'Headers', badge: headers.length || undefined }]}
    bind:tab={responseTab}
    bind:filter={messageFilter}
    filterOptions={messageFilterOptions}
    bind:query={searchQuery}
    bind:searchOpen
    matched={filteredMessages.length}
    {canRestore}
    {onRestore}
    {onClear}
    status={status !== 'idle' ? statusSummary : undefined}
    meta={streamMeta}
  />
  {#if status === 'connecting' || status === 'reconnecting'}
    <div class="realtime-progress" aria-hidden="true"><span></span></div>
  {/if}

  {#if responseTab === 'messages'}
    <div class="sse-event-list ws-message-list" bind:this={listEl} onscroll={onScroll} role="log" aria-live="polite">
      {#if !atTop && newMessagesBadge > 0}
        <div class="sio-new-top-wrap">
          <button class="btn btn-primary btn-sm sse-new-messages-btn" type="button" onclick={jumpToTop}>
            <svg width="0.75rem" height="0.75rem" viewBox="0 0 12 12" fill="none" aria-hidden="true">
              <path d="M6 10V2M3 5l3-3 3 3" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
            {newMessagesBadge > 999 ? '999+' : newMessagesBadge} new message{newMessagesBadge !== 1 ? 's' : ''}
          </button>
        </div>
      {/if}

      {#if messages.length === 0}
        <EmptyState title={status === 'connected' ? 'No messages yet' : 'No messages'} className="sse-empty-state" />
      {:else if filteredMessages.length === 0}
        <EmptyState title={streamEmptyLabel('message', messageFilter, searchQuery)} className="sse-empty-state">
          <button class="btn btn-ghost btn-sm" type="button" onclick={clearFilters}>Clear filter</button>
        </EmptyState>
      {:else}
        {#each visibleReversedMessages as message (message.id || message.timestamp)}
          {@const key = message.id || String(message.timestamp)}
          {@const expanded = expandedIds.has(key)}
          {@const hasExpandable = isExpandable(message)}
          <div
            class="sse-event-row"
            class:sse-event-system={message.isSystem}
            class:sse-event-connected={message.type === 'connected'}
            class:sse-event-disconnected={isDisconnected(message)}
            class:sse-event-error={message.isError}
          >
            <button
              class="sse-event-main"
              type="button"
              disabled={!hasExpandable}
              onclick={() => hasExpandable && toggleExpand(key)}
            >
              <span
                class="sse-event-arrow ws-event-arrow"
                class:incoming={message.direction === 'incoming'}
                class:outgoing={message.direction === 'outgoing'}
                class:system={message.direction === 'system'}
                aria-hidden="true"
              >
                {#if message.direction === 'outgoing'}
                  <svg width="0.8125rem" height="0.8125rem" viewBox="0 0 13 13" fill="none">
                    <path d="M6.5 11V2M3 5l3.5-3L10 5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
                  </svg>
                {:else if message.direction === 'incoming'}
                  <svg width="0.8125rem" height="0.8125rem" viewBox="0 0 13 13" fill="none">
                    <path d="M6.5 2v9M3 8l3.5 3L10 8" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
                  </svg>
                {:else}
                  <svg width="0.8125rem" height="0.8125rem" viewBox="0 0 13 13" fill="none">
                    <circle cx="6.5" cy="6.5" r="5.5" stroke="currentColor" stroke-width="1.2"/>
                    <path d="M6.5 4v3.5M6.5 9.5v.3" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
                  </svg>
                {/if}
              </span>
              <span class="sse-badge {badgeClass(message)}">{badgeLabel(message)}</span>
              <span class="sse-event-preview">{preview(message)}</span>
              <span class="sse-event-time">{formatTime(message.timestamp)}</span>

              {#if hasExpandable}
                <span class="sse-expand-chevron" style="transform: rotate({expanded ? 180 : 0}deg)" aria-hidden="true">
                  <Chevron />
                </span>
              {/if}
            </button>
            {#if expanded && hasExpandable}
              <div class="sse-event-body">
                {#if message.handshake || message.isSystem || message.isError || message.type === 'error' || isDisconnected(message)}
                  <div class="rt-handshake">
                    <div
                      class="rt-detail-message"
                      class:rt-detail-ok={detailTone(message) === 'ok'}
                      class:rt-detail-error={detailTone(message) === 'error'}
                    >
                      {messagePreview(message)}
                    </div>

                    <div class="rt-detail-section-title">Handshake details</div>
                    <div class="rt-detail-row">
                      <span class="rt-detail-key">Request URL</span>
                      <span class="rt-detail-val">{message.handshake?.url ?? ''}</span>
                    </div>
                    <div class="rt-detail-row">
                      <span class="rt-detail-key">Request method</span>
                      <span class="rt-detail-val rt-detail-method">{message.handshake?.method ?? 'GET'}</span>
                    </div>
                    {#if detailStatusCode(message)}
                      <div class="rt-detail-row">
                        <span class="rt-detail-key">Status Code</span>
                        <span class="rt-detail-val" class:rt-detail-status-ok={detailTone(message) === 'ok'} class:rt-detail-status-error={detailTone(message) === 'error'}>{detailStatusText(message)}</span>
                      </div>
                    {:else}
                      <div class="rt-detail-row">
                        <span class="rt-detail-key">Status</span>
                        <span class="rt-detail-val" class:rt-detail-status-error={detailTone(message) === 'error'}>{detailStatusText(message)}</span>
                      </div>
                    {/if}
                    {#if message.handshake?.protocol}
                      <div class="rt-detail-row">
                        <span class="rt-detail-key">Protocol</span>
                        <span class="rt-detail-val">{message.handshake.protocol}</span>
                      </div>
                    {/if}

                    {#if message.handshake?.requestHeaders && message.handshake.requestHeaders.length > 0}
                      <div class="rt-detail-section-title">Request headers</div>
                      {#each message.handshake.requestHeaders as h, eachIndex (eachIndex)}
                        <div class="rt-detail-header-row">
                          <span class="rt-detail-hkey">{h.key}</span>
                          <span class="rt-detail-hval">{h.value}</span>
                        </div>
                      {/each}
                    {/if}

                    {#if message.handshake?.responseHeaders && message.handshake.responseHeaders.length > 0}
                      <div class="rt-detail-section-title">Response headers</div>
                      {#each message.handshake.responseHeaders as h, eachIndex (eachIndex)}
                        <div class="rt-detail-header-row">
                          <span class="rt-detail-hkey">{h.key}</span>
                          <span class="rt-detail-hval">{h.value}</span>
                        </div>
                      {/each}
                    {/if}
                  </div>
                {:else}
                  <!-- eslint-disable-next-line svelte/no-at-html-tags -->
                  <pre use:chainWheel class="sse-event-data-viewer sse-event-pre" class:sse-event-data-json={isJson(displayData(message))}><code>{@html renderMessageHtml(message)}</code></pre>
                {/if}
              </div>
            {/if}
          </div>
        {/each}
        <ShowMore older className="sse-pagination-row" shown={visibleReversedMessages.length} total={filteredMessages.length} step={REALTIME_PAGE_SIZE} onmore={() => (visibleMessageCount = Math.min(filteredMessages.length, visibleMessageCount + REALTIME_PAGE_SIZE))} />
        {#if received > messages.length}
          <div class="show-more sse-pagination-row stream-dropped-note">{droppedSummary(messages.length, received, 'message')}</div>
        {/if}
      {/if}
    </div>
  {:else}
    <div class="response-headers-table sse-headers-table">
      {#if headers.length}
        {#each headers as h, eachIndex (eachIndex)}
          <div class="resp-header-row">
            <span class="resp-header-key">{h.key}</span>
            <span class="resp-header-val">{h.value}</span>
          </div>
        {/each}
      {:else}
        <EmptyState title="No response headers yet" className="sse-empty-state" />
      {/if}
    </div>
  {/if}
</div>
{/if}
