<script lang="ts">
  import { vm } from '../stores/app.svelte';
  import AddCloseIcon from './AddCloseIcon.svelte';
  import BirdSpinner from './BirdSpinner.svelte';
  import Select from './Select.svelte';
  import { trapFocus } from '../a11y';
  import { inspectApiSpecFolder, inspectApiSpecRepo, openDirectoryDialog, openFileDialog, readApiSpecFile, resolveApiSpecFilePath, sendHttpRequest, type ApiSpecCandidate, type ApiSpecFilePath, type ApiSpecFolderInfo, type ApiSpecRepoInfo } from '../backend';
  import { addFileDropZone } from '../fileDrop';
  import { detectImportSource } from '../importSource';
  import { emptyAuthConfig, emptyHttpRequest } from '../wire';
  import { untrack } from 'svelte';
  import { API_SPEC_FOLLOW_LABELS, API_SPEC_FOLLOWS, API_SPEC_KIND_LABELS, apiSpecCandidateGroup, apiSpecId, apiSpecIgnoreList, apiSpecKindField, apiSpecKindOf, apiSpecProtocolLabels, apiSpecProtocolsCallable, apiSpecProtoPaths, apiSpecNameFromPath, apiSpecSourceLabel, withApiSpecIgnore, withApiSpecSource } from '../apiSpecs';
  import type { ApiSpec, ApiSpecFollow, ApiSpecKind, ApiSpecSource } from '../types/models';

  type Mode = 'git' | 'url' | 'file';

  const existingSource = $derived(vm.apiSpecDialog.sourceId ? vm.apiSpecSourceById(vm.apiSpecDialog.sourceId) : undefined);
  const apiSpecs = $derived(vm.workspaceApiSpecs());

  const initialFile = untrack(() => vm.apiSpecDialog.file ?? '');
  let mode = $state<Mode>(initialFile ? 'file' : 'git');
  let repo = $state('');
  let address = $state(initialFile);
  const addresses = { url: '', file: '' };
  let dialogEl = $state<HTMLElement>();
  let name = $state('');
  let follow = $state<ApiSpecFollow>('version');
  let branch = $state('');
  let tag = $state('');
  let info = $state.raw<ApiSpecRepoInfo | null>(null);
  let inspected = $state('');
  let filter = $state('');
  let loading = $state(false);
  let refreshing = $state(false);
  let selected = $state.raw<string[]>([]);
  let ignored = $state.raw<string[]>([]);
  let createCollections = $state(true);
  let kindFilter = $state<'all' | ApiSpecKind>('all');
  let protoPaths = $state('');
  let followTouched = false;
  let saving = $state(false);
  let requestSeq = 0;
  let filePath = $state.raw<(ApiSpecFilePath & { unresolved?: boolean; title?: string }) | null>(null);
  let fileSeq = 0;
  let folder = $state.raw<ApiSpecFolderInfo | null>(null);
  let folderLoading = $state(false);

  function setMode(next: Mode) {
    if (next === mode) return;
    if (mode !== 'git') addresses[mode] = address;
    if (next !== 'git') address = addresses[next];
    filter = '';
    mode = next;
  }

  function submitOnEnter(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.isComposing) return;
    event.preventDefault();
    void add();
  }

  function resolvedFileAddress(value: string) {
    return vm.resolveTemplate(value, vm.activeEnvironmentValues()).trim();
  }

  $effect(() => {
    const value = address.trim();
    const seq = ++fileSeq;
    if (mode !== 'file' || !value) {
      filePath = null;
      folder = null;
      folderLoading = false;
      return;
    }
    const resolved = resolvedFileAddress(value);
    if (resolved.includes('{{')) {
      filePath = { path: '', relative: '', exists: false, unresolved: true };
      folder = null;
      return;
    }
    const timer = setTimeout(async () => {
      const result = await resolveApiSpecFilePath(resolved);
      if (seq !== fileSeq) return;
      if (result?.isDir) {
        filePath = result;
        if (folder?.path === result.path) return;
        folderLoading = true;
        const found = await inspectApiSpecFolder(result.path);
        if (seq !== fileSeq) return;
        folderLoading = false;
        folder = found;
        selected = found.candidates.filter(candidate => isSelectable(candidate) && apiSpecCandidateGroup(candidate) === 'spec').map(candidate => candidate.path);
        return;
      }
      folder = null;
      folderLoading = false;
      const title = result?.exists ? (await readApiSpecFile(result.path)).title?.trim() : '';
      if (seq === fileSeq) filePath = result && !result.error ? { ...result, title } : null;
    }, 150);
    return () => clearTimeout(timer);
  });

  $effect(() => {
    const element = dialogEl;
    if (!element || existingSource) return;
    return addFileDropZone(element, paths => {
      mode = 'file';
      address = paths[0];
    });
  });

  async function chooseFile() {
    const path = await openFileDialog('Choose a spec file');
    if (path) address = path;
  }

  async function chooseFolder() {
    const path = await openDirectoryDialog('Choose a folder with specs');
    if (path) address = path;
  }

  $effect.pre(() => {
    const source = existingSource;
    if (!source?.git) return;
    mode = 'git';
    repo = source.git;
    follow = source.follow ?? 'version';
    branch = source.branch ?? '';
    ignored = apiSpecIgnoreList(source.ignore);
    protoPaths = (source.protoPaths ?? []).join(', ');
  });

  const FILTER_FROM = 6;
  const MAX_ROWS = 300;
  const takenPaths = $derived(new Set((apiSpecs?.specs ?? []).filter(spec => spec.source === existingSource?.id).map(spec => spec.path ?? '')));
  const takenFiles = $derived(new Set((apiSpecs?.sources ?? []).map(source => source.file ?? '').filter(Boolean)));
  const folderMode = $derived(mode === 'file' && Boolean(filePath?.isDir));
  const candidates = $derived(mode === 'git' ? info?.candidates ?? [] : folderMode ? folder?.candidates ?? [] : []);
  const ignoredSet = $derived(mode === 'git' ? new Set(ignored) : new Set<string>());
  const filterNeedle = $derived(filter.trim().toLowerCase());
  const kinds = $derived([...new Set(candidates.filter(candidate => candidate.kind !== 'shared').map(candidate => apiSpecKindOf(candidate.kind)))]);
  const ofKind = $derived(kindFilter === 'all' || !kinds.includes(kindFilter) ? candidates : candidates.filter(candidate => candidate.kind !== 'shared' && apiSpecKindOf(candidate.kind) === kindFilter));
  const shown = $derived(filterNeedle ? ofKind.filter(candidate => candidate.path.toLowerCase().includes(filterNeedle) || (candidate.title ?? '').toLowerCase().includes(filterNeedle)) : ofKind);
  const specRows = $derived(shown.filter(candidate => apiSpecCandidateGroup(candidate) === 'spec' && !ignoredSet.has(candidate.path)));
  const otherRows = $derived(shown.filter(candidate => apiSpecCandidateGroup(candidate) === 'other'));
  const emptyRows = $derived(shown.filter(candidate => apiSpecCandidateGroup(candidate) === 'empty' && !ignoredSet.has(candidate.path)));
  const ignoredRows = $derived(shown.filter(candidate => apiSpecCandidateGroup(candidate) !== 'other' && ignoredSet.has(candidate.path)));
  const selectable = $derived(candidates.filter(candidate => isSelectable(candidate)));
  const shownSelectable = $derived(shown.filter(candidate => isSelectable(candidate)));
  const chosen = $derived(selectable.filter(candidate => selected.includes(candidate.path)));
  const shownChosen = $derived(shownSelectable.filter(candidate => selected.includes(candidate.path)));
  const repoChanged = $derived(Boolean(info) && repo.trim() !== inspected);
  const scanned = $derived(info?.tag ? `tag ${info.tag}` : info?.branch ?? '');
  const ignoreChanged = $derived(Boolean(existingSource) && apiSpecIgnoreList(existingSource?.ignore).join('\n') !== apiSpecIgnoreList(ignored).join('\n'));
  const canAdd = $derived(!saving && !refreshing && (mode === 'git' ? Boolean(info && !info.error && !repoChanged && (chosen.length ? follow !== 'tag' || (tag && info.tag === tag) : ignoreChanged)) : folderMode ? Boolean(!folderLoading && folder && !folder.error && chosen.length) : Boolean(address.trim())));

  function isTaken(candidate: ApiSpecCandidate) {
    return mode === 'git' ? takenPaths.has(candidate.path) : takenFiles.has(candidate.file ?? '');
  }

  function isSelectable(candidate: ApiSpecCandidate) {
    return candidate.kind !== 'shared' && !candidate.error && !isTaken(candidate) && !ignoredSet.has(candidate.path);
  }

  function canIgnore(candidate: ApiSpecCandidate) {
    return mode === 'git' && apiSpecCandidateGroup(candidate) !== 'other' && !takenPaths.has(candidate.path) && !ignoredSet.has(candidate.path);
  }

  function ignore(path: string) {
    ignored = apiSpecIgnoreList([...ignored, path]);
    selected = selected.filter(item => item !== path);
  }

  function restore(path: string) {
    ignored = ignored.filter(item => item !== path);
  }

  function candidateMeta(candidate: ApiSpecCandidate) {
    if (isTaken(candidate)) return 'Already added';
    if (candidate.error) return candidate.error;
    if (candidate.kind === 'shared') return `Shared file, fetched with the ${candidate.referencedBy === 1 ? 'spec that references it' : `${candidate.referencedBy} specs that reference it`}`;
    const count = (value: number, noun: string) => `${value} ${noun}${value === 1 ? '' : 's'}`;
    if (candidate.kind === 'proto') {
      return [
        candidate.services ? 'gRPC' : 'Protobuf',
        candidate.services ? count(candidate.operations, 'method') : `${count(candidate.messages ?? 0, 'message')}, no services`,
        candidate.refFiles ? `imports ${count(candidate.refFiles, 'file')}` : '',
        candidate.referencedBy ? `imported by ${count(candidate.referencedBy, 'spec')}` : '',
      ].filter(Boolean).join(' · ');
    }
    if (candidate.kind === 'asyncapi') {
      return [
        candidate.version ?? '',
        `AsyncAPI ${candidate.formatVersion ?? ''}`.trim(),
        ...apiSpecProtocolLabels(candidate.protocols),
        count(candidate.operations, 'operation'),
        candidate.refFiles ? count(candidate.refFiles, '$ref file') : '',
        apiSpecProtocolsCallable(candidate.protocols) ? '' : 'reference only',
      ].filter(Boolean).join(' · ');
    }
    const webhooks = candidate.webhooks ?? 0;
    const empty = apiSpecCandidateGroup(candidate) === 'empty';
    const parts = [
      candidate.version ?? '',
      `${candidate.kind === 'swagger' ? 'Swagger' : 'OpenAPI'} ${candidate.formatVersion ?? ''}`.trim(),
      empty ? 'No operations: the reference only, no collection' : candidate.operations || !webhooks ? `${candidate.operations} operation${candidate.operations === 1 ? '' : 's'}` : '',
      webhooks ? `${webhooks} webhook${webhooks === 1 ? '' : 's'}` : '',
      candidate.refFiles ? `${candidate.refFiles} $ref file${candidate.refFiles === 1 ? '' : 's'}` : '',
    ];
    return parts.filter(Boolean).join(' · ');
  }

  async function inspect(nextBranch = '', fetch = true, nextTag = '') {
    const address = repo.trim();
    if (!address) return;
    const seq = ++requestSeq;
    const keep = Boolean(info && !info.error && inspected === address);
    if (keep) refreshing = true;
    else loading = true;
    const result = await inspectApiSpecRepo(address, nextBranch, nextTag, fetch, apiSpecProtoPaths(protoPaths));
    if (seq !== requestSeq) return;
    loading = false;
    refreshing = false;
    info = result;
    inspected = address;
    if (result.error) return;
    branch = result.branch;
    if (!tag || !result.tags.includes(tag)) tag = result.tags[0] ?? '';
    if (!existingSource && !followTouched && /^v?\d/.test(tag) && result.candidates.length && result.candidates.every(candidate => candidate.kind === 'proto')) follow = 'tag';
    followTouched = true;
    if (follow === 'tag' && tag && result.tag !== tag) {
      void inspect(result.branch, false, tag);
      return;
    }
    if (follow !== 'tag' && result.tag) {
      void inspect(result.branch, false);
      return;
    }
    selected = result.candidates.filter(candidate => isSelectable(candidate) && apiSpecCandidateGroup(candidate) === 'spec').map(candidate => candidate.path);
  }

  function setFollow(option: ApiSpecFollow) {
    followTouched = true;
    if (follow === option) return;
    follow = option;
    if (info && !info.error && !repoChanged) void inspect(branch, false, option === 'tag' ? tag : '');
  }

  function setTag(value: string) {
    tag = value;
    if (info && !info.error && !repoChanged) void inspect(branch, false, value);
  }

  function toggle(path: string) {
    selected = selected.includes(path) ? selected.filter(item => item !== path) : [...selected, path];
  }

  function toggleShown() {
    const paths = new Set(shownSelectable.map(candidate => candidate.path));
    selected = shownChosen.length ? selected.filter(path => !paths.has(path)) : [...new Set([...selected, ...paths])];
  }

  function close() {
    if (saving) return;
    vm.closeAddApiSpecs();
  }

  async function add() {
    if (!canAdd) return;
    saving = true;
    try {
      const taken: string[] = [...(apiSpecs?.sources ?? []).map(source => source.id), ...(apiSpecs?.specs ?? []).map(spec => spec.id)];
      if (mode === 'git' && info) {
        const paths = apiSpecProtoPaths(protoPaths);
        const { protoPaths: _paths, ...base } = existingSource ?? {
          id: apiSpecId(apiSpecSourceLabel({ id: '', name: '', git: repo.trim() }), taken),
          name: apiSpecSourceLabel({ id: '', name: '', git: repo.trim() }),
          git: repo.trim(),
          follow,
          ...(follow !== 'tag' && branch && branch !== info.defaultBranch ? { branch } : {}),
        } as ApiSpecSource;
        const source: ApiSpecSource = withApiSpecIgnore({ ...base, ...(paths.length ? { protoPaths: paths } : {}) }, ignored);
        if (!chosen.length) {
          if (await vm.saveWorkspaceApiSpecs(withApiSpecSource(vm.workspaceApiSpecs(), source, []))) vm.closeAddApiSpecs();
          return;
        }
        taken.push(source.id);
        const specs: ApiSpec[] = chosen.map(candidate => {
          const specName = candidate.title || apiSpecNameFromPath(candidate.path);
          const id = apiSpecId(apiSpecNameFromPath(candidate.path), taken);
          taken.push(id);
          const version = (source.follow ?? follow) === 'tag' ? tag : (source.follow ?? follow) === 'version' ? candidate.version ?? '' : '';
          return { id, name: specName, ...apiSpecKindField(candidate.kind), source: source.id, path: candidate.path, ...(version ? { version } : {}) };
        });
        const ok = await vm.addApiSpecSource(source, specs, { createCollections });
        if (ok) vm.closeAddApiSpecs();
        return;
      }
      if (folderMode) {
        if (await vm.addApiSpecFiles(chosen.map(candidate => ({ file: candidate.file || candidate.path, name: candidate.title?.trim() || apiSpecNameFromPath(candidate.path), kind: candidate.kind })), { createCollections })) vm.closeAddApiSpecs();
        return;
      }
      if (mode === 'file') {
        if (await vm.addApiSpecFile(address, { name, createCollections })) vm.closeAddApiSpecs();
        return;
      }
      const value = address.trim();
      const label = name.trim() || apiSpecNameFromPath(value.split('?')[0].replace(/^https?:\/\/[^/]+/i, '') || value);
      const source: ApiSpecSource = { id: apiSpecId(label, taken), name: label, url: value };
      taken.push(source.id);
      const kind = /\.proto$/i.test(value.split(/[?#]/)[0]) ? 'proto' : await urlSpecKind(source);
      const spec: ApiSpec = { id: apiSpecId(label, taken), name: label, ...apiSpecKindField(kind), source: source.id };
      const ok = await vm.addApiSpecSource(source, [spec], { createCollections });
      if (ok) vm.closeAddApiSpecs();
    } finally {
      saving = false;
    }
  }

  async function urlSpecKind(source: ApiSpecSource) {
    try {
      const response = await sendHttpRequest({ ...emptyHttpRequest(), requestId: `api-spec-kind-${Date.now()}`, method: 'GET', url: resolvedFileAddress(source.url ?? ''), auth: emptyAuthConfig(), bodyType: 'none', followRedirects: true, maxRedirects: 10, timeoutMs: 30000, enableSSLVerification: true, encodeUrlAutomatically: true, disableCookieJar: true });
      return detectImportSource(source.url ?? '', response.body ?? '') ?? '';
    } catch {
      return '';
    }
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
    }
  }
</script>

{#snippet row(candidate: ApiSpecCandidate)}
  <div class="apispec-add-candidate" class:disabled={!isSelectable(candidate)}>
    <label class="apispec-add-candidate-main">
      <input type="checkbox" class="check" checked={selected.includes(candidate.path) && isSelectable(candidate)} disabled={!isSelectable(candidate)} onchange={() => toggle(candidate.path)} />
      <span class="apispec-add-candidate-text">
        {#if candidate.title}<span class="apispec-add-candidate-title">{candidate.title}</span>{/if}
        <span class="apispec-add-candidate-path">{candidate.path}</span>
        <span class="apispec-add-candidate-meta">{candidateMeta(candidate)}</span>
      </span>
    </label>
    {#if canIgnore(candidate)}
      <button class="btn-link apispec-add-ignore apispec-add-ignore-hover" type="button" aria-label={`Ignore ${candidate.path}`} onclick={() => ignore(candidate.path)}>Ignore</button>
    {:else if ignoredSet.has(candidate.path)}
      <button class="btn-link apispec-add-ignore" type="button" aria-label={`Stop ignoring ${candidate.path}`} onclick={() => restore(candidate.path)}>Restore</button>
    {/if}
  </div>
{/snippet}

{#snippet candidateList(heading: string, emptyText: string, truncatedText: string)}
  <div class="apispec-add-candidates" class:refreshing role="group" aria-label="Specs found" aria-busy={refreshing}>
    <div class="apispec-add-candidates-head">
      <span class="apispec-add-candidates-title">{heading}{#if refreshing}<BirdSpinner label={follow === 'tag' ? 'Reading the tag' : 'Reading the branch'} />{/if}</span>
      <span>{chosen.length} of {selectable.length} selected</span>
      {#if shownSelectable.length}
        <button class="btn-link apispec-add-toggle" type="button" onclick={toggleShown}>{shownChosen.length ? 'Clear all' : 'Select all'}</button>
      {/if}
    </div>
    {#if mode === 'git' ? info?.truncated : folder?.truncated}
      <p class="apispec-add-hint apispec-add-truncated" role="status">{truncatedText}</p>
    {/if}
    {#if kinds.length > 1}
      <div class="segmented apispec-add-kinds" role="radiogroup" aria-label="Kind">
        <button class="segmented-item" type="button" role="radio" aria-checked={kindFilter === 'all' || !kinds.includes(kindFilter)} onclick={() => (kindFilter = 'all')}>All</button>
        {#each kinds as kind (kind)}<button class="segmented-item" type="button" role="radio" aria-checked={kindFilter === kind} onclick={() => (kindFilter = kind)}>{kind === 'asyncapi' ? 'Events' : API_SPEC_KIND_LABELS[kind]}</button>{/each}
      </div>
    {/if}
    {#if candidates.length >= FILTER_FROM || filter}
      <input class="field field-sm apispec-add-filter" placeholder="Filter by path or title" aria-label="Filter specs" bind:value={filter} autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" />
    {/if}
    {#if !candidates.length}
      <p class="apispec-add-hint">{emptyText}</p>
    {:else if !shown.length}
      <p class="apispec-add-hint">No specs match “{filter.trim()}”.</p>
    {/if}
    {#each specRows.slice(0, MAX_ROWS) as candidate (candidate.path)}{@render row(candidate)}{/each}
    {#if specRows.length > MAX_ROWS}<p class="apispec-add-hint">{specRows.length - MAX_ROWS} more. Filter the list to see them.</p>{/if}
    {#each otherRows as candidate (candidate.path)}{@render row(candidate)}{/each}
    {#if emptyRows.length}
      <p class="apispec-add-group">No operations</p>
      {#each emptyRows.slice(0, MAX_ROWS) as candidate (candidate.path)}{@render row(candidate)}{/each}
      {#if emptyRows.length > MAX_ROWS}<p class="apispec-add-hint">{emptyRows.length - MAX_ROWS} more. Filter the list to see them.</p>{/if}
    {/if}
    {#if ignoredRows.length}
      <p class="apispec-add-group">Ignored <span>· saved in the workspace for the whole team</span></p>
      {#each ignoredRows as candidate (candidate.path)}{@render row(candidate)}{/each}
    {/if}
  </div>
{/snippet}

<div class="dialog-backdrop" role="presentation" onmousedown={(event) => event.target === event.currentTarget && close()} bind:this={dialogEl} style="--wails-drop-target: drop">
  <div class="modal apispec-add" role="dialog" aria-modal="true" aria-labelledby="apispec-add-title" tabindex="-1" use:trapFocus onkeydown={onKeydown}>
    <div class="modal-head">
      <h2 class="modal-title" id="apispec-add-title">{existingSource ? `Add specs from ${existingSource.name}` : 'Add specs'}</h2>
      <button type="button" class="btn btn-ghost btn-icon" onclick={close} aria-label="Close dialog"><AddCloseIcon /></button>
    </div>
    <div class="apispec-add-body">
      <p class="apispec-add-lead">Specs are read only. Kurlo fetches them and never pushes; the list is saved in the workspace, so the whole team sees the same specs.</p>
      {#if !existingSource}
        <div class="segmented apispec-add-modes" role="radiogroup" aria-label="Source">
          <button class="segmented-item" type="button" role="radio" aria-checked={mode === 'git'} onclick={() => setMode('git')}>Git repository</button>
          <button class="segmented-item" type="button" role="radio" aria-checked={mode === 'url'} onclick={() => setMode('url')}>URL</button>
          <button class="segmented-item" type="button" role="radio" aria-checked={mode === 'file'} onclick={() => setMode('file')}>File system</button>
        </div>
      {/if}
      {#if mode === 'git'}
        <label class="apispec-add-field">
          <span>Repository</span>
          <span class="apispec-add-inline">
            <input
              class="field field-mono"
              placeholder="ssh://git@bitbucket.example.com/team/contracts.git"
              bind:value={repo}
              readonly={Boolean(existingSource)}
              onkeydown={(event) => { if (event.key === 'Enter') { event.preventDefault(); void inspect(); } }}
              autocomplete="off"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
            />
            <button class="btn btn-secondary" type="button" onclick={() => inspect(info && !info.error && !repoChanged ? branch : '')} disabled={!repo.trim() || loading || refreshing}>{info && !info.error && !repoChanged ? 'Fetch again' : 'Find specs'}</button>
          </span>
        </label>
        {#if loading}
          <div class="apispec-add-status"><BirdSpinner label="Fetching the repository" /></div>
        {:else if info?.error}
          <div class="apispec-add-status apispec-add-error" role="alert">{info.error}</div>
        {:else if info && repoChanged}
          <div class="apispec-add-status" role="status">The repository address changed. Click <strong>Find specs</strong> to list the specs in it.</div>
        {:else if info}
          <div class="apispec-add-status apispec-add-ok" role="status">Connected with your git access. Read access is enough.</div>
          <div class="apispec-add-version">
            <div class="apispec-add-field">
              <span>Follow</span>
              <div class="segmented" role="radiogroup" aria-label="Follow">
                {#each API_SPEC_FOLLOWS as option (option)}
                  <button class="segmented-item" type="button" role="radio" aria-checked={follow === option} disabled={Boolean(existingSource)} onclick={() => setFollow(option)}>{API_SPEC_FOLLOW_LABELS[option]}</button>
                {/each}
              </div>
            </div>
            {#if follow === 'tag'}
              <div class="apispec-add-field apispec-add-grow">
                <span>Tag</span>
                {#if info.tags.length}
                  <Select value={tag} options={info.tags.map((item, index) => ({ value: item, label: index === 0 ? `${item} (latest)` : item }))} ariaLabel="Tag" size="md" searchable floating onChange={setTag} />
                {:else}
                  <span class="apispec-add-hint">The repository has no tags yet.</span>
                {/if}
              </div>
            {:else}
              <div class="apispec-add-field apispec-add-grow">
                <span>Branch</span>
                <Select value={branch} options={info.branches.map(item => ({ value: item, label: item === info?.defaultBranch ? `${item} (default)` : item }))} ariaLabel="Branch" size="md" searchable floating disabled={Boolean(existingSource)} onChange={value => { branch = value; void inspect(value, false); }} />
              </div>
            {/if}
          </div>
          <p class="apispec-add-hint">
            {#if follow === 'version'}Each spec is pinned to its own <code>info.version</code>. Kurlo reads versions from the history of each spec file on {branch} and tells you when one goes up.{#if kinds.includes('proto')}{' '}A <code>.proto</code> file is pinned to the commit that last changed it or its imports.{/if}
            {:else if follow === 'tag'}Specs are pinned to a git tag. Kurlo tells you when a newer tag appears.
            {:else}Specs follow every commit on {branch}.{/if}
          </p>
          {@render candidateList(`Specs found on ${scanned}`, `No OpenAPI, .proto or AsyncAPI files on this ${info.tag ? 'tag' : 'branch'}.`, 'Kurlo looked at the first 400 YAML and JSON files and 5,000 .proto files only. Specs in the other files are not listed.')}
          {#if kinds.includes('proto')}
            <label class="apispec-add-field">
              <span>Proto import paths</span>
              <input class="field field-mono" placeholder="Found automatically" aria-label="Proto import paths" bind:value={protoPaths} onchange={() => { if (info && !info.error && !repoChanged) void inspect(branch, false, info.tag ?? ''); }} autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" />
              <span class="apispec-add-hint">Set folders, separated by commas, only when Kurlo cannot tell which imported file you mean.</span>
            </label>
          {/if}
        {/if}
      {:else}
        <label class="apispec-add-field">
          <span>{mode === 'url' ? 'Spec URL' : 'Spec file or folder'}</span>
          <span class="apispec-add-inline">
            <input
              class="field field-mono"
              placeholder={mode === 'url' ? 'https://partner.example.com/openapi.json' : 'contracts/payments.yaml'}
              bind:value={address}
              onkeydown={submitOnEnter}
              autocomplete="off"
              autocorrect="off"
              autocapitalize="none"
              spellcheck="false"
            />
            {#if mode === 'file'}
              <button class="btn btn-secondary" type="button" onclick={chooseFile}>Choose file…</button>
              <button class="btn btn-secondary" type="button" onclick={chooseFolder}>Choose folder…</button>
            {/if}
          </span>
        </label>
        {#if mode === 'url'}
          <p class="apispec-add-hint">May use {'{{variables}}'} from the active environment.</p>
        {:else}
          <p class="apispec-add-hint">Choose or drop a file or a folder, or type its path. In a folder Kurlo finds every spec, subfolders included, and adds each one you pick as its own file. A path relative to the workspace folder works on every clone; <code>../</code> may leave it within the same Git repository. May use {'{{variables}}'} from the active environment. Files the spec $refs are read too.</p>
          {#if filePath?.unresolved}
            <p class="apispec-add-hint apispec-add-path" data-state="missing">A variable in this path is not set in the active environment.</p>
          {:else if folderMode}
            {#if folderLoading}
              <div class="apispec-add-status"><BirdSpinner label="Reading the folder" /></div>
            {:else if folder?.error}
              <div class="apispec-add-status apispec-add-error" role="alert">{folder.error}</div>
            {:else if folder}
              {@render candidateList(`Specs found in ${folder.path}`, 'No OpenAPI, .proto or AsyncAPI files in this folder.', 'The folder is large: Kurlo looked at the first 400 YAML and JSON files and 5,000 .proto files only. Specs in the other files are not listed.')}
            {/if}
          {:else if filePath}
            <p class="apispec-add-hint apispec-add-path" data-state={filePath.exists ? 'found' : 'missing'}>
              {filePath.exists ? 'Reads ' : 'No file at '}<code>{filePath.path}</code>{#if filePath.relative}{' · saved as '}<code>{filePath.relative}</code>{/if}
            </p>
          {/if}
        {/if}
        {#if !folderMode}
          <label class="apispec-add-field">
            <span>Name</span>
            <input class="field" placeholder={mode === 'file' && filePath?.title ? filePath.title : 'Payments API'} bind:value={name} onkeydown={submitOnEnter} autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" />
          </label>
        {/if}
      {/if}
      <label class="apispec-add-check">
        <input type="checkbox" class="check" bind:checked={createCollections} />
        <span>Create a collection for each spec<span class="apispec-add-hint">A request per operation or gRPC method, with examples from the spec. Leave it off to only read the reference.</span></span>
      </label>
    </div>
    <div class="modal-foot">
      <button class="btn btn-ghost" type="button" onclick={close} disabled={saving}>Cancel</button>
      <button class="btn btn-primary" type="button" onclick={add} disabled={!canAdd}>
        {saving ? 'Adding…' : mode === 'git' || folderMode ? (!chosen.length && ignoreChanged ? 'Save' : `Add ${chosen.length || ''} spec${chosen.length === 1 ? '' : 's'}`.replace('  ', ' ')) : 'Add spec'}
      </button>
    </div>
  </div>
</div>
