<script lang="ts">
  import { vm } from '../stores/app.svelte';
  import AddCloseIcon from './AddCloseIcon.svelte';
  import BirdSpinner from './BirdSpinner.svelte';
  import Select from './Select.svelte';
  import { trapFocus } from '../a11y';
  import { inspectApiSpecRepo, type ApiSpecCandidate, type ApiSpecRepoInfo } from '../backend';
  import { API_SPEC_FOLLOW_LABELS, API_SPEC_FOLLOWS, apiSpecId, apiSpecNameFromPath, apiSpecSourceLabel } from '../apiSpecs';
  import type { ApiSpec, ApiSpecFollow, ApiSpecSource } from '../types/models';

  type Mode = 'git' | 'url' | 'file';

  const existingSource = $derived(vm.apiSpecDialog.sourceId ? vm.apiSpecSourceById(vm.apiSpecDialog.sourceId) : undefined);
  const apiSpecs = $derived(vm.workspaceApiSpecs());

  let mode = $state<Mode>('git');
  let repo = $state('');
  let address = $state('');
  let name = $state('');
  let follow = $state<ApiSpecFollow>('version');
  let branch = $state('');
  let tag = $state('');
  let info = $state.raw<ApiSpecRepoInfo | null>(null);
  let loading = $state(false);
  let refreshing = $state(false);
  let selected = $state.raw<string[]>([]);
  let createCollections = $state(true);
  let saving = $state(false);
  let requestSeq = 0;

  $effect.pre(() => {
    const source = existingSource;
    if (!source?.git) return;
    mode = 'git';
    repo = source.git;
    follow = source.follow ?? 'version';
    branch = source.branch ?? '';
  });

  const takenPaths = $derived(new Set((apiSpecs?.specs ?? []).filter(spec => spec.source === existingSource?.id).map(spec => spec.path ?? '')));
  const candidates = $derived(info?.candidates ?? []);
  const selectable = $derived(candidates.filter(candidate => isSelectable(candidate)));
  const chosen = $derived(selectable.filter(candidate => selected.includes(candidate.path)));
  const canAdd = $derived(!saving && !refreshing && (mode === 'git' ? Boolean(info && !info.error && chosen.length && (follow !== 'tag' || tag)) : Boolean(address.trim())));

  function isSelectable(candidate: ApiSpecCandidate) {
    return (candidate.kind === 'openapi' || candidate.kind === 'swagger') && !candidate.error && !takenPaths.has(candidate.path);
  }

  function candidateMeta(candidate: ApiSpecCandidate) {
    if (takenPaths.has(candidate.path)) return 'Already added';
    if (candidate.error) return candidate.error;
    if (candidate.kind === 'shared') return `Shared file, fetched with the ${candidate.referencedBy === 1 ? 'spec that references it' : `${candidate.referencedBy} specs that reference it`}`;
    if (candidate.kind === 'asyncapi') return `${candidate.title || 'AsyncAPI'} · AsyncAPI ${candidate.formatVersion ?? ''} · import it from Import instead`;
    const parts = [
      [candidate.title, candidate.version].filter(Boolean).join(' '),
      `${candidate.kind === 'swagger' ? 'Swagger' : 'OpenAPI'} ${candidate.formatVersion ?? ''}`.trim(),
      `${candidate.operations} operation${candidate.operations === 1 ? '' : 's'}`,
      candidate.refFiles ? `${candidate.refFiles} $ref file${candidate.refFiles === 1 ? '' : 's'}` : '',
    ];
    return parts.filter(Boolean).join(' · ');
  }

  async function inspect(nextBranch = '', fetch = true) {
    const address = repo.trim();
    if (!address) return;
    const seq = ++requestSeq;
    const keep = Boolean(info && !info.error && info.repo === address);
    if (keep) refreshing = true;
    else loading = true;
    const result = await inspectApiSpecRepo(address, nextBranch, fetch);
    if (seq !== requestSeq) return;
    loading = false;
    refreshing = false;
    info = result;
    if (result.error) return;
    branch = result.branch;
    if (!tag || !result.tags.includes(tag)) tag = result.tags[0] ?? '';
    selected = result.candidates.filter(candidate => isSelectable(candidate)).map(candidate => candidate.path);
  }

  function toggle(path: string) {
    selected = selected.includes(path) ? selected.filter(item => item !== path) : [...selected, path];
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
        const source: ApiSpecSource = existingSource ?? {
          id: apiSpecId(apiSpecSourceLabel({ id: '', name: '', git: repo.trim() }), taken),
          name: apiSpecSourceLabel({ id: '', name: '', git: repo.trim() }),
          git: repo.trim(),
          follow,
          ...(follow !== 'tag' && branch && branch !== info.defaultBranch ? { branch } : {}),
        };
        taken.push(source.id);
        const specs: ApiSpec[] = chosen.map(candidate => {
          const specName = candidate.title || apiSpecNameFromPath(candidate.path);
          const id = apiSpecId(apiSpecNameFromPath(candidate.path), taken);
          taken.push(id);
          const version = (source.follow ?? follow) === 'tag' ? tag : (source.follow ?? follow) === 'version' ? candidate.version ?? '' : '';
          return { id, name: specName, source: source.id, path: candidate.path, ...(version ? { version } : {}) };
        });
        const ok = await vm.addApiSpecSource(source, specs, { createCollections });
        if (ok) vm.closeAddApiSpecs();
        return;
      }
      const value = address.trim();
      const label = name.trim() || apiSpecNameFromPath(value.split('?')[0].replace(/^https?:\/\/[^/]+/i, '') || value);
      const source: ApiSpecSource = { id: apiSpecId(label, taken), name: label, ...(mode === 'url' ? { url: value } : { file: value }) };
      taken.push(source.id);
      const spec: ApiSpec = { id: apiSpecId(label, taken), name: label, source: source.id };
      const ok = await vm.addApiSpecSource(source, [spec], { createCollections });
      if (ok) vm.closeAddApiSpecs();
    } finally {
      saving = false;
    }
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
    }
  }
</script>

<div class="dialog-backdrop" role="presentation" onmousedown={(event) => event.target === event.currentTarget && close()}>
  <div class="modal apispec-add" role="dialog" aria-modal="true" aria-labelledby="apispec-add-title" tabindex="-1" use:trapFocus onkeydown={onKeydown}>
    <div class="modal-head">
      <h2 class="modal-title" id="apispec-add-title">{existingSource ? `Add specs from ${existingSource.name}` : 'Add API specs'}</h2>
      <button type="button" class="btn btn-ghost btn-icon" onclick={close} aria-label="Close dialog"><AddCloseIcon /></button>
    </div>
    <div class="apispec-add-body">
      <p class="apispec-add-lead">Specs are read only. Kurlo fetches them and never pushes; the list is saved in the workspace, so the whole team sees the same specs.</p>
      {#if !existingSource}
        <div class="segmented apispec-add-modes" role="radiogroup" aria-label="Source">
          <button class="segmented-item" type="button" role="radio" aria-checked={mode === 'git'} onclick={() => (mode = 'git')}>Git repository</button>
          <button class="segmented-item" type="button" role="radio" aria-checked={mode === 'url'} onclick={() => (mode = 'url')}>URL</button>
          <button class="segmented-item" type="button" role="radio" aria-checked={mode === 'file'} onclick={() => (mode = 'file')}>File</button>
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
            <button class="btn btn-secondary" type="button" onclick={() => inspect(info && !info.error && info.repo === repo.trim() ? branch : '')} disabled={!repo.trim() || loading || refreshing}>{info && !info.error && info.repo === repo.trim() ? 'Fetch again' : 'Find specs'}</button>
          </span>
        </label>
        {#if loading}
          <div class="apispec-add-status"><BirdSpinner label="Fetching the repository" /></div>
        {:else if info?.error}
          <div class="apispec-add-status apispec-add-error" role="alert">{info.error}</div>
        {:else if info}
          <div class="apispec-add-status apispec-add-ok" role="status">Connected with your git access. Read access is enough.</div>
          <div class="apispec-add-version">
            <div class="apispec-add-field">
              <span>Follow</span>
              <div class="segmented" role="radiogroup" aria-label="Follow">
                {#each API_SPEC_FOLLOWS as option (option)}
                  <button class="segmented-item" type="button" role="radio" aria-checked={follow === option} disabled={Boolean(existingSource)} onclick={() => (follow = option)}>{API_SPEC_FOLLOW_LABELS[option]}</button>
                {/each}
              </div>
            </div>
            {#if follow === 'tag'}
              <div class="apispec-add-field apispec-add-grow">
                <span>Tag</span>
                {#if info.tags.length}
                  <Select value={tag} options={info.tags.map((item, index) => ({ value: item, label: index === 0 ? `${item} (latest)` : item }))} ariaLabel="Tag" searchable floating onChange={value => (tag = value)} />
                {:else}
                  <span class="apispec-add-hint">The repository has no tags yet.</span>
                {/if}
              </div>
            {:else}
              <div class="apispec-add-field apispec-add-grow">
                <span>Branch</span>
                <Select value={branch} options={info.branches.map(item => ({ value: item, label: item === info?.defaultBranch ? `${item} (default)` : item }))} ariaLabel="Branch" searchable floating disabled={Boolean(existingSource)} onChange={value => { branch = value; void inspect(value, false); }} />
              </div>
            {/if}
          </div>
          <p class="apispec-add-hint">
            {#if follow === 'version'}Each spec is pinned to its own <code>info.version</code>. Kurlo reads versions from the history of each spec file on {branch} and tells you when one goes up.
            {:else if follow === 'tag'}Specs are pinned to a git tag. Kurlo tells you when a newer tag appears.
            {:else}Specs follow every commit on {branch}.{/if}
          </p>
          <div class="apispec-add-candidates" class:refreshing role="group" aria-label="Specs found" aria-busy={refreshing}>
            <div class="apispec-add-candidates-head">
              <span class="apispec-add-candidates-title">Specs found on {refreshing ? branch : info.branch}{#if refreshing}<BirdSpinner label="Reading the branch" />{/if}</span>
              <span>{selectable.length} spec{selectable.length === 1 ? '' : 's'}</span>
            </div>
            {#if !candidates.length}
              <p class="apispec-add-hint">No OpenAPI or Swagger files on this branch.{#if info.truncated} Kurlo looked at the first 400 YAML and JSON files only.{/if}</p>
            {/if}
            {#each candidates as candidate (candidate.path)}
              <label class="apispec-add-candidate" class:disabled={!isSelectable(candidate)}>
                <input type="checkbox" class="check" checked={selected.includes(candidate.path) && isSelectable(candidate)} disabled={!isSelectable(candidate)} onchange={() => toggle(candidate.path)} />
                <span class="apispec-add-candidate-text">
                  <span class="apispec-add-candidate-path">{candidate.path}</span>
                  <span class="apispec-add-candidate-meta">{candidateMeta(candidate)}</span>
                </span>
              </label>
            {/each}
          </div>
        {/if}
      {:else}
        <label class="apispec-add-field">
          <span>{mode === 'url' ? 'Spec URL' : 'Spec file'}</span>
          <input
            class="field field-mono"
            placeholder={mode === 'url' ? 'https://partner.example.com/openapi.json' : 'contracts/payments.yaml'}
            bind:value={address}
            autocomplete="off"
            autocorrect="off"
            autocapitalize="none"
            spellcheck="false"
          />
        </label>
        <p class="apispec-add-hint">{mode === 'url' ? 'May use {{variables}} from the active environment.' : 'A path relative to the workspace folder, or an absolute path. Files the spec $refs are read too.'}</p>
        <label class="apispec-add-field">
          <span>Name</span>
          <input class="field" placeholder="Payments API" bind:value={name} autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" />
        </label>
      {/if}
      <label class="apispec-add-check">
        <input type="checkbox" class="check" bind:checked={createCollections} />
        <span>Create a collection for each spec<span class="apispec-add-hint">A request per operation, folders by tag, examples from the spec. Leave it off to only read the reference.</span></span>
      </label>
    </div>
    <div class="modal-foot">
      <button class="btn btn-ghost" type="button" onclick={close} disabled={saving}>Cancel</button>
      <button class="btn btn-primary" type="button" onclick={add} disabled={!canAdd}>
        {saving ? 'Adding…' : mode === 'git' ? `Add ${chosen.length || ''} spec${chosen.length === 1 ? '' : 's'}`.replace('  ', ' ') : 'Add spec'}
      </button>
    </div>
  </div>
</div>
