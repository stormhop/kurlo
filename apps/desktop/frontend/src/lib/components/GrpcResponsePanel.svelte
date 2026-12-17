<script lang="ts">
  import { untrack } from 'svelte';
  import { chainWheel } from '../chainWheel';
  import { droppedSummary } from '../streamRetention';
  import { canonicalGrpcCode } from '../grpcStatus';
  import Chevron from './Chevron.svelte';
  import ScriptResults from './ScriptResults.svelte';
  import { scriptProblemCount } from '../scriptLogs';
  import KurloBird from './KurloBird.svelte';
  import EmptyState from './EmptyState.svelte';
  import ResponseIdleState from './ResponseIdleState.svelte';
  import ShowMore from './ShowMore.svelte';
  import StreamHeader from './StreamHeader.svelte';
  import { matchesStreamFilter, streamEmptyLabel, streamFilterOptions, type StreamFilter } from '../streamPanel';
  import { renderResponseBodyLines } from '../response-render';
  import { editorVm } from '../stores/editorVm';
  import type { GrpcMessage } from '../types/models';
  import { byteLength } from '../utils';

  const vm = editorVm();

  type GrpcResponseRow =
    | {
        kind: 'message';
        key: string;
        timestamp: number;
        sortIndex: number;
        message: GrpcMessage;
        preview: string;
        body: string;
      }
    | {
        kind: 'cancelled' | 'error' | 'rejected';
        key: string;
        timestamp: number;
        sortIndex: number;
        title: string;
        detail: string;
      };

  const PAGE_SIZE = 200;
  const filterOptions = streamFilterOptions('message', { system: false });

  let response = $derived(vm.grpcResponse);
  let expandedIds = $state<Set<string>>(new Set());
  let messageFilter = $state<StreamFilter>('all');
  let searchQuery = $state('');
  let searchOpen = $state(false);
  let cleared = $state.raw<{ requestId: string; through: number } | null>(null);
  let visibleCount = $state(PAGE_SIZE);
  let testResultsPanel = $state<HTMLDivElement | null>(null);
  let messagesListEl = $state<HTMLDivElement | null>(null);
  let metadataPanelEl = $state<HTMLDivElement | null>(null);
  let trailersPanelEl = $state<HTMLDivElement | null>(null);
  let loadedRequestId = '';
  let messagesScrollTop = 0;
  let metadataScrollTop = 0;
  let trailersScrollTop = 0;

  function saveGrpcState(id: string) {
    if (!id) return;
    vm.grpcPanelStates.set(id, {
      messageFilter,
      expandedIds: [...expandedIds],
      clearedThrough: cleared && cleared.requestId === id ? cleared.through : null,
      visibleCount,
      messagesScrollTop,
      metadataScrollTop,
      trailersScrollTop,
      search: searchQuery,
      searchOpen,
    });
  }

  $effect.pre(() => {
    const nextId = vm.activeRequestId;
    if (nextId === loadedRequestId) return;
    untrack(() => {
      if (loadedRequestId) saveGrpcState(loadedRequestId);
      loadedRequestId = nextId;
      const saved = nextId ? vm.grpcPanelStates.get(nextId) : undefined;
      messageFilter = saved?.messageFilter ?? 'all';
      expandedIds = new Set(saved?.expandedIds ?? []);
      cleared = saved && saved.clearedThrough !== null ? { requestId: nextId, through: saved.clearedThrough } : null;
      visibleCount = saved?.visibleCount ?? PAGE_SIZE;
      searchQuery = saved?.search ?? '';
      searchOpen = saved?.searchOpen ?? false;
      messagesScrollTop = saved?.messagesScrollTop ?? 0;
      metadataScrollTop = saved?.metadataScrollTop ?? 0;
      trailersScrollTop = saved?.trailersScrollTop ?? 0;
    });
  });

  $effect(() => {
    const id = vm.activeRequestId;
    void messageFilter;
    void expandedIds;
    void cleared;
    void visibleCount;
    void searchQuery;
    void searchOpen;
    untrack(() => {
      if (id && id === loadedRequestId) saveGrpcState(id);
    });
  });

  $effect(() => {
    const id = vm.activeRequestId;
    const el = messagesListEl;
    if (!id || !el) return;
    el.scrollTop = messagesScrollTop;
    const onScroll = () => {
      messagesScrollTop = el.scrollTop;
      saveGrpcState(id);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  });

  $effect(() => {
    const id = vm.activeRequestId;
    const el = metadataPanelEl;
    if (!id || !el) return;
    el.scrollTop = metadataScrollTop;
    const onScroll = () => {
      metadataScrollTop = el.scrollTop;
      saveGrpcState(id);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  });

  $effect(() => {
    const id = vm.activeRequestId;
    const el = trailersPanelEl;
    if (!id || !el) return;
    el.scrollTop = trailersScrollTop;
    const onScroll = () => {
      trailersScrollTop = el.scrollTop;
      saveGrpcState(id);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  });
  let streamFresh = $derived(!response?.messages?.length);
  let clearActive = $derived(Boolean(cleared && response && cleared.requestId === vm.activeRequestId));
  let shownMessages = $derived(clearActive ? (response?.messages ?? []).filter(message => message.index > cleared!.through) : (response?.messages ?? []));
  let receivedCount = $derived(Math.max(shownMessages.length, (response?.messages?.at(-1)?.index ?? 0) - (clearActive ? cleared!.through : 0)));
  let streamSize = $derived(clearActive ? shownMessages.reduce((total, message) => total + byteLength(message.body ?? ''), 0) : (response?.size ?? 0));
  let hasScripts = $derived(Boolean(
    response?.testResult?.tests?.length ||
    response?.preRequestResult?.tests?.length ||
    response?.preRequestResult?.logs?.length ||
    response?.testResult?.logs?.length ||
    response?.preRequestResult?.error ||
    response?.testResult?.error,
  ));
  let preRequestTests = $derived(response?.preRequestResult?.tests ?? []);
  let scriptProblems = $derived(scriptProblemCount(response?.preRequestResult, response?.testResult));
  let scriptLogCount = $derived((response?.preRequestResult?.logs?.length ?? 0) + (response?.testResult?.logs?.length ?? 0));
  let scriptErrorMessage = $derived(
    response?.preRequestResult?.error
      ? `Pre-request script failed: ${response.preRequestResult.error}`
      : response?.testResult?.error
        ? `Post-response script failed: ${response.testResult.error}`
        : '',
  );
  let allTestSummary = $derived.by(() => {
    const tests = [...preRequestTests, ...(response?.testResult?.tests ?? [])];
    if (!tests.length) return null;
    const passed = tests.filter(test => test.passed).length;
    return { passed, total: tests.length, allPassed: passed === tests.length };
  });
  let grpcRows = $derived.by(() => {
    const current = response;
    if (!current) return [];
    const rows: GrpcResponseRow[] = shownMessages.map((message): GrpcResponseRow => message.direction === 'error'
      ? {
          kind: 'rejected',
          key: `rejected-${message.index}-${message.timestamp}`,
          timestamp: message.timestamp || current.timestamp || 0,
          sortIndex: message.index,
          title: message.body,
          detail: message.body,
        }
      : {
          kind: 'message',
          key: `message-${message.index}-${message.timestamp}`,
          timestamp: message.timestamp || current.timestamp || 0,
          sortIndex: message.index,
          message,
          preview: compactGrpcJson(message.body),
          body: prettyGrpcJson(message.body),
        });
    const terminalTimestamp = current.timestamp || Math.max(0, ...rows.map((row) => row.timestamp)) + 1 || Date.now();
    if (isGrpcCancelled(current.grpcCode, current.error)) {
      rows.push({
        kind: 'cancelled',
        key: `cancelled-${terminalTimestamp}`,
        timestamp: terminalTimestamp,
        sortIndex: Number.MAX_SAFE_INTEGER,
        title: 'Operation cancelled',
        detail: 'Cancelled on client',
      });
    } else if (current.error) {
      rows.push({
        kind: 'error',
        key: `error-${terminalTimestamp}`,
        timestamp: terminalTimestamp,
        sortIndex: Number.MAX_SAFE_INTEGER,
        title: friendlyGrpcError(current.error),
        detail: friendlyGrpcError(current.error),
      });
    }
    return rows.sort((a, b) => (b.timestamp - a.timestamp) || (b.sortIndex - a.sortIndex));
  });
  let filteredGrpcRows = $derived.by(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query && messageFilter === 'all') return grpcRows;
    return grpcRows.filter((row) => {
      const direction = row.kind === 'message' ? grpcMessageDirection(row.message) : 'system';
      if (messageFilter !== 'all' && !matchesStreamFilter(messageFilter, direction)) return false;
      return !query || grpcRowSearchText(row).toLowerCase().includes(query);
    });
  });
  let visibleGrpcRows = $derived(filteredGrpcRows.slice(0, visibleCount));

  let lastPagingFilterKey = '';
  $effect(() => {
    const key = `${vm.activeRequestId}|${searchQuery}|${messageFilter}|${streamFresh ? 1 : 0}`;
    if (!lastPagingFilterKey) {
      lastPagingFilterKey = key;
      return;
    }
    const prevReq = lastPagingFilterKey.split('|')[0];
    if (key !== lastPagingFilterKey) {
      lastPagingFilterKey = key;
      if (prevReq === vm.activeRequestId) visibleCount = PAGE_SIZE;
    }
  });

  $effect(() => {
    if (streamFresh && cleared && cleared.requestId === vm.activeRequestId) cleared = null;
  });

  function clearMessages() {
    const last = response?.messages?.at(-1);
    if (last) cleared = { requestId: vm.activeRequestId, through: last.index };
  }

  function restoreMessages() {
    cleared = null;
  }

  function clearFilters() {
    searchQuery = '';
    searchOpen = false;
    messageFilter = 'all';
  }

  function grpcStatusClass(raw: string) {
    const code = canonicalGrpcCode(raw);
    if (code === 'OK') return 'status-2xx';
    if (code === 'STREAMING') return 'status-3xx';
    if (code === 'CANCELLED' || code === 'DEADLINE_EXCEEDED' || code === 'UNAVAILABLE') return 'status-5xx';
    return 'status-4xx';
  }

  function isGrpcCancelled(code = '', error = '') {
    const normalizedCode = canonicalGrpcCode(code);
    const normalizedError = error.toLowerCase();
    return normalizedCode === 'CANCELLED' || normalizedError.includes('request canceled') || normalizedError.includes('context canceled');
  }

  function friendlyGrpcError(error = '') {
    if (isGrpcCancelled('', error)) return 'Request canceled';
    return error.replace(/^gRPC\s+Canceled:\s*context canceled$/i, 'Request canceled');
  }

  function compactGrpcJson(body = '') {
    const trimmed = body.trim();
    if (!trimmed) return '{}';
    try { return JSON.stringify(JSON.parse(trimmed)); } catch { return trimmed.replace(/\s+/g, ' '); }
  }

  function prettyGrpcJson(body = '') {
    const trimmed = body.trim();
    if (!trimmed) return '{}';
    try { return JSON.stringify(JSON.parse(trimmed), null, 2); } catch { return trimmed; }
  }

  function formatGrpcTime(timestamp = Date.now()) {
    const date = new Date(timestamp);
    const base = date.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
    return `${base}.${String(date.getMilliseconds()).padStart(3, '0')}`;
  }

  function grpcMessageDirection(message: GrpcMessage) {
    return message.direction === 'outgoing' ? 'outgoing' : 'incoming';
  }

  function grpcRowBadgeClass(row: GrpcResponseRow) {
    if (row.kind !== 'message') return 'sse-badge-error';
    return grpcMessageDirection(row.message) === 'outgoing' ? 'sse-badge-notification' : 'sse-badge-default';
  }

  function grpcRowBadgeLabel(row: GrpcResponseRow) {
    if (row.kind !== 'message') return row.kind === 'cancelled' ? 'cancelled' : 'error';
    return grpcMessageDirection(row.message) === 'outgoing' ? 'sent' : 'received';
  }

  function grpcRowSearchText(row: GrpcResponseRow) {
    if (row.kind === 'message') {
      return `${grpcRowBadgeLabel(row)} ${row.preview} ${row.body}`;
    }
    return `${grpcRowBadgeLabel(row)} ${row.title} ${row.detail} ${grpcTrailerSummary()}`;
  }

  function rowExpanded(key: string) {
    return expandedIds.has(key);
  }

  function toggleRow(key: string) {
    expandedIds = expandedIds.has(key)
      ? new Set([...expandedIds].filter(item => item !== key))
      : new Set([...expandedIds, key]);
  }

  function renderGrpcBodyHtml(body: string) {
    return renderResponseBodyLines(body, 'json', vm.responseSearch, -1).map(line => line.html).join('\n');
  }

  function grpcTrailerSummary() {
    const count = response?.trailers?.length ?? 0;
    return count > 0 ? `${count} trailer${count === 1 ? '' : 's'} received.` : 'No trailer received.';
  }

</script>

{#snippet grpcStatus()}
  {#if response}
    <span class="status-badge {grpcStatusClass(response.skipped ? 'STREAMING' : response.grpcCode)}">
      {response.skipped ? 'SKIPPED' : canonicalGrpcCode(response.grpcCode) || 'UNKNOWN'}
    </span>
  {/if}
{/snippet}

{#snippet grpcMeta()}
  {#if response}
    {#if response.skipped && response.skipReason}<span class="stream-meta-item"><span class="sse-summary-dot"></span><span>{response.skipReason}</span></span>{/if}
    <span class="stream-meta-item"><span class="sse-summary-dot"></span><span>{response.duration} ms</span></span>
    {#if response.method?.fullName}<span class="stream-meta-item"><span class="sse-summary-dot"></span><span class="grpc-status-method">{response.method.fullName}</span></span>{/if}
    {#if allTestSummary}
      <span class="stream-meta-item"><span class="sse-summary-dot"></span><span class="test-summary-pill" class:all-passed={allTestSummary.allPassed}>{allTestSummary.passed}/{allTestSummary.total} tests</span></span>
    {/if}
  {/if}
{/snippet}

{#snippet grpcActions()}
  <button class="btn btn-icon" class:feedback-ok={vm.copiedBody} aria-label={vm.copiedBody ? 'Copied response' : 'Copy response'} onclick={vm.copyGrpcResponseBody} type="button">
    {#if vm.copiedBody}
      <svg width="0.8125rem" height="0.8125rem" viewBox="0 0 13 13" fill="none"><path d="M2 6.5l3 3 6-6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
    {:else}
      <svg width="0.8125rem" height="0.8125rem" viewBox="0 0 13 13" fill="none"><rect x="3" y="1" width="8" height="9" rx="1.2" stroke="currentColor" stroke-width="1.2"/><path d="M1 3.5v7a1.2 1.2 0 001.2 1.2H8" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/></svg>
    {/if}
  </button>
  <button class="btn btn-icon" class:feedback-ok={vm.savedResponse} aria-label={vm.savedResponse ? 'Saved response' : 'Save to file'} onclick={vm.saveGrpcResponseFile} type="button">
    {#if vm.savedResponse}
      <svg width="0.8125rem" height="0.8125rem" viewBox="0 0 13 13" fill="none"><path d="M2 6.5l3 3 6-6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
    {:else}
      <svg width="0.8125rem" height="0.8125rem" viewBox="0 0 13 13" fill="none"><path d="M6.5 2v7M4 7l2.5 2.5L9 7" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/><path d="M2 11h9" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>
    {/if}
  </button>
{/snippet}

<div class="response-area ws-panel grpc-response-area">
  {#if vm.loading && !response}
    <div class="response-placeholder response-loading-state" role="status" aria-label="Invoking gRPC method">
      <span class="response-waiting-bird"><KurloBird mode="flying" envelope size="3.25rem" /></span>
    </div>

  {:else if vm.requestError && !response}
    <div class="response-placeholder error" role="textbox" aria-readonly="true" tabindex="0">
      <div class="request-error-shell">
        <div class="request-error-title">Could not invoke method</div>
        <div class="request-error-card">
          <svg width="1.25rem" height="1.25rem" viewBox="0 0 20 20" fill="none">
            <path d="M10 2l8 14H2L10 2z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
            <path d="M10 7v4M10 14v.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
          </svg>
          <span>{vm.requestError}</span>
        </div>
      </div>
    </div>

  {:else if response}
    <StreamHeader
      count={shownMessages.length}
      total={receivedCount}
      noun="message"
      size={streamSize}
      tabs={[
        { id: 'messages', label: 'Messages', badge: receivedCount, controls: 'grpc-response-messages' },
        { id: 'metadata', label: 'Metadata', badge: response.headers?.length || undefined, controls: 'grpc-response-metadata' },
        { id: 'trailers', label: 'Trailers', badge: response.trailers?.length || undefined, controls: 'grpc-response-trailers' },
        ...(hasScripts ? [{
          id: 'scripts' as const,
          label: 'Scripts',
          className: 'tab-script',
          controls: 'grpc-response-scripts',
          badge: scriptProblems || (allTestSummary ? `${allTestSummary.passed}/${allTestSummary.total}` : scriptLogCount || undefined),
          badgeClass: scriptProblems ? 'badge-fail' : allTestSummary ? (allTestSummary.allPassed ? 'badge-pass' : 'badge-fail') : undefined,
          badgeLabel: scriptProblems ? `${scriptProblems} script ${scriptProblems === 1 ? 'error' : 'errors'}` : undefined,
        }] : []),
      ]}
      tab={vm.grpcResponseTab}
      ontab={(id) => vm.setActiveGrpcResponseTab(id)}
      bind:filter={messageFilter}
      {filterOptions}
      bind:query={searchQuery}
      bind:searchOpen={searchOpen}
      matched={filteredGrpcRows.length}
      searchLabel="Search gRPC messages"
      canRestore={clearActive}
      onRestore={restoreMessages}
      onClear={clearMessages}
      status={grpcStatus}
      meta={grpcMeta}
      actions={grpcActions}
    />

    {#if vm.grpcResponseTab === 'messages'}
      <div class="response-tab-panel" id="grpc-response-messages" role="tabpanel">
        {#if scriptErrorMessage}
          <div class="response-warning script-error-banner" role="alert">
            <span>{scriptErrorMessage}</span>
            <button class="btn btn-ghost btn-xs" type="button" onclick={() => vm.setActiveGrpcResponseTab('scripts')}>Open Scripts</button>
          </div>
        {/if}
        {#if grpcRows.length === 0}
          <EmptyState title={response.skipped ? 'Request skipped before sending' : 'No response messages'} className="response-placeholder response-empty-state" />
        {:else if filteredGrpcRows.length === 0}
          <EmptyState title={streamEmptyLabel('message', messageFilter, searchQuery)} className="response-placeholder response-empty-state">
            <button class="btn btn-ghost btn-sm" type="button" onclick={clearFilters}>Clear filter</button>
          </EmptyState>
        {:else}
          <div class="sse-event-list ws-message-list grpc-message-list" role="log" aria-live="polite" bind:this={messagesListEl}>
            {#each visibleGrpcRows as row (row.key)}
              {@const expanded = rowExpanded(row.key)}
              {@const direction = row.kind === 'message' ? grpcMessageDirection(row.message) : 'system'}
              <div
                class="sse-event-row"
                class:sse-event-system={row.kind !== 'message'}
                class:sse-event-error={row.kind !== 'message'}
              >
                <button
                  class="sse-event-main"
                  type="button"
                  aria-label={row.kind === 'message' ? `${direction === 'outgoing' ? 'Sent' : 'Received'} gRPC message` : row.title}
                  onclick={() => toggleRow(row.key)}
                >
                  <span
                    class="sse-event-arrow ws-event-arrow"
                    class:incoming={direction === 'incoming'}
                    class:outgoing={direction === 'outgoing'}
                    class:system={direction === 'system'}
                    aria-hidden="true"
                  >
                    {#if row.kind === 'message'}
                      {#if direction === 'outgoing'}
                        <svg width="0.8125rem" height="0.8125rem" viewBox="0 0 13 13" fill="none">
                          <path d="M6.5 11V2M3 5l3.5-3L10 5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
                        </svg>
                      {:else}
                        <svg width="0.8125rem" height="0.8125rem" viewBox="0 0 13 13" fill="none">
                          <path d="M6.5 2v9M3 8l3.5 3L10 8" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
                        </svg>
                      {/if}
                    {:else}
                      <svg width="0.8125rem" height="0.8125rem" viewBox="0 0 13 13" fill="none">
                        <circle cx="6.5" cy="6.5" r="5.5" stroke="currentColor" stroke-width="1.2"/>
                        <path d="M6.5 4v3.5M6.5 9.5v.3" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
                      </svg>
                    {/if}
                  </span>
                  <span class="sse-badge {grpcRowBadgeClass(row)}">{grpcRowBadgeLabel(row)}</span>
                  <span class="sse-event-preview">
                    {row.kind === 'message' ? row.preview : row.title}
                  </span>
                  <span class="sse-event-time">{formatGrpcTime(row.timestamp)}</span>
                  <span class="sse-expand-chevron" style="transform: rotate({expanded ? 180 : 0}deg)" aria-hidden="true">
                    <Chevron />
                  </span>
                </button>
                {#if expanded}
                  <div class="sse-event-body">
                    {#if row.kind === 'message'}
                      <!-- eslint-disable-next-line svelte/no-at-html-tags -->
                      <pre use:chainWheel class="sse-event-data-viewer sse-event-pre sse-event-data-json"><code>{@html renderGrpcBodyHtml(row.body)}</code></pre>
                    {:else if row.kind === 'rejected'}
                      <div class="rt-handshake grpc-system-detail">
                        <p class="grpc-system-reason">{row.detail}</p>
                      </div>
                    {:else if row.kind === 'cancelled'}
                      <div class="rt-handshake grpc-system-detail">
                        <p>You have cancelled the execution of the method.</p>
                        <p class="grpc-system-reason">{row.detail}</p>
                        <p>{grpcTrailerSummary()}</p>
                      </div>
                    {:else}
                      <div class="rt-handshake grpc-system-detail">
                        <p class="grpc-system-reason">{row.detail}</p>
                        <p>{grpcTrailerSummary()}</p>
                      </div>
                    {/if}
                  </div>
                {/if}
              </div>
            {/each}
            <ShowMore older className="sse-pagination-row" shown={visibleGrpcRows.length} total={filteredGrpcRows.length} step={PAGE_SIZE} onmore={() => (visibleCount += PAGE_SIZE)} />
            {#if receivedCount > shownMessages.length}
              <div class="show-more sse-pagination-row stream-dropped-note">{droppedSummary(shownMessages.length, receivedCount, 'message')}</div>
            {/if}
          </div>
        {/if}
      </div>

    {:else if vm.grpcResponseTab === 'metadata'}
      <div class="response-headers-table" id="grpc-response-metadata" role="tabpanel" bind:this={metadataPanelEl}>
        {#if response.headers?.length}
          {#each response.headers as h, eachIndex (eachIndex)}
            <div class="resp-header-row">
              <span class="resp-header-key">{h.key}</span>
              <span class="resp-header-val">{h.value}</span>
            </div>
          {/each}
        {:else}
          <EmptyState title="No response metadata" className="response-placeholder response-empty-state" />
        {/if}
      </div>

    {:else if vm.grpcResponseTab === 'trailers'}
      <div class="response-headers-table" id="grpc-response-trailers" role="tabpanel" bind:this={trailersPanelEl}>
        {#if response.trailers?.length}
          {#each response.trailers as h, eachIndex (eachIndex)}
            <div class="resp-header-row">
              <span class="resp-header-key">{h.key}</span>
              <span class="resp-header-val">{h.value}</span>
            </div>
          {/each}
        {:else}
          <EmptyState title="No response trailers" className="response-placeholder response-empty-state" />
        {/if}
      </div>

    {:else if vm.grpcResponseTab === 'scripts'}
      <div class="test-results-panel" id="grpc-response-scripts" role="tabpanel" bind:this={testResultsPanel}>
        <ScriptResults preRequestResult={response.preRequestResult} testResult={response.testResult} stateKey={vm.activeRequestId} scrollEl={testResultsPanel} />
      </div>
    {/if}

  {:else}
    <ResponseIdleState kind="grpc" />
  {/if}
</div>

<style>
  .grpc-status-method {
    flex: 1 1 auto;
    min-width: 0;
    max-width: min(36vw, 28.75rem);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .grpc-system-detail {
    display: flex;
    flex-direction: column;
    gap: var(--space-2-5);
    padding: var(--space-2-5) var(--space-3);
    color: var(--text-2);
    font-size: var(--text-label);
    line-height: var(--leading-normal);
  }

  .grpc-system-detail p {
    margin: 0;
  }

  .grpc-system-reason {
    color: var(--s5xx);
  }
</style>
