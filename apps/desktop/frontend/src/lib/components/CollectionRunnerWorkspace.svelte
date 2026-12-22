<script lang="ts">
  import PageHeader from './PageHeader.svelte';
  import VirtualList from './VirtualList.svelte';
  import AddCloseIcon from './AddCloseIcon.svelte';
  import { useClock } from '../clock.svelte';
  const now = useClock();
  import type { LinkedSecretFailure } from '../backend';
  import { untrack } from 'svelte';
  import { runnerFailedOnly, runnerScrollTops } from '../workspaceViewState';
  import type { Collection, CollectionRunnerResult, SavedRequest } from '../types/models';
  import { MAX_RUNNER_CONCURRENCY, MIN_RUNNER_CONCURRENCY } from '../concurrency';
  import Select from './Select.svelte';
  import { requestKindFromTransportLabel, requestKindShortLabel } from '../utils';
  import RequestTypeIcon from './RequestTypeIcon.svelte';
  import { COLLECTION_RUN_VERDICT_LABELS, collectionRunVerdict, relativeTime } from '../collectionRuns';
  import BirdSpinner from './BirdSpinner.svelte';

  let {
    collections,
    selectedCollectionId,
    filteredRequests,
    selectedRequestIds,
    selectedCount,
    delayMs,
    includeTags,
    excludeTags,
    iterations,
    dataFileName,
    dataRowCount,
    dataError,
    parallel,
    concurrency,
    running,
    preflighting = false,
    dataLoading = false,
    preflightFailures = [],
    heading,
    results,
    summary,
    lastRunAt = 0,
    methodColor,
    requestTabLabel,
    requestTransportLabel,
    requestTags,
    isRequestSkipped,
    onSelectCollection,
    onSetDelayMs,
    onSetIncludeTags,
    onSetExcludeTags,
    onSetIterations,
    onSelectDataFile,
    onClearDataFile,
    onSetParallel,
    onSetConcurrency,
    onToggleRequest,
    onSetRequestsSelected,
    onSelectFailed,
    onSelectAll,
    onDeselectAll,
    onReset,
    onDownloadReport,
    onRun,
    onStop,
    onDismissPreflightFailures,
  }: {
    collections: Collection[];
    selectedCollectionId: string;
    filteredRequests: SavedRequest[];
    selectedRequestIds: Set<string>;
    selectedCount: number;
    delayMs: number;
    includeTags: string;
    excludeTags: string;
    iterations: number;
    dataFileName: string;
    dataRowCount: number;
    dataError: string;
    parallel: boolean;
    concurrency: number;
    running: boolean;
    preflighting?: boolean;
    dataLoading?: boolean;
    preflightFailures?: { requestId: string; name: string; failures: LinkedSecretFailure[] }[];
    heading: string;
    results: CollectionRunnerResult[];
    summary: { total: number; completed: number; passed: number; failed: number; skipped: number; stopped?: number; testsPassed: number; testsTotal: number; duration: number; allPassed: boolean };
    lastRunAt?: number;
    methodColor: (method: string) => string;
    requestTabLabel: (request: SavedRequest) => string;
    requestTransportLabel: (request: SavedRequest) => string;
    requestTags: (request: SavedRequest) => string[];
    isRequestSkipped: (request: SavedRequest) => boolean;
    onSelectCollection: (collectionId: string) => void;
    onSetDelayMs: (value: string | number) => void;
    onSetIncludeTags: (value: string) => void;
    onSetExcludeTags: (value: string) => void;
    onSetIterations: (value: string | number) => void;
    onSelectDataFile: () => void | Promise<void>;
    onClearDataFile: () => void;
    onSetParallel: (value: boolean) => void;
    onSetConcurrency: (value: string | number) => void;
    onToggleRequest: (requestId: string) => void;
    onSetRequestsSelected: (requestIds: string[], selected: boolean) => void;
    onSelectFailed: () => void;
    onSelectAll: () => void;
    onDeselectAll: () => void;
    onReset: () => void;
    onDownloadReport: () => void | Promise<void>;
    onRun: () => void | Promise<void>;
    onStop: () => void;
    onDismissPreflightFailures?: () => void;
  } = $props();

  let selectedSet = $derived(selectedRequestIds);
  let collectionOptions = $derived(collections.map(collection => ({ value: collection.id, label: collection.name })));
  let locked = $derived(running || preflighting);
  let runnableCount = $derived(filteredRequests.filter(request => !isRequestSkipped(request)).length);
  let runCount = $derived(selectedCount * Math.max(1, iterations));
  let hasResults = $derived(results.length > 0);
  const RUNNER_ROW_HEIGHT = 38;
  let pageBody = $state<HTMLElement | undefined>();
  let failedOnly = $state(false);
  let loadedCollectionId = '';

  $effect.pre(() => {
    const id = selectedCollectionId || '__default__';
    if (id === loadedCollectionId) return;
    untrack(() => {
      loadedCollectionId = id;
      failedOnly = runnerFailedOnly.get(id) ?? false;
    });
  });

  $effect(() => {
    const id = selectedCollectionId || '__default__';
    const value = failedOnly;
    untrack(() => {
      if (id !== loadedCollectionId) return;
      if (value) runnerFailedOnly.set(id, true);
      else runnerFailedOnly.delete(id);
    });
  });

  $effect(() => {
    const id = selectedCollectionId || '__default__';
    const el = pageBody;
    if (!el) return;
    el.scrollTop = runnerScrollTops.get(id) ?? 0;
    const onScroll = () => {
      if (el.scrollTop > 0) runnerScrollTops.set(id, el.scrollTop);
      else runnerScrollTops.delete(id);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  });
  let failedCount = $derived(results.filter(isFailure).length);
  let shownResults = $derived(failedOnly && failedCount ? results.filter(isFailure) : results);
  let resultRows = $derived(shownResults.map(result => ({ key: `result:${result.runId}`, height: RUNNER_ROW_HEIGHT, result })));
  type RequestListRow =
    | { key: string; height: number; kind: 'folder'; path: string[] }
    | { key: string; height: number; kind: 'request'; request: SavedRequest };
  let requestRows = $derived.by(() => {
    const rows: RequestListRow[] = [];
    let previous: string[] = [];
    for (const request of filteredRequests) {
      const folder = request.folderPath;
      let shared = 0;
      while (shared < folder.length && folder[shared] === previous[shared]) shared += 1;
      if (folder.length && shared === folder.length && previous.length > shared) shared -= 1;
      for (let depth = shared; depth < folder.length; depth += 1) {
        rows.push({ key: `folder:${request.id}:${depth}`, height: 32, kind: 'folder', path: folder.slice(0, depth + 1) });
      }
      previous = folder;
      rows.push({ key: `request:${request.id}`, height: 52, kind: 'request', request });
    }
    return rows;
  });

  function isFailure(result: CollectionRunnerResult) {
    return result.status === 'failed' || result.status === 'error';
  }

  let folderSelections = $derived.by(() => {
    const folders: Record<string, { ids: string[]; selected: number }> = {};
    for (const request of filteredRequests) {
      if (isRequestSkipped(request)) continue;
      const selected = selectedSet.has(request.id) ? 1 : 0;
      for (let depth = 1; depth <= request.folderPath.length; depth += 1) {
        const key = folderKey(request.folderPath.slice(0, depth));
        const entry = (folders[key] ??= { ids: [], selected: 0 });
        entry.ids.push(request.id);
        entry.selected += selected;
      }
    }
    return folders;
  });
  let selectableFailed = $derived.by(() => {
    const failed = new Set(results.filter(isFailure).map(result => result.requestId));
    return filteredRequests.filter(request => failed.has(request.id) && !isRequestSkipped(request)).length;
  });

  function folderKey(path: string[]) {
    return JSON.stringify(path);
  }

  function partial(node: HTMLInputElement, value: boolean) {
    node.indeterminate = value;
    return { update(next: boolean) { node.indeterminate = next; } };
  }

  function inputValue(event: Event): string {
    return event.currentTarget instanceof HTMLInputElement ? event.currentTarget.value : '';
  }

  function statusLabel(result: CollectionRunnerResult) {
    if (result.status === 'queued') return 'Queued';
    if (result.status === 'running') return 'Running';
    if (result.status === 'skipped') return 'Skipped';
    if (result.status === 'error') return 'Error';
    return result.status === 'passed' ? 'Passed' : 'Failed';
  }
</script>

<section class="collection-runner-workspace" aria-label="Collection runner">
  <aside class="collection-runner-config">
    <div class="runner-group">
      <div class="runner-section-title">What to run</div>
      <div class="runner-field">
        <span>Collection</span>
        <Select
          value={selectedCollectionId}
          options={collectionOptions}
          ariaLabel="Collection"
          className="runner-select"
          disabled={locked || !collections.length}
          onChange={onSelectCollection}
        />
      </div>
      <label class="runner-field">
        <span>Only requests tagged</span>
        <input class="field" value={includeTags} placeholder="e.g. smoke, regression" aria-label="Include tags" oninput={(event) => onSetIncludeTags(inputValue(event))} disabled={locked} autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck={false} />
      </label>
      <label class="runner-field">
        <span>Skip requests tagged</span>
        <input class="field" value={excludeTags} placeholder="e.g. slow, local" aria-label="Exclude tags" oninput={(event) => onSetExcludeTags(inputValue(event))} disabled={locked} autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck={false} />
      </label>
    </div>
    <div class="runner-group">
      <div class="runner-section-title">How many times</div>
      <div class="runner-file-row">
        <button class="btn btn-secondary btn-lg runner-file-btn" type="button" onclick={onSelectDataFile} disabled={locked}>
          <svg width="0.875rem" height="0.875rem" viewBox="0 0 14 14" fill="none" aria-hidden="true">
            <path d="M3 1.5h5l3 3V12H3V1.5z" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>
            <path d="M8 1.7V4.5h2.8" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>
          </svg>
          <span class="runner-file-copy">
            <span>{dataFileName || 'Use a CSV or JSON file'}</span>
            {#if dataFileName}<small>{dataRowCount} row{dataRowCount === 1 ? '' : 's'} loaded</small>{/if}
          </span>
        </button>
        {#if dataFileName || dataError}
          <button class="btn btn-secondary btn-icon btn-lg runner-file-clear" type="button" aria-label="Remove runner data file" onclick={onClearDataFile} disabled={locked}>
            <AddCloseIcon />
          </button>
        {/if}
      </div>
      {#if dataError}
        <div class="runner-file-error">{dataError}</div>
      {/if}
      <label class="runner-field">
        <span>Iterations</span>
        <input class="field" type="number" min="1" step="1" value={iterations} oninput={(event) => onSetIterations(inputValue(event))} disabled={locked || dataRowCount > 0} />
        {#if dataRowCount > 0}<small class="runner-field-note">One iteration per data row.</small>{/if}
      </label>
    </div>
    <div class="runner-group">
      <div class="runner-section-title">Order &amp; pacing</div>
      <div class="segmented runner-order" role="radiogroup" aria-label="Order">
        <button class="segmented-item" type="button" role="radio" aria-checked={!parallel} disabled={locked} onclick={() => onSetParallel(false)}>One by one</button>
        <button class="segmented-item" type="button" role="radio" aria-checked={parallel} disabled={locked} onclick={() => onSetParallel(true)}>In parallel</button>
      </div>
      {#if parallel}
        <label class="runner-field">
          <span>Max concurrent requests</span>
          <input class="field"
            type="number"
            min={MIN_RUNNER_CONCURRENCY}
            max={MAX_RUNNER_CONCURRENCY}
            step="1"
            value={concurrency}
            oninput={(event) => onSetConcurrency(inputValue(event))}
            disabled={locked}
          />
        </label>
        <p class="runner-hint">
          Requests in an iteration run at the same time, so a test that saves a variable
          may not have finished before the next request reads it. Keep chained requests one by one.
        </p>
      {/if}
      <label class="runner-field">
        <span>Delay between requests (ms)</span>
        <input class="field" type="number" min="0" step="1" value={delayMs || ''} placeholder="0" oninput={(event) => onSetDelayMs(inputValue(event))} disabled={locked} />
      </label>
    </div>
    <div class="runner-actions">
      <button class="btn btn-secondary" type="button" onclick={onReset} disabled={locked}>Reset settings</button>
    </div>
  </aside>
  <section class="collection-runner-main">
    <PageHeader title={heading} className="runner-page-head">
      {#snippet subtitle()}<b>{selectedCount}</b> of {runnableCount} {runnableCount === 1 ? 'request' : 'requests'} × <b>{Math.max(1, iterations)}</b> {iterations === 1 ? 'iteration' : 'iterations'} = <b>{runCount}</b> {runCount === 1 ? 'call' : 'calls'} · {parallel ? 'in parallel' : 'one by one'}{delayMs ? ` · ${delayMs} ms apart` : ''}{/snippet}
      {#snippet actions()}
        {#if hasResults}
          <button class="btn btn-secondary runner-report-btn" type="button" onclick={onDownloadReport} disabled={running}>
            <svg width="0.875rem" height="0.875rem" viewBox="0 0 16 16" fill="none" aria-hidden="true">
              <path d="M8 2v7m0 0 3-3m-3 3L5 6" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
              <path d="M3 11.5V13h10v-1.5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
            Download report
          </button>
        {/if}
        {#if running}
          <button class="btn btn-secondary btn-danger" type="button" onclick={onStop}>Stop</button>
        {:else if preflighting}
          <button class="btn btn-secondary" type="button" onclick={onStop}><BirdSpinner size="1rem" label="Checking linked secrets" /> Cancel check</button>
        {:else}
          <button class="btn btn-primary runner-run-btn" type="button" onclick={onRun} disabled={!selectedCount || !collections.length || dataLoading || Boolean(dataError)}>
            <svg width="0.75rem" height="0.75rem" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5v14l11-7z"/></svg>
            Run {runCount} request{runCount === 1 ? '' : 's'}
          </button>
        {/if}
      {/snippet}
    </PageHeader>
    {#if preflightFailures.length}
      <section class="runner-preflight-alert" role="alert" aria-label="Linked secret preflight errors">
        <div class="runner-preflight-heading">
          <strong>Run stopped before sending requests</strong>
          <button class="btn btn-ghost btn-icon" type="button" aria-label="Dismiss linked secret errors" onclick={onDismissPreflightFailures}><AddCloseIcon /></button>
        </div>
        <p>Resolve the linked secrets below, then run the collection again.</p>
        <ul>
          {#each preflightFailures as item (item.requestId + item.name)}
            <li>
              <strong>{item.name}</strong>
              <ul>
                {#each item.failures as failure (failure.provider + failure.path + failure.field + failure.kind)}
                  <li>{failure.provider ? `${failure.provider}:${failure.path}${failure.field ? `#${failure.field}` : ''}` : 'Preflight'} — {failure.message}</li>
                {/each}
              </ul>
            </li>
          {/each}
        </ul>
      </section>
    {/if}
    <div class="runner-page-body" bind:this={pageBody}>
    {#if hasResults}
      {@const outcome = collectionRunVerdict(summary, running)}
      {@const verdict = outcome === 'passed' ? 'pass' : outcome === 'failed' ? 'fail' : outcome}
      <section class="runner-results-panel" aria-label="Run results">
        <div class="runner-results-summary">
          <div class="runner-verdict {verdict}">
            <span class="runner-verdict-icon" aria-hidden="true">
              {#if verdict === 'pass'}
                <svg width="0.875rem" height="0.875rem" viewBox="0 0 16 16" fill="none"><path d="M3 8.5l3 3 7-7" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
              {:else if verdict === 'fail'}
                <svg width="0.875rem" height="0.875rem" viewBox="0 0 16 16" fill="none"><path d="M5 5l6 6M11 5l-6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
              {:else if verdict === 'running'}
                <svg width="0.875rem" height="0.875rem" viewBox="0 0 24 24" fill="currentColor"><path d="M7 5v14l11-7z" /></svg>
              {:else}
                <svg width="0.75rem" height="0.75rem" viewBox="0 0 16 16" fill="currentColor"><rect x="3" y="3" width="10" height="10" rx="2" /></svg>
              {/if}
            </span>
            <span class="runner-stat">
              <span>Result</span>
              <strong class:pass={outcome === 'passed'} class:fail={outcome === 'failed'}>{COLLECTION_RUN_VERDICT_LABELS[outcome]}</strong>
            </span>
          </div>
          <div class="runner-stat">
            <span>Requests</span>
            <strong>{summary.completed}/{summary.total}</strong>
          </div>
          <div class="runner-stat">
            <span>Checks</span>
            <strong>{summary.testsPassed}/{summary.testsTotal}</strong>
          </div>
          <div class="runner-stat">
            <span>Duration</span>
            <strong>{summary.duration} ms</strong>
          </div>
          <div class="runner-progress-wrap">
            <div class="runner-progress" aria-hidden="true">
              <span class="runner-progress-pass" style={`width: ${summary.total ? (summary.passed / summary.total) * 100 : 0}%`}></span>
              <span class="runner-progress-fail" style={`width: ${summary.total ? (summary.failed / summary.total) * 100 : 0}%`}></span>
            </div>
            <span class="runner-progress-legend"><span class="pass">{summary.passed} passed</span>{#if summary.failed}{' · '}<span class="fail">{summary.failed} failed</span>{/if}{#if summary.skipped}{' · '}<span>{summary.skipped} skipped</span>{/if}</span>
          </div>
        </div>
        <div class="runner-results-toolbar">
          <div class="segmented runner-results-filter" role="radiogroup" aria-label="Show results">
            <button class="segmented-item" type="button" role="radio" aria-checked={!failedOnly || !failedCount} onclick={() => (failedOnly = false)}>All {results.length}</button>
            <button class="segmented-item" type="button" role="radio" aria-checked={failedOnly && failedCount > 0} disabled={!failedCount} onclick={() => (failedOnly = true)}>Failed {failedCount}</button>
          </div>
          {#if selectableFailed && !locked}
            <button class="btn btn-ghost btn-sm" type="button" onclick={onSelectFailed}>Select failed</button>
          {/if}
          {#if lastRunAt && !running}
            <p class="runner-last-run">Last run {relativeTime(lastRunAt, now())}{#if results.length < summary.total} · {results.length} of {summary.total} results kept{/if}</p>
          {/if}
        </div>
        <div class="runner-results-table">
          <div class="runner-result-row runner-result-head" aria-hidden="true">
            <span></span><span>Request</span><span>Status</span><span>Time</span><span>Checks</span>
          </div>
          <VirtualList rows={resultRows} rowHeight={RUNNER_ROW_HEIGHT} scroller={pageBody}>
            {#snippet row({ result })}
            <div class="runner-result-row" data-testid="runner-result-row" class:running={result.status === 'running'} class:pass={result.status === 'passed'} class:fail={result.status === 'failed' || result.status === 'error'}>
              <span class="collection-method {methodColor(result.method)}">{#if ['http', 'sse'].includes(requestKindFromTransportLabel(result.method))}{requestKindShortLabel(result.method)}{:else}<RequestTypeIcon kind={requestKindFromTransportLabel(result.method)} label={result.method} />{/if}</span>
              <div class="runner-request-main">
                <span>{result.name}</span>
                {#if iterations > 1}<small>iteration {result.iteration}</small>{/if}
              </div>
              <span class="runner-code-status">
                <span class="runner-code">{result.statusCode || '—'}</span>
                <span class="runner-status">{statusLabel(result)}</span>
              </span>
              <span class="runner-time">{result.duration ? `${result.duration} ms` : '—'}</span>
              <span class="runner-tests">{result.testsTotal ? `${result.testsPassed}/${result.testsTotal}` : '—'}</span>
              {#if result.error}<span class="runner-error">{result.error}</span>{/if}
              {#if result.tests?.some(test => !test.passed)}
                <ul class="runner-failures">
                  {#each result.tests.filter(test => !test.passed) as test, eachIndex (eachIndex)}
                    <li><span class="runner-failure-mark">Failed</span> {test.name}{#if test.error}<span class="runner-failure-detail">{test.error}</span>{/if}</li>
                  {/each}
                </ul>
              {/if}
            </div>
            {/snippet}
          </VirtualList>
        </div>
      </section>
    {/if}
    <section class="runner-selection" aria-label="Requests to run">
      <div class="runner-selection-head">
        <strong>Requests to run</strong>
        <span class="runner-selection-count">{selectedCount} of {runnableCount} selected</span>
        <div class="runner-selection-actions">
          <button class="btn btn-ghost btn-sm" type="button" onclick={onSelectAll} disabled={locked || !runnableCount}>Select all</button>
          <button class="btn btn-ghost btn-sm" type="button" onclick={onDeselectAll} disabled={locked || !selectedCount}>Deselect all</button>
        </div>
      </div>
      <div class="runner-request-list">
        {#if !collections.length}
          <div class="empty-state runner-empty"><span class="empty-state-title">No collections in this workspace</span></div>
        {:else if !filteredRequests.length && !includeTags.trim() && !excludeTags.trim()}
          <div class="empty-state runner-empty"><span class="empty-state-title">No requests in this collection</span></div>
        {:else if !filteredRequests.length}
          <div class="empty-state runner-empty"><span class="empty-state-title">No requests match the current filters</span></div>
        {:else}
          <VirtualList rows={requestRows} rowHeight={52} scroller={pageBody}>
            {#snippet row(item)}
            {#if item.kind === 'folder'}
              {@const folder = folderSelections[folderKey(item.path)]}
              {@const all = Boolean(folder && folder.selected === folder.ids.length)}
              <label class="runner-folder" class:skipped={!folder}>
                <input
                  type="checkbox"
                  class="check"
                  checked={all}
                  use:partial={Boolean(folder?.selected && !all)}
                  disabled={locked || !folder}
                  aria-label={`Select folder ${item.path.join(' / ')}`}
                  onchange={() => folder && onSetRequestsSelected(folder.ids, !all)}
                />
                <span>{item.path.join(' / ')}</span>
                {#if folder}<small>{folder.selected} of {folder.ids.length}</small>{/if}
              </label>
            {:else}
            {@const request = item.request}
            {@const skipped = isRequestSkipped(request)}
            {@const tags = requestTags(request)}
            {@const transportLabel = requestTransportLabel(request)}
            <label class="runner-request-row" data-testid="runner-request-row" class:selected={selectedSet.has(request.id)} class:skipped={skipped}>
              <input
                type="checkbox"
                class="check"
                checked={selectedSet.has(request.id)}
                disabled={locked || skipped}
                aria-label={`Select ${requestTabLabel(request)}`}
                onchange={() => onToggleRequest(request.id)}
              />
              <span class="collection-method {methodColor(transportLabel)}">{#if ['http', 'sse'].includes(requestKindFromTransportLabel(transportLabel))}{requestKindShortLabel(transportLabel)}{:else}<RequestTypeIcon kind={requestKindFromTransportLabel(transportLabel)} label={transportLabel} />{/if}</span>
              <span class="runner-request-copy">
                <strong>{requestTabLabel(request)}</strong>
                <small>{request.url}</small>
              </span>
              <span class="runner-request-tags">
                {#if skipped}
                  <span class="runner-not-runnable">can't run here</span>
                {:else}
                  {#each tags.slice(0, 3) as tag (tag)}<span>{tag}</span>{/each}
                {/if}
              </span>
            </label>
            {/if}
            {/snippet}
          </VirtualList>
        {/if}
      </div>
    </section>
    </div>
  </section>
</section>
