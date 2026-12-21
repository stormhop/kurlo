<script lang="ts">
  import { overflowFade } from '../overflowFade';
  import { DEFAULT_AUTOSAVE_DELAY_MS } from '../autosaveDelay';
  import { NAME_MAX_LENGTH } from '../constants';
  import { tabListKeyboard } from '../a11y';
  import { loadRunKey, loadTestFingerprint, normalizeLoadTest } from '../loadTests';
  import { executorDurationMs, executorModel, executorPeak, formatDuration } from '../loadPresets';
  import type { LoadTestTab } from '../stores/features/loadTests';
  import type { Collection, Environment, SavedRequest } from '../types/models';
  import type { LoadDataPreview, K6ExportResult, K6Info, LoadRunResult, LoadRunState, LoadTest } from '../wire';
  import K6MissingDialog from './K6MissingDialog.svelte';
  import LoadRunPanel from './LoadRunPanel.svelte';
  import K6ExportModal from './K6ExportModal.svelte';
  import LoadDataTab from './LoadDataTab.svelte';
  import LoadFlowEditor from './LoadFlowEditor.svelte';
  import LoadProfileEditor from './LoadProfileEditor.svelte';
  import Select from './Select.svelte';
  import { environmentColorVar } from '../environmentColors';
  import SaveActions from './SaveActions.svelte';
  import LoadValidationMessages from './LoadValidationMessages.svelte';
  import MenuIcon from './MenuIcon.svelte';
  import { tick } from 'svelte';
  import { focusFirstMenuItem, handleMenuKeydown } from '../menuKeyboard';

  const VALIDATE_DEBOUNCE_MS = 300;

  let {
    collection,
    loadTest,
    isDraft = false,
    requests,
    environments,
    activeEnvironmentId = '',
    loadTestTab = $bindable<LoadTestTab>('flow'),
    autosave = false,
    autosaveDelayMs = DEFAULT_AUTOSAVE_DELAY_MS,
    saveState = 'idle',
    workspaceBlocked = false,
    onSave,
    onValidate,
    onOpenRequest,
    onExport,
    onSaveScript,
    onChooseData,
    onPreviewData,
    onSaveFolder,
    onCopy,
    run,
    logLines,
    logKey,
    result,
    k6Info,
    k6MissingOpen = $bindable(false),
    onRun,
    onStop,
    onLoadResult,
    onOpenDashboard,
    onOpenReport,
    onSaveSummary,
    onChooseK6,
    onCheckK6,
    onOpenK6Guide,
    exportRequestId = '',
    onExportRequestHandled = () => {},
    pendingEdits = null,
    onEdits = () => {},
  }: {
    collection: Collection | undefined;
    loadTest: LoadTest | undefined;
    isDraft?: boolean;
    requests: SavedRequest[];
    environments: Environment[];
    activeEnvironmentId?: string;
    loadTestTab: LoadTestTab;
    autosave?: boolean;
    autosaveDelayMs?: number;
    saveState?: 'idle' | 'saving' | 'saved';
    workspaceBlocked?: boolean;
    onSave: (collectionId: string, draft: LoadTest, baseFingerprint: string) => Promise<boolean>;
    onValidate: (collectionId: string, draft: LoadTest) => Promise<string[]>;
    onOpenRequest: (requestId: string) => void;
    onExport: (collectionId: string, draft: LoadTest, inlineSecrets: boolean, folder: boolean) => Promise<K6ExportResult>;
    onChooseData: () => Promise<LoadDataPreview | null>;
    onPreviewData: (path: string) => Promise<LoadDataPreview>;
    onSaveFolder: (collectionId: string, draft: LoadTest, inlineSecrets: boolean) => Promise<boolean>;
    onSaveScript: (fileName: string, script: string) => Promise<boolean>;
    onCopy: (text: string) => void;
    run: LoadRunState;
    logLines: string[];
    logKey: string;
    result: LoadRunResult | null;
    k6Info: K6Info | null;
    k6MissingOpen: boolean;
    onRun: (collectionId: string, draft: LoadTest) => void;
    onStop: () => void;
    onLoadResult: (collectionId: string, loadTestId: string) => void;
    onOpenDashboard: (url: string) => void;
    onOpenReport: (collectionId: string, loadTestId: string) => void;
    onSaveSummary: (collectionId: string, loadTestId: string, fileName: string) => void;
    onChooseK6: () => void;
    onCheckK6: () => void;
    onOpenK6Guide: () => void;
    exportRequestId?: string;
    onExportRequestHandled?: () => void;
    pendingEdits?: LoadTest | null;
    onEdits?: (collectionId: string, test: LoadTest, dirty: boolean, baseFingerprint?: string) => void;
  } = $props();

  const DATA_MODES: Record<string, string> = {
    'per-vu': 'one row per user',
    'per-iteration': 'next row each iteration',
    random: 'random row',
  };
  const RESULT_LABELS: Record<string, string> = { passed: 'passed', failed: 'failed', stopped: 'stopped', error: 'did not finish' };

  let draft = $state<LoadTest>({ id: '', name: '', scenarios: [], settings: {} });
  let loadedId = $state('');
  let loadedCollectionId = $state('');
  let failedSaveFingerprint = $state('');
  let loadedFingerprint = $state('');
  let externalUpdate = $state(false);
  let savingInFlight = $state(false);
  let problems = $state<string[]>([]);
  let exportOpen = $state(false);
  let runMenuOpen = $state(false);
  let runMenu = $state<HTMLDivElement>();
  let runMenuTrigger = $state<HTMLButtonElement>();
  let autosaveTimer: ReturnType<typeof setTimeout> | null = null;

  const runningHere = $derived(run.running && run.collectionId === collection?.id && run.loadTestId === loadTest?.id);
  const runningElsewhere = $derived(run.running && !runningHere);
  const editingLocked = $derived(workspaceBlocked || runningHere);
  const ready = $derived(Boolean(loadedId) && draft.id === loadedId);
  const draftFingerprint = $derived(ready ? loadTestFingerprint(draft) : '');
  const dirty = $derived(ready && draftFingerprint !== loadedFingerprint);
  const stepCount = $derived(draft.scenarios[0]?.steps.length ?? 0);
  const thresholdCount = $derived(draft.thresholds?.length ?? 0);
  const nameProblems = $derived<string[]>(problems.filter(problem => problem === 'The load test needs a name.'));
  const dataProblems = $derived(problems.filter(problem => /data|timeout/i.test(problem)));
  const profileProblems = $derived(problems.filter(problem => /^(Set |Stage |Threshold |Add at least one stage|Unknown load model|The rate time unit|The virtual user limit)/.test(problem)));
  const flowProblems = $derived(problems.filter(problem => !nameProblems.includes(problem) && !dataProblems.includes(problem) && !profileProblems.includes(problem)));

  const executor = $derived(draft.scenarios[0]?.executor);
  const peak = $derived(executor ? executorPeak(executor) : 0);
  const totalMs = $derived(executor ? executorDurationMs(executor) : 0);
  const loadUnit = $derived(executor && executorModel(executor) === 'rate' ? 'iterations/s' : 'users');
  const ramps = $derived(Boolean(executor?.stages?.length));
  const dataName = $derived(draft.data?.path.trim().split(/[\\/]/).at(-1) ?? '');

  const activeEnvironment = $derived(environments.find(environment => environment.id === activeEnvironmentId));
  const environmentOptions = $derived([
    { value: '', label: activeEnvironment ? `Active · ${activeEnvironment.name}` : 'Active environment', color: environmentColorVar(activeEnvironment) },
    ...environments.map(environment => ({ value: environment.name, label: environment.name, color: environmentColorVar(environment) })),
  ]);

  $effect(() => {
    if (!loadTest) return;
    const incoming = loadTestFingerprint(loadTest);
    if (loadTest.id !== loadedId || collection?.id !== loadedCollectionId) {
      load(loadTest, true);
      return;
    }
    if (savingInFlight || incoming === loadedFingerprint) return;
    if (!dirty) load(loadTest);
    else externalUpdate = true;
  });

  $effect(() => {
    if (isDraft || !autosave || !ready || !collection || editingLocked || externalUpdate || savingInFlight || failedSaveFingerprint === draftFingerprint || !dirty) return;
    if (autosaveTimer) clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => {
      autosaveTimer = null;
      void save();
    }, autosaveDelayMs);
    return () => {
      if (autosaveTimer) {
        clearTimeout(autosaveTimer);
        autosaveTimer = null;
      }
    };
  });

  $effect(() => {
    if (!ready || !collection) return;
    const collectionId = collection.id;
    const snapshot = $state.snapshot(draft) as LoadTest;
    void draftFingerprint;
    let cancelled = false;
    const timer = setTimeout(() => {
      void onValidate(collectionId, snapshot).then(result => { if (!cancelled) problems = result; });
    }, VALIDATE_DEBOUNCE_MS);
    return () => { cancelled = true; clearTimeout(timer); };
  });

  $effect(() => {
    if (collection && loadTest?.id) onLoadResult(collection.id, loadTest.id);
  });

  $effect(() => {
    if (!ready || !collection) return;
    void draftFingerprint;
    onEdits(collection.id, $state.snapshot(draft) as LoadTest, dirty, loadedFingerprint);
  });

  $effect(() => {
    if (!exportRequestId || !ready || exportRequestId !== loadTest?.id) return;
    exportOpen = true;
    onExportRequestHandled();
  });

  function runDraft() {
    if (!collection) return;
    onRun(collection.id, $state.snapshot(draft) as LoadTest);
  }

  function summaryName() {
    return `${(loadTest?.name ?? 'load-test').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'load-test'}-summary.json`;
  }

  function load(next: LoadTest, restore = false) {
    const source = restore && pendingEdits?.id === next.id ? pendingEdits : next;
    draft = normalizeLoadTest(JSON.parse(JSON.stringify(source)));
    loadedId = next.id;
    loadedCollectionId = collection?.id ?? '';
    failedSaveFingerprint = '';
    loadedFingerprint = loadTestFingerprint(next);
    externalUpdate = false;
    problems = [];
  }

  async function save() {
    if (!ready || !collection || editingLocked || savingInFlight) return;
    const snapshot = $state.snapshot(draft) as LoadTest;
    const submitted = loadTestFingerprint(snapshot);
    const owner = collection.id;
    savingInFlight = true;
    try {
      const ok = await onSave(owner, snapshot, loadedFingerprint);
      if (collection?.id !== owner || loadTest?.id !== snapshot.id) return;
      if (!ok) failedSaveFingerprint = submitted;
      if (ok) {
        loadedFingerprint = loadTestFingerprint(loadTest);
        if (loadTestFingerprint(draft) === submitted) draft = normalizeLoadTest(JSON.parse(JSON.stringify(loadTest)));
        failedSaveFingerprint = '';
        externalUpdate = false;
      }
    } finally {
      savingInFlight = false;
    }
  }

  function inputValue(event: Event): string {
    return event.currentTarget instanceof HTMLInputElement ? event.currentTarget.value : '';
  }

  function setEnvironment(value: string) {
    const settings = { ...draft.settings };
    delete settings.environment;
    draft.settings = value ? { ...settings, environment: value } : settings;
  }

  async function toggleRunMenu() {
    runMenuOpen = !runMenuOpen;
    if (!runMenuOpen) return;
    await tick();
    focusFirstMenuItem(runMenu);
  }

  function closeRunMenu() {
    runMenuOpen = false;
    runMenuTrigger?.focus();
  }

  function openExport() {
    runMenuOpen = false;
    exportOpen = true;
  }

  function onWindowPointerDown(event: PointerEvent) {
    if (!runMenuOpen) return;
    if (event.target instanceof Element && event.target.closest('.loadtest-run-split')) return;
    runMenuOpen = false;
  }

  function selectTab(tab: LoadTestTab) {
    loadTestTab = tab;
  }
</script>

<svelte:window onpointerdown={onWindowPointerDown} />

<section class="loadtest-workspace" aria-label="Load test">
  {#if collection && loadTest && ready}
    <header class="loadtest-head">
      <div class="loadtest-head-main">
        <div class="loadtest-title">
          <span class="loadtest-crumb">{collection.name} / Load tests</span>
          <div class="request-meta loadtest-meta">
            <input
              class="request-title-input"
              maxlength={NAME_MAX_LENGTH}
              value={draft.name}
              aria-label="Load test name"
              aria-invalid={nameProblems.length > 0}
              spellcheck="false"
              disabled={editingLocked}
              oninput={(event) => (draft.name = inputValue(event))}
              onkeydown={(event) => {
                if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur(); }
              }}
              autocomplete="off"
              autocorrect="off"
              autocapitalize="none"
            />
            {#if isDraft}
              <span class="loadtest-draft-note">Unsaved draft</span>
              <SaveActions saveDirty={true} canRevert={dirty} disabled={editingLocked || savingInFlight} onSave={save} onRevert={() => load(loadTest)} />
            {:else if !autosave}
              <SaveActions saveDirty={dirty} canRevert={dirty} disabled={editingLocked || savingInFlight} onSave={save} onRevert={() => load(loadTest)} />
            {:else}
              <span class="loadtest-save-status">{saveState === 'saving' ? 'Saving changes…' : dirty ? 'Unsaved changes' : 'Saved'}</span>
            {/if}
          </div>
          <LoadValidationMessages problems={nameProblems} />
        </div>
        <div class="loadtest-actions">
          {#if runningHere}<span class="loadtest-locked">Editing is locked while k6 runs</span>{/if}
          <Select
            className="loadtest-environment"
            ariaLabel="Environment"
            value={draft.settings.environment ?? ''}
            options={environmentOptions}
            searchable={environmentOptions.length > 8}
            searchPlaceholder="Filter environments…"
            disabled={editingLocked}
            onChange={setEnvironment}
          />
          <div class="loadtest-run-split" class:running={runningHere}>
            {#if runningHere}
              <button class="btn btn-secondary btn-danger loadtest-run-action" type="button" disabled={run.stopping} onclick={onStop}>{run.stopping ? 'Stopping…' : 'Stop'}</button>
            {:else}
              <button class="btn btn-primary loadtest-run-action" type="button" disabled={workspaceBlocked || runningElsewhere} onclick={runDraft}>
                <svg width="0.75rem" height="0.75rem" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 5v14l11-7z"/></svg>
                Run with k6
              </button>
            {/if}
            <button class="btn {runningHere ? 'btn-secondary' : 'btn-primary'} loadtest-run-caret" class:open={runMenuOpen} type="button" bind:this={runMenuTrigger} aria-label="More run options" aria-haspopup="menu" aria-expanded={runMenuOpen} onclick={() => void toggleRunMenu()}>
              <svg width="0.75rem" height="0.75rem" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>
            </button>
            {#if runMenuOpen}
              <div class="menu loadtest-run-menu" role="menu" aria-label="Run options" tabindex="-1" bind:this={runMenu} onkeydown={event => handleMenuKeydown(event, closeRunMenu)}>
                <button class="menu-item" type="button" role="menuitem" onclick={openExport}><MenuIcon name="export" />Export k6 script</button>
              </div>
            {/if}
          </div>
        </div>
      </div>
      {#if externalUpdate}
        <div class="loadtest-row">
          <span class="loadtest-hint">Updated elsewhere</span>
          <button class="btn btn-secondary btn-sm" type="button" onclick={() => load(loadTest)} disabled={editingLocked}>Reload</button>
        </div>
      {/if}
    </header>
    <div class="loadtest-tabbar">
      <div class="tab-bar tab-bar-scroll tabs loadtest-tabs" role="tablist" use:tabListKeyboard use:overflowFade>
        <button class="tab" role="tab" aria-selected={loadTestTab === 'flow'} tabindex={loadTestTab === 'flow' ? 0 : -1} type="button" onclick={() => selectTab('flow')}>Flow{#if stepCount}<span class="badge">{stepCount}</span>{/if}{#if flowProblems.some(problem => problem !== 'Add at least one request to the flow.') || nameProblems.length}<span class="loadtest-tab-issue"></span>{/if}</button>
        <button class="tab" role="tab" aria-selected={loadTestTab === 'load'} tabindex={loadTestTab === 'load' ? 0 : -1} type="button" onclick={() => selectTab('load')}>Load &amp; thresholds{#if thresholdCount}<span class="badge">{thresholdCount}</span>{/if}{#if profileProblems.length}<span class="loadtest-tab-issue"></span>{/if}</button>
        <button class="tab" role="tab" aria-selected={loadTestTab === 'data'} tabindex={loadTestTab === 'data' ? 0 : -1} type="button" onclick={() => selectTab('data')}>Data &amp; options{#if dataProblems.length}<span class="loadtest-tab-issue"></span>{/if}</button>
        <button class="tab" role="tab" aria-selected={loadTestTab === 'results'} tabindex={loadTestTab === 'results' ? 0 : -1} type="button" onclick={() => selectTab('results')}>Results{#if runningHere}<span class="badge badge-on">running</span>{:else if result}<span class="loadtest-result-badge {result.status}">{RESULT_LABELS[result.status] ?? result.status}</span>{/if}</button>
      </div>
      <div class="loadtest-plan" role="group" aria-label="Test plan">
        {#if peak}
          <button class="btn btn-ghost btn-xs loadtest-plan-chip" type="button" onclick={() => selectTab('load')}>{ramps ? 'up to ' : ''}<b>{peak}</b> {loadUnit}</button>
        {/if}
        {#if totalMs}
          <button class="btn btn-ghost btn-xs loadtest-plan-chip" type="button" onclick={() => selectTab('load')}><b>{formatDuration(totalMs)}</b> total</button>
        {/if}
        {#if dataName}
          <button class="btn btn-ghost btn-xs loadtest-plan-chip" type="button" onclick={() => selectTab('data')}><code>{dataName}</code> · {DATA_MODES[draft.data?.mode ?? 'per-vu'] ?? 'one row per user'}</button>
        {/if}
      </div>
    </div>
    <div class="loadtest-content" role="tabpanel">
      {#if loadTestTab === 'flow'}
        <LoadFlowEditor bind:draft {requests} problems={flowProblems} disabled={editingLocked} {onOpenRequest} />
      {:else if loadTestTab === 'load'}
        <LoadProfileEditor bind:draft problems={profileProblems} disabled={editingLocked} {requests} />
      {:else if loadTestTab === 'data'}
        <LoadDataTab bind:draft problems={dataProblems} disabled={editingLocked} onChoose={onChooseData} onPreview={onPreviewData} />
      {:else}
        <LoadRunPanel
          loadTest={draft}
          {requests}
          {run}
          logLines={logKey === loadRunKey(collection.id, loadTest.id) ? logLines : []}
          {result}
          otherRunning={runningElsewhere}
          disabled={editingLocked}
          onRun={runDraft}
          {onOpenDashboard}
          onOpenReport={() => onOpenReport(collection.id, loadTest.id)}
          onSaveSummary={() => onSaveSummary(collection.id, loadTest.id, summaryName())}
        />
      {/if}
    </div>
    {#if k6MissingOpen}
      <K6MissingDialog
        info={k6Info}
        onChoose={onChooseK6}
        onCheckAgain={onCheckK6}
        onExportOnly={() => { k6MissingOpen = false; exportOpen = true; }}
        onOpenGuide={onOpenK6Guide}
        {onCopy}
        onClose={() => (k6MissingOpen = false)}
      />
    {/if}
    {#if exportOpen}
      {@const snapshot = $state.snapshot(draft) as LoadTest}
      <K6ExportModal
        loadTest={snapshot}
        onExport={(inlineSecrets, folder) => onExport(collection.id, snapshot, inlineSecrets, folder)}
        onSaveFolder={(inlineSecrets) => onSaveFolder(collection.id, snapshot, inlineSecrets)}
        runDisabled={workspaceBlocked || run.running}
        onRun={() => { exportOpen = false; runDraft(); }}
        onSave={onSaveScript}
        {onCopy}
        onClose={() => (exportOpen = false)}
      />
    {/if}
  {:else}
    <div class="empty-state">
      <p class="empty-state-title">This load test is gone</p>
      <p class="empty-state-text">It was deleted or its collection was removed. Pick another load test in the sidebar.</p>
    </div>
  {/if}
</section>
