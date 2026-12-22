<script lang="ts">
  import { untrack } from 'svelte';
  import { editorVm } from '../stores/editorVm';
  import { kafkaDiscovery, kafkaStreams } from '../stores/kafka.svelte';
  import { kafkaSchemaLabel, type KafkaRecord } from '../kafka';
  import { tabListKeyboard } from '../a11y';
  import ScriptResults from './ScriptResults.svelte';
  import KurloBird from './KurloBird.svelte';
  import EmptyState from './EmptyState.svelte';
  import ResponseIdleState from './ResponseIdleState.svelte';
  import StreamHeader from './StreamHeader.svelte';
  import { byteLength, clipboardCopy, prettyJson } from '../utils';
  import { hideCleared, messagePreview, MESSAGE_SHOWN_CHARS } from '../streamPanel';
  import VirtualList from './VirtualList.svelte';

  const vm = editorVm();

  type DetailTab = 'value' | 'key' | 'headers' | 'metadata';

  const initialKafkaState = vm.activeRequestId ? vm.kafkaPanelStates.get(vm.activeRequestId) : undefined;
  let query = $state(initialKafkaState?.query ?? '');
  let topic = $state(initialKafkaState?.topic ?? '');
  let detail = $state<DetailTab>(initialKafkaState?.detail ?? 'value');
  let selected = $state.raw<KafkaRecord>();
  let tab = $state<'messages' | 'scripts'>(initialKafkaState?.tab ?? 'messages');
  let searchOpen = $state(initialKafkaState?.searchOpen ?? false);
  let clearedCount = $state(initialKafkaState?.clearedCount ?? 0);
  let ranMode = $state(initialKafkaState?.ranMode);
  let testResultsPanel = $state<HTMLDivElement | null>(null);
  let initialSelectedKey = initialKafkaState?.selectedKey ?? '';
  let recordKey = (r: KafkaRecord) => `${r.topic}:${r.partition}:${r.offset}:${r.timestamp}`;

  $effect(() => {
    if (!selected && initialSelectedKey && allRecords.length) {
      const match = allRecords.find(r => recordKey(r) === initialSelectedKey);
      if (match) selected = match;
      initialSelectedKey = '';
    }
  });

  $effect(() => {
    const id = vm.activeRequestId;
    if (!id) return;
    vm.kafkaPanelStates.set(id, {
      query,
      topic,
      detail,
      selectedKey: selected ? recordKey(selected) : initialSelectedKey,
      tab,
      searchOpen,
      clearedCount,
      listScrollTop: vm.kafkaPanelStates.get(id)?.listScrollTop ?? 0,
      detailScrollTop: vm.kafkaPanelStates.get(id)?.detailScrollTop ?? 0,
      ranMode,
    });
  });
  let allRecords = $derived.by((): KafkaRecord[] => {
    if (vm.loading) return kafkaStreams.get(vm.activeRequestId) ?? [];
    try {
      const parsed = JSON.parse(vm.response?.body || '[]');
      return Array.isArray(parsed) ? parsed : [];
    } catch { return []; }
  });
  let records = $derived(hideCleared(allRecords, clearedCount));
  let topics = $derived([...new Set(allRecords.map(record => record.topic))]);
  let topicOptions = $derived([{ value: '', label: 'All topics' }, ...topics.map(value => ({ value, label: value }))]);
  let recordsSize = $derived(records.reduce((total, r) => total + byteLength(r.key ?? '') + byteLength(r.value ?? ''), 0));
  let filtered = $derived.by(() => {
    const needle = query.trim().toLowerCase();
    if (!needle && !topic) return records;
    return records.filter(r => (!topic || r.topic === topic) && (!needle || [r.topic, r.key, r.value, r.offset].some(v => v?.toLowerCase().includes(needle))));
  });

  $effect(() => {
    if (vm.loading) clearedCount = 0;
  });

  function clearFilters() {
    query = '';
    searchOpen = false;
    topic = '';
  }
  let rows = $derived(filtered.map((record, index) => ({ key: record.topic + '/' + record.partition + '/' + (record.offset ?? 'i' + index), height: 30, record })));
  let current = $derived(selected && filtered.includes(selected) ? selected : filtered[0]);
  let testCount = $derived((vm.response?.testResult?.tests?.length ?? 0) + (vm.response?.preRequestResult?.tests?.length ?? 0));
  let started = $derived(vm.loading || !!vm.response);
  let error = $derived(vm.requestError || vm.response?.error || kafkaDiscovery.error);
  $effect(() => {
    if (vm.loading || (error && !ranMode)) ranMode = untrack(() => vm.kafka.mode);
  });

  let status = $derived(vm.loading ? (vm.kafka.mode === 'consume' ? 'Streaming' : 'Producing') : vm.response?.status ?? '');

  function pretty(text: string | null | undefined) {
    if (text === null || text === undefined) return 'null';
    return prettyJson(text);
  }

  let detailText = $derived.by(() => {
    if (!current) return '';
    if (detail === 'key') return pretty(current.key);
    if (detail === 'headers') return current.headers?.length ? current.headers.map(h => `${h.key}: ${h.value ?? 'null'}`).join('\n') : 'No headers';
    if (detail === 'metadata') {
      const { value: _value, key: _key, headers: _headers, ...rest } = current;
      return JSON.stringify(rest, null, 2);
    }
    return pretty(current.value);
  });

  function time(value: string) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? value : date.toLocaleTimeString('en-US', { hour12: false });
  }

  function preview(value: string | null) {
    return value === null ? 'null' : messagePreview(value);
  }
</script>

{#snippet kafkaStatus()}
  <span class="kafka-status" class:live={vm.loading} class:stopped={!vm.loading && status === 'Stopped'}>{#if vm.loading}<span class="live-dot" aria-hidden="true"></span>{/if}{status}</span>
{/snippet}

{#snippet kafkaMeta()}
  {#if !vm.loading && vm.response?.duration}<span class="stream-meta-item"><span class="sse-summary-dot"></span><span>{vm.response.duration} ms</span></span>{/if}
{/snippet}

<div class="response-area ws-panel kafka-response" aria-label="Kafka response">
  {#if !started && !error}
    <ResponseIdleState kind={vm.kafka.mode === 'consume' ? 'kafka-consume' : 'kafka-produce'} />
  {:else if error && !records.length && !vm.loading}
    <div class="response-placeholder error" role="textbox" aria-readonly="true" tabindex="0">
      <div class="request-error-shell">
        <div class="request-error-title">{kafkaDiscovery.error && !vm.response ? 'Could not reach the brokers' : (ranMode ?? vm.kafka.mode) === 'consume' ? 'Could not consume' : 'Could not produce'}</div>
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
      count={records.length}
      noun="message"
      size={recordsSize}
      tabs={[{ id: 'messages', label: 'Messages', badge: records.length }, { id: 'scripts', label: 'Scripts', badge: testCount || undefined }]}
      bind:tab
      bind:filter={topic}
      filterOptions={topicOptions}
      filterLabel="Filter by topic"
      bind:query
      bind:searchOpen
      matched={filtered.length}
      onClear={() => (clearedCount = allRecords.length)}
      canRestore={clearedCount > 0}
      onRestore={() => (clearedCount = 0)}
      status={kafkaStatus}
      meta={kafkaMeta}
    />

    {#if error}<div class="stream-error" role="status">{error}</div>{/if}
    {#if !vm.loading}{#each vm.response?.warnings ?? [] as warning (warning)}<p class="message-cut" role="status">{warning}</p>{/each}{/if}

    {#if tab === 'scripts'}
      <div class="response-tab-panel test-results-panel" role="tabpanel" bind:this={testResultsPanel}><ScriptResults preRequestResult={vm.response?.preRequestResult} testResult={vm.response?.testResult} stateKey={vm.activeRequestId} scrollEl={testResultsPanel} /></div>
    {:else if !records.length}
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
        <section class="record-list" aria-label="Kafka records">
          <div class="record-head" aria-hidden="true"><span>Time</span><span>Topic</span><span>Partition / offset</span><span>Key</span><span>Value</span><span>Schema</span></div>
          {#if rows.length}
            <VirtualList {rows} rowHeight={30} className="record-rows" role="listbox" ariaLabel="Records" selectedKey={rows.find(item => item.record === current)?.key} onSelectKey={key => selected = rows.find(item => item.key === key)?.record}>
              {#snippet row({ record: r })}
                <button type="button" class="kafka-record" class:chosen={r === current} role="option" aria-selected={r === current} onclick={() => selected = r}>
                  <time>{time(r.timestamp)}</time>
                  <span class="record-topic">{r.topic}</span>
                  <span class="record-pos">{r.partition}{r.offset ? ' / ' + r.offset : ''}</span>
                  <span class="record-key" class:muted={r.key === null}>{r.key == null ? '—' : messagePreview(r.key)}</span>
                  <span class="record-preview" class:muted={r.value === null}>{preview(r.value)}</span>
                  <span class="validation" class:bad={!!r.schemaIssue}>{kafkaSchemaLabel(r)}</span>
                </button>
              {/snippet}
            </VirtualList>
          {:else}
            <EmptyState title={query.trim() ? `No messages match “${query.trim()}”` : 'No messages on this topic'} className="record-empty">
              <button class="btn btn-ghost btn-sm" type="button" onclick={clearFilters}>Clear filter</button>
            </EmptyState>
          {/if}
        </section>
        <section class="record-detail" aria-label="Selected Kafka record">
          <div class="detail-bar">
            <div class="tab-bar detail-tabs" role="tablist" aria-label="Record part" use:tabListKeyboard>
              {#each [['value', 'Value'], ['key', 'Key'], ['headers', 'Headers'], ['metadata', 'Metadata']] as [id, label] (id)}
                <button type="button" role="tab" class="tab" class:active={detail === id} aria-selected={detail === id} tabindex={detail === id ? 0 : -1} onclick={() => detail = id as DetailTab}>{label}{#if id === 'headers' && current?.headers?.length}<span class="badge">{current.headers.length}</span>{/if}</button>
              {/each}
            </div>
            {#if detail === 'value' && current?.encoding}<span class="detail-meta">{current.encoding}</span>{/if}
            {#if detail === 'key' && current?.keyEncoding}<span class="detail-meta">{current.keyEncoding}</span>{/if}
            <button type="button" class="btn btn-ghost btn-sm copy" disabled={!current} onclick={() => clipboardCopy(detailText)}>Copy</button>
          </div>
          {#if detail === 'key' && current?.keyIssue}<div class="stream-error">{current.keyIssue}</div>
          {:else if detail !== 'key' && current?.schemaIssue}<div class="stream-error">{current.schemaIssue}</div>{/if}
          {#if detailText.length > MESSAGE_SHOWN_CHARS}<p class="message-cut" role="status">The first 256 KB are shown. Copy takes the whole text.</p>{/if}
          <pre>{detailText.slice(0, MESSAGE_SHOWN_CHARS)}</pre>
        </section>
      </div>
    {/if}
  {/if}
</div>

<style>
  .kafka-response { display: flex; flex: 1; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; container-type: inline-size; }
  .kafka-status { display: inline-flex; align-items: center; gap: var(--space-1-5); color: var(--success); font-size: var(--text-label); font-weight: var(--weight-medium); }
  .kafka-status.live { color: var(--accent-text); }
  .kafka-status.stopped { color: var(--text-2); }
  .live-dot { width: 0.4375rem; height: 0.4375rem; border-radius: 50%; background: currentColor; animation: kafka-pulse 1.2s ease-in-out infinite; }
  @keyframes kafka-pulse { 50% { opacity: 0.3; } }
  .stream-columns { flex: 1; display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); min-height: 0; }
  section { display: flex; flex-direction: column; min-width: 0; min-height: 0; }
  .record-detail { border-inline-start: 0.0625rem solid var(--border); }
  .record-head, .kafka-record { display: grid; grid-template-columns: 4.5rem minmax(4rem, 1fr) 6.5rem minmax(3rem, 0.8fr) minmax(0, 2fr) 6rem; align-items: center; gap: var(--space-2); padding: 0 var(--space-2-5); }
  .record-head { height: 1.75rem; border-bottom: 0.0625rem solid var(--border-subtle); color: var(--text-3); font-size: var(--text-micro); font-weight: var(--weight-medium); }
  .record-head > :last-child { text-align: end; }
  section > :global(.record-rows) { flex: 1 1 0; min-height: 0; }
  .kafka-record { width: 100%; height: 1.875rem; border: none; border-bottom: 0.0625rem solid var(--border-subtle); background: transparent; color: var(--text); font: inherit; font-size: var(--text-caption); text-align: start; cursor: pointer; }
  .kafka-record:hover { background: var(--hover); }
  .kafka-record.chosen { background: var(--accent-dim); }
  .kafka-record > span, .kafka-record > time { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .kafka-record time, .record-pos { color: var(--text-3); font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
  .record-topic { color: var(--accent-badge-text); }
  .record-key, .record-preview { font-family: var(--font-mono); }
  .muted { color: var(--text-3); }
  .validation { color: var(--success); font-size: var(--text-micro); text-align: end; }
  .validation.bad { color: var(--danger); }
  .message-cut { margin: 0; padding: var(--space-2) var(--space-3); border-bottom: 0.0625rem solid var(--border-subtle); color: var(--text-3); font-size: var(--text-caption); }
  .detail-bar { display: flex; flex-wrap: nowrap; align-items: center; gap: var(--space-2); padding: 0 var(--space-2) 0 var(--space-3); border-bottom: 0.0625rem solid var(--border-subtle); }
  .detail-tabs { flex: 0 1 auto; min-width: 0; overflow-x: auto; scrollbar-width: none; border-bottom: none; }
  .detail-meta { color: var(--text-3); font-size: var(--text-caption); }
  .copy { flex: none; margin-inline-start: auto; }
  pre { flex: 1; margin: 0; overflow: auto; padding: var(--space-2) var(--space-3); white-space: pre-wrap; overflow-wrap: anywhere; color: var(--text); font: var(--text-code) / var(--leading-normal) var(--font-mono); -webkit-user-select: text; user-select: text; }
  .stream-error { padding: var(--space-2) var(--space-3); color: var(--danger); font-size: var(--text-label); overflow-wrap: anywhere; }
  @container (max-width: 46rem) {
    .stream-columns { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 3fr) minmax(0, 2fr); }
    .record-detail { border-inline-start: none; border-top: 0.0625rem solid var(--border); }
  }
  @container (max-width: 30rem) {
    .record-head, .kafka-record { grid-template-columns: 4rem minmax(3rem, 1fr) minmax(0, 1.5fr); padding-inline: var(--space-2); }
    .detail-tabs :global(.tab) { padding-inline: var(--space-1-5); }
    .record-head > :nth-child(3), .record-head > :nth-child(4), .record-head > :nth-child(6), .record-pos, .record-key, .validation { display: none; }
  }
</style>
