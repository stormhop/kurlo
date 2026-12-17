<script lang="ts">
  import { onDestroy } from 'svelte';
  import ScriptLogLine from './ScriptLogLine.svelte';
  import { scriptLogMatches, scriptOutputText, scriptTestMatches, type ScriptTestLine } from '../scriptLogs';
  import { editorVm } from '../stores/editorVm';
  import { clipboardCopy } from '../utils';

  type ScriptOutput = { tests?: ScriptTestLine[] | null; logs?: string[] | null; error?: string } | null | undefined;

  const vm = editorVm();

  let {
    preRequestResult,
    testResult,
    stateKey = '',
    scrollEl = null,
  }: {
    preRequestResult: ScriptOutput;
    testResult: ScriptOutput;
    stateKey?: string;
    scrollEl?: HTMLElement | null;
  } = $props();

  let localFilter = $state('');
  const filter = $derived(stateKey ? vm.scriptResultsFilter(stateKey) : localFilter);
  let copied = $state(false);
  let copiedTimer: ReturnType<typeof setTimeout> | undefined;

  function setFilter(value: string) {
    if (stateKey) vm.setScriptResultsFilter(value, stateKey);
    else localFilter = value;
  }

  $effect(() => {
    if (!scrollEl || !stateKey) return;
    const el = scrollEl;
    const key = stateKey;
    el.scrollTop = vm.scriptResultsScrollTop(key);
    const onScroll = () => {
      vm.setScriptResultsScrollTop(el.scrollTop, key);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      el.removeEventListener('scroll', onScroll);
    };
  });

  function testSummaryFor(tests: Array<{ passed: boolean }>) {
    if (!tests.length) return null;
    const passed = tests.filter(test => test.passed).length;
    return { passed, total: tests.length, allPassed: passed === tests.length };
  }

  function section(title: string, result: ScriptOutput) {
    const tests = result?.tests ?? [];
    const logs = result?.logs ?? [];
    return {
      title,
      error: result?.error ?? '',
      tests,
      logs,
      visibleTests: tests.filter(test => scriptTestMatches(test, filter)),
      visibleLogs: logs.filter(line => scriptLogMatches(line, filter)),
      summary: testSummaryFor(tests),
    };
  }

  const preRequest = $derived(section('Pre-request', preRequestResult));
  const tests = $derived(section('Tests', testResult));
  const hasOutput = $derived([preRequest, tests].some(part => part.error || part.tests.length || part.logs.length));
  const filtering = $derived(filter.trim().length > 0);

  function errorVisible(part: { error: string }) {
    return Boolean(part.error) && (!filtering || part.error.toLowerCase().includes(filter.trim().toLowerCase()));
  }

  function blockVisible(part: { error: string; tests: ScriptTestLine[]; logs: string[]; visibleTests: ScriptTestLine[]; visibleLogs: string[] }) {
    if (!part.error && !part.tests.length && !part.logs.length) return false;
    return !filtering || errorVisible(part) || part.visibleTests.length > 0 || part.visibleLogs.length > 0;
  }

  async function copyOutput() {
    const text = scriptOutputText([preRequest, tests].map(part => ({
      title: part.title,
      error: errorVisible(part) ? part.error : '',
      tests: part.visibleTests,
      logs: part.visibleLogs,
    })));
    await clipboardCopy(text);
    copied = true;
    if (copiedTimer) clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => (copied = false), 1600);
  }

  onDestroy(() => {
    if (copiedTimer) clearTimeout(copiedTimer);
  });
</script>

{#snippet testRow(t: ScriptTestLine)}
  <div class="test-row" class:pass={t.passed} class:fail={!t.passed}>
    <span class="test-icon">
      {#if t.passed}
        <svg width="0.8125rem" height="0.8125rem" viewBox="0 0 13 13" fill="none"><circle cx="6.5" cy="6.5" r="5.5" stroke="currentColor" stroke-width="1.3"/><path d="M4 6.5l2 2 3-3" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>
      {:else}
        <svg width="0.8125rem" height="0.8125rem" viewBox="0 0 13 13" fill="none"><circle cx="6.5" cy="6.5" r="5.5" stroke="currentColor" stroke-width="1.3"/><path d="M4.5 4.5l4 4M8.5 4.5l-4 4" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>
      {/if}
    </span>
    <span class="test-name">{t.name}</span>
    {#if t.error}<span class="test-err">{t.error}</span>{/if}
  </div>
{/snippet}

{#if hasOutput}
  <div class="script-results-toolbar">
    <div class="field field-sm field-wrap script-results-filter">
      <svg width="0.75rem" height="0.75rem" viewBox="0 0 13 13" fill="none" aria-hidden="true">
        <path d="M1.75 2.25h9.5L7.5 6.75v3.5l-2 1v-4.5L1.75 2.25z" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round"/>
      </svg>
      <input
        value={filter}
        oninput={event => setFilter(event.currentTarget.value)}
        placeholder="Filter"
        aria-label="Filter tests and logs"
        autocomplete="off"
        autocorrect="off"
        autocapitalize="none"
        spellcheck={false}
        onkeydown={event => { if (event.key === 'Escape' && filter) { event.stopPropagation(); setFilter(''); } }}
      />
    </div>
    <button class="btn btn-ghost btn-sm script-results-copy" type="button" onclick={() => void copyOutput()}>{copied ? 'Copied' : 'Copy'}</button>
  </div>
{/if}

{#if blockVisible(preRequest)}
  <div class="script-result-block">
    <div class="script-result-header">
      <svg width="0.8125rem" height="0.8125rem" viewBox="0 0 13 13" fill="none"><path d="M1.5 2.5h3l2 8h3.5M7.5 6h2.5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      Pre-request
      {#if preRequest.error}
        <span class="script-error-badge">Error</span>
      {:else if preRequest.summary}
        <span class:script-ok-badge={preRequest.summary.allPassed} class:script-fail-badge={!preRequest.summary.allPassed}>{preRequest.summary.passed}/{preRequest.summary.total} passed</span>
      {:else}
        <span class="script-ok-badge">OK</span>
      {/if}
    </div>
    {#if errorVisible(preRequest)}
      <div class="script-error-msg">{preRequest.error}</div>
    {/if}
    {#each preRequest.visibleTests as t, eachIndex (eachIndex)}
      {@render testRow(t)}
    {/each}
    {#each preRequest.visibleLogs as log, eachIndex (eachIndex)}
      <ScriptLogLine line={log} />
    {/each}
  </div>
{/if}

{#if blockVisible(tests)}
  <div class="script-result-block">
    <div class="script-result-header">
      <svg width="0.8125rem" height="0.8125rem" viewBox="0 0 13 13" fill="none"><path d="M2 6.5l2.5 2.5 6.5-5.5" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>
      Tests
      {#if tests.summary}
        <span class:script-ok-badge={tests.summary.allPassed} class:script-fail-badge={!tests.summary.allPassed}>{tests.summary.passed}/{tests.summary.total} passed</span>
      {/if}
    </div>
    {#if errorVisible(tests)}
      <div class="script-error-msg">{tests.error}</div>
    {/if}
    {#each tests.visibleTests as t, eachIndex (eachIndex)}
      {@render testRow(t)}
    {/each}
    {#each tests.visibleLogs as log, eachIndex (eachIndex)}
      <ScriptLogLine line={log} />
    {/each}
  </div>
{/if}

{#if !hasOutput}
  <div class="test-results-empty">No scripts ran for this request.</div>
{:else if filtering && !blockVisible(preRequest) && !blockVisible(tests)}
  <div class="test-results-empty">Nothing matches “{filter.trim()}”.</div>
{/if}
