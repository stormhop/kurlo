<script lang="ts">
  import { vm } from '../stores/app.svelte';
  import { inspectApiSpecRepo, type ApiSpecVersion } from '../backend';
  import { API_SPEC_FOLLOW_LABELS, API_SPEC_FOLLOWS, API_SPEC_KIND_LABELS, apiSpecFollow, apiSpecKindOf, apiSpecProtoPaths, apiSpecVersionText, apiSpecSourceAddress, apiSpecSourceKind, apiSpecSourceLabel } from '../apiSpecs';
  import type { ApiSpec, ApiSpecFollow } from '../types/models';
  import BirdSpinner from './BirdSpinner.svelte';
  import EmptyState from './EmptyState.svelte';
  import Select from './Select.svelte';
  import MenuIcon from './MenuIcon.svelte';

  let { sourceId }: { sourceId: string } = $props();

  const source = $derived(vm.apiSpecSourceById(sourceId));
  const specs = $derived((vm.workspaceApiSpecs()?.specs ?? []).filter(spec => spec.source === sourceId));
  const protoSpecs = $derived(specs.filter(spec => spec.kind === 'proto'));
  const follow = $derived(apiSpecFollow(source));
  const checking = $derived(Boolean(vm.apiSpecSourceChecking[sourceId]));
  const sourceError = $derived(vm.apiSpecSourceErrors[sourceId] ?? '');

  let branches = $state.raw<string[]>([]);
  let defaultBranch = $state('');
  let versionLists = $state.raw<Record<string, ApiSpecVersion[]>>({});
  let loadSeq = 0;
  let listsKey = '';

  $effect(() => {
    const currentSourceId = sourceId;
    const repo = source?.git;
    const ids = specs.map(spec => spec.id).join('|');
    const mode = follow;
    const checked = checking;
    void ids;
    const seq = ++loadSeq;
    const key = JSON.stringify([currentSourceId, repo, mode]);
    if (key !== listsKey) {
      listsKey = key;
      branches = [];
      defaultBranch = '';
      versionLists = {};
    }
    if (checked) return;
    if (!repo) return;
    void (async () => {
      const info = await inspectApiSpecRepo(repo, source?.branch ?? '', '', false, source?.protoPaths);
      if (seq !== loadSeq) return;
      if (!info.error) {
        branches = info.branches;
        defaultBranch = info.defaultBranch;
      }
      const lists: Record<string, ApiSpecVersion[]> = {};
      for (const spec of specs) {
        const result = await vm.listApiSpecVersionsFor(spec.id);
        if (seq !== loadSeq) return;
        lists[spec.id] = result.versions;
      }
      versionLists = lists;
    })();
  });

  function setFollow(mode: ApiSpecFollow) {
    if (!source || mode === follow) return;
    void vm.setApiSpecFollow(source.id, mode, mode === 'tag' ? '' : source.branch ?? '');
  }

  function setBranch(branch: string) {
    if (!source) return;
    void vm.setApiSpecFollow(source.id, follow, branch === defaultBranch ? '' : branch);
  }

  function statusText(spec: ApiSpec) {
    const status = vm.apiSpecStatusOf(spec.id);
    if (status.state === 'checking') return 'Checking…';
    if (status.state === 'error') return status.message;
    if (status.newer && status.silent) return `${apiSpecVersionText(spec, status.newer)} available · ${status.silent} changed without a new version`;
    if (status.newer) return `${apiSpecVersionText(spec, status.newer)} available`;
    if (status.silent) return `${status.silent} changed without a new version`;
    if (status.state === 'idle') return '';
    return 'Up to date';
  }

  function statusKind(spec: ApiSpec) {
    const status = vm.apiSpecStatusOf(spec.id);
    if (status.state === 'error') return 'danger';
    if (status.newer || status.silent) return 'warning';
    return '';
  }

  function checkedLabel() {
    const times = specs.map(spec => vm.apiSpecStatusOf(spec.id).checkedAt).filter(Boolean);
    if (!times.length) return 'Not checked yet';
    const minutes = Math.round((Date.now() - Math.max(...times)) / 60_000);
    if (minutes < 1) return 'Checked just now';
    if (minutes < 60) return `Checked ${minutes} min ago`;
    const hours = Math.round(minutes / 60);
    return hours < 24 ? `Checked ${hours} h ago` : `Checked ${Math.round(hours / 24)} d ago`;
  }

  function yamlPreview() {
    if (!source) return '';
    const lines = ['sources:', `  - id: ${source.id}`];
    if (source.git) lines.push(`    git: ${source.git}`, `    follow: ${follow}`);
    if (source.branch) lines.push(`    branch: ${source.branch}`);
    if (source.url) lines.push(`    url: ${source.url}`);
    if (source.file) lines.push(`    file: ${source.file}`);
    if (source.protoPaths?.length) lines.push(`    protoPaths: [${source.protoPaths.join(', ')}]`);
    lines.push('specs:');
    for (const spec of specs.slice(0, 3)) {
      lines.push(`  - id: ${spec.id}`, ...(spec.kind ? [`    kind: ${spec.kind}`] : []), `    source: ${spec.source}`);
      if (spec.path) lines.push(`    path: ${spec.path}`);
      if (spec.version) lines.push(`    version: ${spec.version}`);
    }
    if (specs.length > 3) lines.push('  …');
    return lines.join('\n');
  }
</script>

{#if source}
  <div class="apispec-source">
    <header class="apiref-head">
      <h1 class="apiref-title">{apiSpecSourceLabel(source)}</h1>
      <span class="apiref-chip">{apiSpecSourceKind(source) === 'git' ? 'Git' : apiSpecSourceKind(source) === 'url' ? 'URL' : 'File'} · read only</span>
      <span class="apiref-source apiref-mono">{apiSpecSourceAddress(source)}</span>
      <div class="apiref-head-actions">
        <button class="btn btn-secondary btn-sm" type="button" onclick={() => vm.checkApiSpecSource(source.id, { fetch: true })} disabled={checking}>{#if checking}<BirdSpinner />{/if}{source.git ? 'Fetch now' : 'Check now'}</button>
        {#if source.git}<button class="btn btn-secondary btn-sm" type="button" onclick={() => vm.openAddApiSpecs(source.id)} disabled={vm.workspaceBlocked}>Add spec</button>{/if}
        <button class="btn btn-ghost btn-sm btn-danger" type="button" onclick={() => vm.removeApiSpecSource(source.id)} disabled={vm.workspaceBlocked}>Remove</button>
      </div>
    </header>
    <div class="apispec-source-body"><div class="apispec-source-inner">
      <div class="apispec-source-main">
        {#if sourceError}
          <div class="apiref-banner" data-kind="danger" role="alert"><span>{sourceError}</span></div>
        {/if}
        {#each specs as spec (spec.id)}
          {@const status = vm.apiSpecStatusOf(spec.id)}
          {#if status.newer}
            <div class="apiref-banner" data-kind="warning" role="status">
              <span><strong>{spec.name} {apiSpecVersionText(spec, status.newer)}</strong> on {source.branch || defaultBranch || 'the default branch'}. {vm.collectionsForApiSpec(spec.id).length ? `The collection stays on ${apiSpecVersionText(spec, spec.version || status.version)} until you review.` : ''}</span>
              <button class="btn btn-primary btn-sm" type="button" onclick={() => vm.reviewApiSpecVersion(spec.id, status.newer)} disabled={vm.workspaceBlocked}>Review {apiSpecVersionText(spec, status.newer)}</button>
            </div>
          {/if}
          {#if status.silent}
            <div class="apiref-banner" data-kind="warning" role="status">
              <span><strong>{spec.name} changed, version did not.</strong> The contract changed and <code>info.version</code> is still {status.silent}.</span>
              <button class="btn btn-secondary btn-sm" type="button" onclick={() => vm.openApiReference({ specId: spec.id, version: status.silent === (spec.version || status.version) ? '' : status.silent })}>Show</button>
              <button class="btn btn-secondary btn-sm" type="button" onclick={() => vm.acknowledgeApiSpecChange(spec.id)} disabled={vm.workspaceBlocked}>Mark as seen</button>
            </div>
          {/if}
        {/each}
        {#if source.git}
          <section class="apiref-section" aria-label="Versions">
            <h2 class="apiref-section-title">Versions</h2>
            <div class="apispec-source-versions">
              <div class="segmented" role="radiogroup" aria-label="Follow">
                {#each API_SPEC_FOLLOWS as option (option)}
                  <button class="segmented-item" type="button" role="radio" aria-checked={follow === option} disabled={vm.workspaceBlocked} onclick={() => setFollow(option)}>{API_SPEC_FOLLOW_LABELS[option]}</button>
                {/each}
              </div>
              {#if follow !== 'tag' && branches.length}
                <Select value={source.branch || defaultBranch} options={branches.map(item => ({ value: item, label: item === defaultBranch ? `${item} (default)` : item }))} ariaLabel="Branch" size="md" searchable floating disabled={vm.workspaceBlocked} onChange={setBranch} />
              {/if}
              <span class="apiref-muted">{checkedLabel()}</span>
            </div>
            <p class="apiref-muted">
              {#if follow === 'version'}Version reads <code>info.version</code> of each spec: a version is the newest commit on the branch with that number.{#if protoSpecs.length}{' '}For <code>.proto</code> files, a version is a commit that changed the file or its imports.{/if}
              {:else if follow === 'tag'}Tag pins each spec to a git tag.
              {:else}Branch follows every commit.{/if}
            </p>
          </section>
        {/if}
        {#if protoSpecs.length && !source.url}
          <section class="apiref-section" aria-label="Proto import paths">
            <h2 class="apiref-section-title">Proto import paths</h2>
            <input class="field field-md field-mono" placeholder="Found automatically" aria-label="Proto import paths" value={(source.protoPaths ?? []).join(', ')} disabled={vm.workspaceBlocked} onchange={event => vm.setApiSpecProtoPaths(source.id, apiSpecProtoPaths(event.currentTarget.value))} autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" />
            <p class="apiref-muted">Kurlo finds imports by itself. Set folders, separated by commas, only when it asks for them.</p>
          </section>
        {/if}
        <section class="apiref-section" aria-label="Specs">
          <h2 class="apiref-section-title">Specs</h2>
          {#if specs.length}
            <div class="apispec-table" role="table" aria-label="Specs">
              <div class="apispec-table-row apispec-table-head" role="row">
                <span role="columnheader">{source.git ? 'File' : 'Spec'}</span>
                <span role="columnheader">API</span>
                <span role="columnheader">{follow === 'branch' || !source.git ? 'Version' : 'Pinned'}</span>
                <span role="columnheader">Collection</span>
                <span role="columnheader">Status</span>
              </div>
              {#each specs as spec (spec.id)}
                {@const status = vm.apiSpecStatusOf(spec.id)}
                {@const linked = vm.collectionsForApiSpec(spec.id)}
                <div class="apispec-table-row" role="row">
                  <span role="cell"><button class="btn-link apiref-mono apispec-path" type="button" onclick={() => vm.openApiReference({ specId: spec.id })}>{#each (spec.path || spec.name).split('/') as part, index (index)}{#if index}/<wbr />{/if}{part}{/each}</button></span>
                  <span role="cell">{spec.name}{#if spec.kind}{' '}<span class="apiref-chip">{API_SPEC_KIND_LABELS[apiSpecKindOf(spec.kind)]}</span>{/if}</span>
                  <span role="cell">
                    {#if source.git && follow !== 'branch' && (versionLists[spec.id]?.length ?? 0) > 0}
                      <Select value={spec.version || status.version} options={(versionLists[spec.id] ?? []).map(item => ({ value: item.version, label: [apiSpecVersionText(spec, item.version) + (item.latest ? ' (newest)' : ''), item.note].filter(Boolean).join(' · ') }))} ariaLabel={`Pinned version of ${spec.name}`} size="sm" searchable floating disabled={vm.workspaceBlocked} onChange={value => vm.pinApiSpecVersion(spec.id, value)} />
                    {:else}
                      <span class="apiref-mono">{apiSpecVersionText(spec, spec.version || status.version) || '—'}</span>
                    {/if}
                  </span>
                  <span role="cell">
                    {#if linked.length}
                      {#each linked as collection (collection.id)}<button class="btn-link" type="button" onclick={() => collection.openapi?.spec === spec.id ? vm.openOpenApiSettings(collection.id) : vm.openCollectionSettings(collection.id)}>{collection.name}</button>{/each}
                    {:else if status.operations > 0 && status.callable}
                      <button class="btn-link" type="button" onclick={() => vm.createCollectionFromApiSpec(spec.id)} disabled={vm.workspaceBlocked}>Create collection</button>
                    {:else if status.operations >= 0}
                      <span class="apiref-muted">Reference only</span>
                    {/if}
                  </span>
                  <span role="cell" class="apispec-status" data-kind={statusKind(spec)}>{statusText(spec)}</span>
                </div>
              {/each}
            </div>
          {:else}
            <p class="apiref-muted">No specs from this source yet.</p>
          {/if}
        </section>
      </div>
      <aside class="apiref-aside" aria-label="Where this is stored">
        <div class="apiref-card">
          <div class="apiref-card-title">Saved in the workspace</div>
          <div class="apiref-example apispec-yaml" role="group" aria-label="YAML">
            {#each yamlPreview().split('\n') as line, index (index)}
              <div class="apispec-yaml-line" style={`--indent: ${line.length - line.trimStart().length}`}>{line.trimStart()}</div>
            {/each}
          </div>
          <p class="apiref-muted">Everyone who opens the workspace gets the same specs and pinned versions. Access is each person's own git setup: no keys or tokens are written here.</p>
        </div>
        {#if source.git}
          <div class="apiref-card">
            <div class="apiref-card-title"><MenuIcon name="lock" />Fetched, never pushed</div>
            <p class="apiref-muted">Kurlo keeps a partial copy in its own cache, not in the workspace folder, and reads only the spec files and the files they $ref.</p>
          </div>
        {/if}
      </aside>
    </div>
    </div>
  </div>
{:else}
  <EmptyState icon="docs" title="This source is gone" text="It was removed from the workspace." />
{/if}
