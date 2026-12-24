<script lang="ts">
  import BirdLoader from './BirdLoader.svelte';
  import ErrorState from './ErrorState.svelte';
  import Notice from './Notice.svelte';
  import { vm } from '../stores/app.svelte';
  import type { ApiSpecView } from '../stores/features/apiSpecs';
  import { readOpenApiBaseSpec, type ApiSpecVersion } from '../backend';
  import { buildApiReference, filterReferenceOperations, operationDetail, operationTitle, referenceCoverage, schemaDetail, schemaUsage, type ApiReferenceModel, type RefOperation } from '../apiReference';
  import { untrack } from 'svelte';
  import { apiReferenceViews } from '../workspaceViewState';
  import { apiSpecFollow, apiSpecIsCallable, apiSpecSourceLabel, apiSpecVersionText } from '../apiSpecs';
  import { methodColor, requestKindFor } from '../utils';
  import { floatingMenu } from '../floatingMenu';
  import ApiSchemaTable from './ApiSchemaTable.svelte';
  import BirdSpinner from './BirdSpinner.svelte';
  import EmptyState from './EmptyState.svelte';
  import Markdown from './Markdown.svelte';
  import MenuIcon from './MenuIcon.svelte';
  import Chevron from './Chevron.svelte';
  import VirtualList from './VirtualList.svelte';
  import PaneResizer from './PaneResizer.svelte';
  import RequestTypeIcon from './RequestTypeIcon.svelte';

  let { view }: { view: Extract<ApiSpecView, { kind: 'reference' }> } = $props();

  const spec = $derived(view.specId ? vm.apiSpecById(view.specId) : undefined);
  const source = $derived(spec ? vm.apiSpecSourceById(spec.source) : undefined);
  const collection = $derived(view.collectionId ? vm.collections.find(item => item.id === view.collectionId) : undefined);
  const linkedCollections = $derived(spec ? vm.collectionsForApiSpec(spec.id) : []);
  const status = $derived(spec ? vm.apiSpecStatusOf(spec.id) : null);
  const follow = $derived(apiSpecFollow(source));

  let model = $state.raw<ApiReferenceModel | null>(null);
  let rawSpec = $state.raw<unknown>(null);
  let loadError = $state('');
  let loading = $state(false);
  let readVersion = $state('');
  let readCommit = $state('');
  let warnings = $state<string[]>([]);
  let filter = $state('');
  let schemaFilter = $state('');
  let pickerOpen = $state(false);
  let pickerWrap = $state<HTMLDivElement | null>(null);
  let pickerTab = $state<'versions' | 'branches'>('versions');
  let versions = $state.raw<ApiSpecVersion[]>([]);
  let versionsError = $state('');
  let versionsLoading = $state(false);
  let versionFilter = $state('');
  let loadSeq = 0;
  let versionsSeq = 0;
  let loadedSpecKey = '';
  let contentEl = $state<HTMLDivElement | null>(null);

  const specViewKey = $derived(view.specId || view.collectionId || '');

  $effect.pre(() => {
    const key = specViewKey;
    if (key === loadedSpecKey) return;
    untrack(() => {
      loadedSpecKey = key;
      const saved = key ? apiReferenceViews.get(key) : undefined;
      filter = saved?.filter ?? '';
      schemaFilter = saved?.schemaFilter ?? '';
      pickerOpen = false;
      versions = [];
      versionsError = '';
      versionFilter = '';
      model = null;
      rawSpec = null;
      loadError = '';
    });
  });

  $effect(() => {
    const key = specViewKey;
    const f = filter;
    const sf = schemaFilter;
    untrack(() => {
      if (!key || key !== loadedSpecKey) return;
      const prev = apiReferenceViews.get(key);
      apiReferenceViews.set(key, {
        filter: f,
        schemaFilter: sf,
        navScrollTop: prev?.navScrollTop ?? 0,
        contentScrollTop: prev?.contentScrollTop ?? 0,
      });
    });
  });

  $effect(() => {
    void view.operation;
    void view.schema;
    void view.tab;
    if (contentEl) contentEl.scrollTop = 0;
  });

  const navWidthKey = 'kurlo.apiReference.navWidth.v1';
  const asideWidthKey = 'kurlo.apiReference.asideWidth.v1';
  let navWidth = $state(readWidth(navWidthKey, 13, 36, 18));
  let asideWidth = $state(readWidth(asideWidthKey, 14, 40, 19));
  let navResizing = $state(false);
  let asideResizing = $state(false);

  function readWidth(key: string, min: number, max: number, fallback: number) {
    try {
      const stored = Number(localStorage.getItem(key));
      if (Number.isFinite(stored) && stored > 0) return Math.max(min, Math.min(max, stored));
    } catch {}
    return fallback;
  }

  const pinned = $derived(spec?.version ?? '');
  const viewingOther = $derived(Boolean(view.version) && view.version !== pinned);

  $effect(() => {
    const key = [view.specId, view.collectionId, view.version, spec?.version, source?.git, source?.branch, source?.follow, source?.url, source?.file];
    void key;
    void load();
  });

  async function load() {
    const seq = ++loadSeq;
    loading = true;
    try {
      let parsed: unknown;
      if (view.specId) {
        const loaded = await vm.loadApiSpec(view.specId, view.version || undefined);
        if (seq !== loadSeq) return;
        parsed = loaded.spec;
        readVersion = loaded.result.version;
        readCommit = loaded.result.commit;
        warnings = loaded.result.warnings ?? [];
      } else if (view.collectionId) {
        const base = await readOpenApiBaseSpec(view.collectionId);
        if (seq !== loadSeq) return;
        if (base.error) throw new Error(base.error);
        if (!base.exists) throw new Error('This collection has not been synced with its spec yet. Check the spec on the collection\'s OpenAPI tab first.');
        parsed = JSON.parse(base.content);
        readVersion = '';
        readCommit = '';
        warnings = [];
      } else {
        throw new Error('Pick a spec in the sidebar.');
      }
      loadError = '';
      if (!model || parsed !== rawSpec) model = buildApiReference(parsed);
      rawSpec = parsed;
      if (!view.operation && view.tab === 'operations') {
        const first = model.operations[0] ?? model.webhooks[0];
        if (first) vm.setApiReferenceView({ operation: first.key });
        else if (model.schemaNames.length) vm.setApiReferenceView({ tab: 'schemas' });
      }
    } catch (err) {
      if (seq !== loadSeq) return;
      model = null;
      loadError = err instanceof Error ? err.message : String(err);
    } finally {
      if (seq === loadSeq) loading = false;
    }
  }

  const coverageCollection = $derived(collection ?? linkedCollections[0]);
  const coverage = $derived(model && coverageCollection ? referenceCoverage(model, vm.requests, coverageCollection.id) : new Map());
  const covered = $derived(model ? model.operations.filter(operation => coverage.has(operation.key)).length : 0);
  const allOperations = $derived(model ? [...model.operations, ...model.webhooks] : []);
  const current = $derived(model && view.operation ? operationDetail(model, view.operation) : null);
  const currentSchemaName = $derived(model ? (model.schemaNames.includes(view.schema) ? view.schema : model.schemaNames[0] ?? '') : '');
  const currentSchema = $derived(model && currentSchemaName ? schemaDetail(model, currentSchemaName) : null);
  const currentUsage = $derived(model && currentSchemaName && view.tab === 'schemas' ? schemaUsage(model, currentSchemaName) : []);
  const filteredTags = $derived(model ? model.tags.map(tag => ({ ...tag, operations: filterReferenceOperations(tag.operations, filter) })).filter(tag => tag.operations.length) : []);
  const filteredWebhooks = $derived(model ? filterReferenceOperations(model.webhooks, filter) : []);
  const filteredSchemas = $derived(model ? model.schemaNames.filter(name => name.toLowerCase().includes(schemaFilter.trim().toLowerCase())) : []);
  type NavRow = { key: string; height: number; group?: string; operation?: RefOperation };
  const navRows = $derived.by(() => {
    const rows: NavRow[] = [];
    for (const tag of filteredTags) {
      rows.push({ key: `g:${tag.name}`, height: 32, group: tag.name });
      for (const operation of tag.operations) rows.push({ key: operation.key, height: 28, operation });
    }
    if (filteredWebhooks.length) {
      rows.push({ key: 'g:webhooks', height: 32, group: 'Webhooks' });
      for (const operation of filteredWebhooks) rows.push({ key: operation.key, height: 28, operation });
    }
    return rows;
  });
  const schemaRows = $derived(filteredSchemas.map(name => ({ key: name, height: 28 })));
  const shownVersions = $derived(versionFilter.trim() ? versions.filter(version => `${version.version} ${version.note ?? ''}`.toLowerCase().includes(versionFilter.trim().toLowerCase())) : versions);
  const requestsForCurrent = $derived(current ? coverage.get(current.key) ?? [] : []);
  const title = $derived(model?.title || spec?.name || collection?.name || 'API reference');

  const callable = $derived(apiSpecIsCallable(rawSpec));

  function shown(version: string) {
    return apiSpecVersionText(spec, version);
  }

  function operationColor(operation: RefOperation) {
    if (operation.webhook) return 'method-sse';
    if (model?.kind === 'proto') return 'method-grpc';
    if (model?.kind === 'asyncapi') return operation.method === 'SEND' ? 'method-sse' : 'method-kafka';
    return methodColor(operation.method);
  }

  function selectOperation(operation: RefOperation) {
    vm.setApiReferenceView({ operation: operation.key, tab: 'operations' });
  }

  function openSchema(name: string) {
    vm.setApiReferenceView({ tab: 'schemas', schema: name });
  }

  async function openPicker() {
    pickerOpen = !pickerOpen;
    if (!pickerOpen || !spec) return;
    pickerTab = follow === 'branch' ? 'branches' : 'versions';
    await loadVersions();
  }

  $effect(() => {
    if (!pickerOpen) return;
    const onPointerDown = (event: PointerEvent) => {
      if (event.target instanceof Node && !pickerWrap?.contains(event.target)) pickerOpen = false;
    };
    const onKeydown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      pickerOpen = false;
      pickerWrap?.querySelector('button')?.focus({ preventScroll: true });
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('keydown', onKeydown, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('keydown', onKeydown, true);
    };
  });

  async function loadVersions() {
    if (!spec) return;
    const seq = ++versionsSeq;
    versionFilter = '';
    versionsLoading = true;
    versionsError = '';
    const result = await vm.listApiSpecVersionsFor(spec.id, pickerTab === 'branches' ? 'branch' : follow === 'branch' ? 'version' : follow);
    if (seq !== versionsSeq) return;
    versionsLoading = false;
    versions = result.versions;
    versionsError = result.error ?? '';
  }

  function pickVersion(version: ApiSpecVersion) {
    pickerOpen = false;
    if (pickerTab === 'branches') {
      if (!source) return;
      void vm.setApiSpecFollow(source.id, follow === 'branch' ? 'branch' : follow, version.version);
      return;
    }
    vm.setApiReferenceView({ version: version.version === pinned ? '' : version.version });
  }

  function versionNote(version: ApiSpecVersion) {
    const parts = [];
    if (version.version === pinned) parts.push('pinned');
    if (version.latest) parts.push(pickerTab === 'branches' ? 'current' : 'newest');
    if (version.note) parts.push(version.note);
    if (version.date) parts.push(new Date(version.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }));
    return parts.join(' · ');
  }

  async function tryIt(operation: RefOperation) {
    if (!rawSpec) return;
    await vm.tryApiOperation({ specId: view.specId, collectionId: coverageCollection?.id, spec: rawSpec }, operation.key);
  }

  function chipLabel() {
    if (!source?.git) return readVersion ? readVersion : '';
    if (follow === 'branch') return source.branch || 'default branch';
    return view.version || pinned || readVersion;
  }
</script>

{#snippet navResizer(label: string)}
  <PaneResizer bind:value={navWidth} bind:resizing={navResizing} min={13} max={36} label={label} storageKey={navWidthKey} />
{/snippet}

{#snippet asideResizer(label: string)}
  <PaneResizer bind:value={asideWidth} bind:resizing={asideResizing} min={14} max={40} side="end" label={label} storageKey={asideWidthKey} />
{/snippet}

<div class="apiref" class:apiref-wide-methods={model !== null && model.kind !== 'openapi'} aria-label="API reference">
  <header class="apiref-head">
    <h1 class="apiref-title">{title}</h1>
    {#if model?.formatVersion}<span class="apiref-chip">{model.kind === 'proto' ? 'gRPC' : model.kind === 'asyncapi' ? 'AsyncAPI' : model.formatVersion.startsWith('2') ? 'Swagger' : 'OpenAPI'} {model.formatVersion}</span>{/if}
    {#if spec && source?.git}
      <div class="apiref-version-wrap" bind:this={pickerWrap}>
        <button class="btn btn-secondary btn-sm apiref-version" type="button" aria-haspopup="listbox" aria-expanded={pickerOpen} aria-label="Version" onclick={openPicker}>
          <span class="apiref-mono">{shown(chipLabel())}</span><Chevron />
        </button>
        {#if pickerOpen}
          <div class="menu apiref-picker" role="dialog" aria-label="Choose a version" use:floatingMenu>
            <div class="segmented" role="radiogroup" aria-label="Version kind">
              <button class="segmented-item" type="button" role="radio" aria-checked={pickerTab === 'versions'} disabled={follow === 'branch'} onclick={() => { pickerTab = 'versions'; void loadVersions(); }}>{follow === 'tag' ? 'Tags' : 'Versions'}</button>
              <button class="segmented-item" type="button" role="radio" aria-checked={pickerTab === 'branches'} onclick={() => { pickerTab = 'branches'; void loadVersions(); }}>Branches</button>
            </div>
            {#if versionsLoading}
              <div class="apiref-picker-note"><BirdSpinner /></div>
            {:else if versionsError}
              <div class="apiref-picker-note apiref-error-text">{versionsError}</div>
            {:else}
              {#if versions.length > 8}
                <input class="field field-sm" placeholder={pickerTab === 'branches' ? 'Filter branches' : 'Filter versions'} aria-label={pickerTab === 'branches' ? 'Filter branches' : 'Filter versions'} bind:value={versionFilter} autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" />
              {/if}
              <div class="apiref-picker-list" role="listbox" aria-label={pickerTab === 'branches' ? 'Branches' : 'Versions'}>
                {#each shownVersions as version (version.version + version.commit)}
                  <button class="menu-item apiref-picker-item" role="option" aria-selected={pickerTab === 'branches' ? version.latest === true : (view.version || pinned) === version.version} type="button" onclick={() => pickVersion(version)}>
                    <span class="apiref-mono">{shown(version.version)}</span>
                    <span class="apiref-picker-meta">{versionNote(version)}</span>
                  </button>
                {:else}
                  <div class="apiref-picker-note">{versions.length ? 'No matches' : pickerTab === 'branches' ? 'No branches' : follow === 'tag' ? 'No tags yet' : 'No versions yet'}</div>
                {/each}
              </div>
            {/if}
            <div class="apiref-picker-note">
              {#if pickerTab === 'branches'}Switching the branch changes it for every spec of {source.name}.
              {:else if follow === 'version' && spec.kind === 'proto'}Commits that changed {spec.path} or its imports on {source.branch || 'the default branch'}.
              {:else if follow === 'version'}From <code>info.version</code> in the history of {spec.path} on {source.branch || 'the default branch'}.
              {:else}Git tags of {source.name}.{/if}
            </div>
          </div>
        {/if}
      </div>
    {/if}
    {#if source}
      <button class="btn-link apiref-source" type="button" onclick={() => vm.openApiSpecSource(source.id)}>{apiSpecSourceLabel(source)}{spec?.path ? ` · ${spec.path}` : ''}</button>
    {:else if collection}
      <span class="apiref-source">{collection.name} · last synced spec</span>
    {/if}
    <div class="apiref-head-actions">
      {#if !loadError}<div class="segmented" role="tablist" aria-label="Reference view">
        <button class="segmented-item" type="button" role="tab" aria-selected={view.tab === 'operations'} onclick={() => vm.setApiReferenceView({ tab: 'operations' })}>Operations</button>
        <button class="segmented-item" type="button" role="tab" aria-selected={view.tab === 'schemas'} onclick={() => vm.setApiReferenceView({ tab: 'schemas' })}>Schemas</button>
      </div>{/if}
    </div>
  </header>

  {#if spec && viewingOther}
    <Notice kind="info">
      You are reading {shown(view.version)}. The workspace is pinned to {shown(pinned) || 'the newest version'}.
      {#snippet actions()}
      <button class="btn btn-secondary btn-sm" type="button" onclick={() => vm.setApiReferenceView({ version: '' })}>Back to {shown(pinned) || 'pinned'}</button>
      <button class="btn btn-primary btn-sm" type="button" onclick={() => spec && vm.pinApiSpecVersion(spec.id, view.version)} disabled={vm.workspaceBlocked}>Pin {shown(view.version)}</button>
      {/snippet}
    </Notice>
  {/if}
  {#if spec && !viewingOther && status?.newer}
    <Notice kind="warning">
      {shown(status.newer)} is available on {source?.branch || 'the default branch'}. {linkedCollections.length ? 'The collection stays on ' + shown(pinned || readVersion) + ' until you review.' : ''}
      {#snippet actions()}
      <button class="btn btn-secondary btn-sm" type="button" onclick={() => status && vm.setApiReferenceView({ version: status.newer })}>Read {shown(status.newer)}</button>
      <button class="btn btn-primary btn-sm" type="button" onclick={() => spec && status && vm.reviewApiSpecVersion(spec.id, status.newer)} disabled={vm.workspaceBlocked}>Review {shown(status.newer)}</button>
      {/snippet}
    </Notice>
  {/if}
  {#if spec && status?.silent}
    <Notice kind="warning">
      The contract of {status.silent} changed, but <code>info.version</code> was not raised.
      {#snippet actions()}
      <button class="btn btn-primary btn-sm" type="button" onclick={() => spec && vm.acknowledgeApiSpecChange(spec.id)} disabled={vm.workspaceBlocked}>{linkedCollections.length ? 'Review changes' : 'Mark as seen'}</button>
      {/snippet}
    </Notice>
  {/if}
  {#if warnings.length}
    <Notice kind="info">
      {warnings.join(' ')}
    </Notice>
  {/if}

  {#if loading && !model && !loadError}
    <BirdLoader label="Reading the spec" />
  {:else if loadError}
    <ErrorState title="Could not read the spec" message={loadError} onRetry={load} retrying={loading} />
  {:else if model}
    <div class="apiref-body" class:apiref-resizing={navResizing || asideResizing} style:--apiref-nav-width={`${navWidth}rem`} style:--apiref-aside-width={`${asideWidth}rem`}>
      {#if view.tab === 'operations'}
        <nav class="apiref-nav" aria-label="Operations">
          <input class="field field-sm apiref-filter" placeholder="Filter operations" aria-label="Filter operations" bind:value={filter} autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" />
          {#if coverageCollection}
            <div class="apiref-coverage" role="status">{covered} of {model.operations.length} operations have a request</div>
          {/if}
          {#if navRows.length}
            <VirtualList rows={navRows} rowHeight={28} className="apiref-nav-list" role="list" ariaLabel="Operations list">
              {#snippet row(item)}
                {#if item.group}
                  <div class="apiref-nav-group" class:first={item.key === navRows[0]?.key} role="presentation">{item.group}</div>
                {:else if item.operation}
                  {@const operation = item.operation}
                  <button class="apiref-op" class:active={view.operation === operation.key} class:deprecated={operation.deprecated} type="button" onclick={() => selectOperation(operation)} aria-current={view.operation === operation.key ? 'true' : undefined}>
                    <span class="collection-method {operationColor(operation)}">{operation.webhook ? 'EVENT' : operation.method}</span>
                    <span class="apiref-op-name">{operation.webhook ? operation.path : operationTitle(operation)}</span>
                    {#if coverageCollection && !operation.webhook}
                      <span class="apiref-cover" class:covered={coverage.has(operation.key)} role="img" aria-label={coverage.has(operation.key) ? 'Has a request' : 'No request yet'}></span>
                    {/if}
                  </button>
                {/if}
              {/snippet}
            </VirtualList>
          {:else}
            <p class="apiref-muted">No operations match.</p>
          {/if}
        </nav>
        {@render navResizer('Resize operations list')}
        <div class="apiref-content" bind:this={contentEl}><div class="apiref-content-inner">
        <article class="apiref-main">
          {#if current}
            <div class="apiref-op-head">
              {#if current.tags[0]}<div class="apiref-muted">{current.tags[0]}</div>{/if}
              <h2 class="apiref-op-title">{operationTitle(current)}{#if current.deprecated}<span class="apiref-flag">deprecated</span>{/if}</h2>
              <div class="apiref-endpoint-row">
                <div class="apiref-endpoint">
                  <span class="collection-method {operationColor(current)}">{current.webhook ? 'EVENT' : current.method}</span>
                  {#if !current.webhook && model.servers[0]}<span class="apiref-muted apiref-mono apiref-server">{model.servers[0]}</span>{/if}
                  <span class="apiref-mono apiref-path">{current.path}</span>
                </div>
                {#if !current.webhook && callable}
                  <button class="btn btn-primary apiref-try" type="button" onclick={() => current && tryIt(current)} disabled={vm.workspaceBlocked}>Try it</button>
                {/if}
              </div>
              {#if current.note}<p class="apiref-muted apiref-note">{current.note}</p>{/if}
              {#if current.operationId}<div class="apiref-muted apiref-mono">operationId: {current.operationId}</div>{/if}
              {#if current.description}<div class="apiref-description"><Markdown source={current.description} /></div>{/if}
              {#if current.security.length}<div class="apiref-muted">Auth: {current.security.join(', ')}</div>{/if}
            </div>
            {#each ['path', 'query', 'header', 'cookie'] as location (location)}
              {#if current.parameters.some(parameter => parameter.location === location)}
                <section class="apiref-section" aria-label={`${location} parameters`}>
                  <h3 class="apiref-section-title">{location} parameters</h3>
                  {#each current.parameters.filter(parameter => parameter.location === location) as parameter (parameter.name)}
                    <div class="apiref-param">
                      <div class="apiref-schema-name">
                        <span class="apiref-mono" class:deprecated={parameter.deprecated}>{parameter.name}</span>
                        {#if parameter.required}<span class="apiref-flag apiref-required">required</span>{/if}
                      </div>
                      <div class="apiref-schema-detail">
                        <span class="apiref-type apiref-mono">{parameter.type}</span>
                        {#if parameter.description}<span class="apiref-schema-description">{parameter.description}</span>{/if}
                        {#if parameter.example}<span class="apiref-schema-constraints">example {parameter.example}</span>{/if}
                      </div>
                    </div>
                    <ApiSchemaTable rows={parameter.rows} onSchema={openSchema} />
                  {/each}
                </section>
              {/if}
            {/each}
            {#each current.sections as section, index (index)}
              <section class="apiref-section" aria-label={section.title}>
                <h3 class="apiref-section-title apiref-section-named">{section.title}</h3>
                {#if section.description}<p class="apiref-muted">{section.description}</p>{/if}
                {#each section.contents as content (content.mediaType)}
                  <div class="apiref-media">{#if model.kind !== 'proto'}<span class="apiref-mono">{content.mediaType}</span>{/if}{#if content.schemaName && content.schemaName !== 'any'}<span class="apiref-muted apiref-mono">{content.schemaName}</span>{/if}</div>
                  <ApiSchemaTable rows={content.rows} onSchema={openSchema} label={`${section.title} fields`} />
                  {#if !content.rows.length && !content.example}<p class="apiref-muted">No fields.</p>{/if}
                  {#if content.example && (model.kind !== 'proto' || content.rows.length)}<pre class="apiref-example">{content.example}</pre>{/if}
                {/each}
                {#if section.headers.length}
                  <div class="apiref-media"><span class="apiref-muted">Headers</span></div>
                  {#each section.headers as header (header.name)}
                    <div class="apiref-param"><div class="apiref-schema-name"><span class="apiref-mono">{header.name}</span></div><div class="apiref-schema-detail"><span class="apiref-type apiref-mono">{header.type}</span>{#if header.description}<span class="apiref-schema-description">{header.description}</span>{/if}</div></div>
                  {/each}
                {/if}
              </section>
            {/each}
            {#if current.requestBody}
              <section class="apiref-section" aria-label="Request body">
                <h3 class="apiref-section-title">{current.requestBody.required ? 'Body · required' : 'Body'}</h3>
                {#if current.requestBody.description}<p class="apiref-muted">{current.requestBody.description}</p>{/if}
                {#each current.requestBody.contents as content (content.mediaType)}
                  <div class="apiref-media"><span class="apiref-mono">{content.mediaType}</span>{#if content.schemaName}<span class="apiref-muted apiref-mono">{content.schemaName}</span>{/if}</div>
                  <ApiSchemaTable rows={content.rows} onSchema={openSchema} label="Body fields" />
                {/each}
              </section>
            {/if}
            {#if current.responses.length}
              <section class="apiref-section" aria-label="Responses">
                <h3 class="apiref-section-title">Responses</h3>
                {#each current.responses as response (response.status)}
                  <details class="apiref-response" data-status={response.status.charAt(0)}>
                    <summary>
                      <span class="apiref-mono apiref-status">{response.status}</span>
                      <span>{response.description}</span>
                      {#if response.contents[0]?.schemaName}<span class="apiref-muted apiref-mono apiref-response-schema">{response.contents[0].schemaName}</span>{/if}
                    </summary>
                    {#each response.contents as content (content.mediaType)}
                      <div class="apiref-media"><span class="apiref-mono">{content.mediaType}</span></div>
                      <ApiSchemaTable rows={content.rows} onSchema={openSchema} label={`Response ${response.status} fields`} />
                      {#if content.example}<pre class="apiref-example">{content.example}</pre>{/if}
                    {/each}
                    {#if response.headers.length}
                      <div class="apiref-media"><span class="apiref-muted">Headers</span></div>
                      {#each response.headers as header (header.name)}
                        <div class="apiref-param"><div class="apiref-schema-name"><span class="apiref-mono">{header.name}</span></div><div class="apiref-schema-detail"><span class="apiref-type apiref-mono">{header.type}</span>{#if header.description}<span class="apiref-schema-description">{header.description}</span>{/if}</div></div>
                      {/each}
                    {/if}
                  </details>
                {/each}
              </section>
            {/if}
          {:else}
            <EmptyState icon="docs" title="Pick an operation" text="Operations are listed on the left by tag." />
          {/if}
        </article>
        {@render asideResizer('Resize operation details')}
        <aside class="apiref-aside" aria-label="Use this operation">
          {#if current && !current.webhook}
            {#if coverageCollection}
              <div class="apiref-card">
                <div class="apiref-card-title">Requests in {coverageCollection.name}</div>
                {#if requestsForCurrent.length}
                  {#each requestsForCurrent as request (request.id)}
                    <button class="btn btn-ghost apiref-request" type="button" onclick={() => vm.switchRequest(request.id)}>
                      {#if model.kind === 'openapi'}<span class="collection-method {methodColor(request.method)}">{request.method}</span>{:else}<RequestTypeIcon kind={requestKindFor(request)} />{/if}{request.name}
                    </button>
                  {/each}
                {:else}
                  <p class="apiref-muted">No request calls this operation yet. Try it, then save the draft to the collection.</p>
                {/if}
              </div>
            {/if}
          {/if}
          {#if spec}
            <div class="apiref-card">
              <div class="apiref-card-title">Collection</div>
              {#if linkedCollections.length}
                {#each linkedCollections as linked (linked.id)}
                  <button class="btn btn-ghost apiref-request" type="button" onclick={() => linked.openapi?.spec === spec?.id ? vm.openOpenApiSettings(linked.id) : vm.openCollectionSettings(linked.id)}><MenuIcon name="collection" />{linked.name}</button>
                {/each}
              {:else if model.operations.length && !callable}
                <p class="apiref-muted">Kurlo has no requests for this protocol, so the spec is here to read.</p>
              {:else if model.operations.length}
                <p class="apiref-muted">No collection uses this spec yet.</p>
                <button class="btn btn-secondary" type="button" onclick={() => spec && vm.createCollectionFromApiSpec(spec.id)} disabled={vm.workspaceBlocked}>Create collection from spec</button>
              {:else}
                <p class="apiref-muted">This spec has no operations, so it gets no collection.</p>
              {/if}
              {#if readCommit}<p class="apiref-muted apiref-mono">{readVersion && !readCommit.startsWith(readVersion) ? `${readVersion} · ` : ''}{readCommit.slice(0, 8)}</p>{/if}
            </div>
          {/if}
        </aside>
        </div></div>
      {:else}
        <nav class="apiref-nav" aria-label="Schemas">
          <input class="field field-sm apiref-filter" placeholder="Filter schemas" aria-label="Filter schemas" bind:value={schemaFilter} autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" />
          {#if schemaRows.length}
            <VirtualList rows={schemaRows} rowHeight={28} className="apiref-nav-list" role="list" ariaLabel="Schemas list">
              {#snippet row(item)}
                <button class="apiref-op apiref-op-schema" class:active={currentSchemaName === item.key} type="button" onclick={() => openSchema(item.key)}>
                  <span class="apiref-op-name apiref-mono">{item.key}</span>
                </button>
              {/snippet}
            </VirtualList>
          {:else}
            <p class="apiref-muted">No schemas.</p>
          {/if}
        </nav>
        {@render navResizer('Resize schemas list')}
        <div class="apiref-content" bind:this={contentEl}><div class="apiref-content-inner">
        <article class="apiref-main">
          {#if currentSchema}
            <div class="apiref-op-head">
              <h2 class="apiref-op-title apiref-mono">{currentSchema.name}</h2>
              {#if currentSchema.description}<div class="apiref-description"><Markdown source={currentSchema.description} /></div>{/if}
            </div>
            <section class="apiref-section" aria-label="Schema fields">
              <h3 class="apiref-section-title">Fields</h3>
              {#if currentSchema.rows.length}
                <ApiSchemaTable rows={currentSchema.rows} onSchema={openSchema} />
              {:else}
                <p class="apiref-muted">This schema has no fields.</p>
              {/if}
            </section>
            {#if currentSchema.example}
              <section class="apiref-section" aria-label="Example">
                <h3 class="apiref-section-title">Example</h3>
                <pre class="apiref-example">{currentSchema.example}</pre>
              </section>
            {/if}
          {:else}
            <EmptyState icon="docs" title="No schemas" text="This spec declares no reusable schemas." />
          {/if}
        </article>
        {@render asideResizer('Resize schema usage')}
        <aside class="apiref-aside" aria-label="Where it is used">
          {#if currentSchema}
            <div class="apiref-card">
              <div class="apiref-card-title">Used in</div>
              {#if currentUsage.length}
                {#each currentUsage as key (key)}
                  {@const operation = allOperations.find(item => item.key === key)}
                  {#if operation}
                    <button class="btn btn-ghost apiref-request" type="button" onclick={() => selectOperation(operation)}>
                      <span class="collection-method {operationColor(operation)}">{operation.webhook ? 'EVENT' : operation.method}</span>{model?.kind === 'openapi' ? operation.path : operationTitle(operation)}
                    </button>
                  {/if}
                {/each}
              {:else}
                <p class="apiref-muted">No operation uses it directly.</p>
              {/if}
            </div>
          {/if}
        </aside>
        </div></div>
      {/if}
    </div>
  {/if}
</div>
