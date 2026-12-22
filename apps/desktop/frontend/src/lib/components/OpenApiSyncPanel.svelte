<script lang="ts">
  import SettingRow from './SettingRow.svelte';
  import Switch from './Switch.svelte';
  import AddCloseIcon from './AddCloseIcon.svelte';
  import BirdSpinner from './BirdSpinner.svelte';
  import { vm } from '../stores/app.svelte';
  import FilePathField from './FilePathField.svelte';
  import { useClock } from '../clock.svelte';
  import { relativeTime } from '../collectionRuns';
  import { DEFAULT_OPENAPI_SYNC_INTERVAL, OPENAPI_SYNC_INTERVALS, openApiIntervalLabel, openApiSourceIsUrl } from '../openapiSource';
  import { guardTrailing, removeRow, restoreRows } from '../utils';
  import type { Collection, KVRow } from '../types/models';
  import Select from './Select.svelte';

  let { collection, workspaceBlocked = false }: { collection: Collection; workspaceBlocked?: boolean } = $props();

  const now = useClock();
  const intervalOptions = OPENAPI_SYNC_INTERVALS.map(minutes => ({ value: String(minutes), label: openApiIntervalLabel(minutes) }));

  let loadedFor = $state('');
  let source = $state('');
  let interval = $state(String(DEFAULT_OPENAPI_SYNC_INTERVAL));
  let skipTls = $state(false);
  let headers = $state<KVRow[]>([]);
  let busy = $state(false);
  let linkSpecId = $state('');

  const linkedSpec = $derived(collection.openapi?.spec ? vm.apiSpecById(collection.openapi.spec, collection.workspaceId) : undefined);
  const linkedSource = $derived(linkedSpec ? vm.apiSpecSourceById(linkedSpec.source, collection.workspaceId) : undefined);
  const workspaceSpecs = $derived((vm.workspaceApiSpecs(collection.workspaceId)?.specs ?? []).filter(spec => !spec.kind));

  $effect(() => {
    const key = `${collection.id}\u001f${JSON.stringify(collection.openapi ?? null)}`;
    if (key === loadedFor) return;
    loadedFor = key;
    source = collection.openapi?.source ?? '';
    interval = String(collection.openapi?.intervalMinutes ?? DEFAULT_OPENAPI_SYNC_INTERVAL);
    skipTls = collection.openapi?.skipTlsVerification ?? false;
    headers = restoreRows(collection.openapi?.headers ?? []);
  });

  const connected = $derived(Boolean(collection.openapi));
  const status = $derived(vm.openApiStatus(collection.id));
  const isUrl = $derived(openApiSourceIsUrl(source));
  const draft = $derived({
    source: source.trim(),
    intervalMinutes: Number(interval),
    skipTlsVerification: isUrl && skipTls,
    headers: isUrl ? headers.filter(row => row.key.trim() || row.value.trim()) : [],
    ...(collection.openapi?.ignored?.length ? { ignored: collection.openapi.ignored } : {}),
  });
  const dirty = $derived(connected && JSON.stringify({
    source: collection.openapi?.source ?? '',
    intervalMinutes: collection.openapi?.intervalMinutes ?? DEFAULT_OPENAPI_SYNC_INTERVAL,
    skipTlsVerification: collection.openapi?.skipTlsVerification ?? false,
    headers: (collection.openapi?.headers ?? []).map(row => [row.key, row.value, row.enabled]),
  }) !== JSON.stringify({ ...draft, ignored: undefined, headers: draft.headers.map(row => [row.key, row.value, row.enabled]) }));

  const statusLabel = $derived.by(() => {
    switch (status.state) {
      case 'in-sync': return 'In sync';
      case 'updates': return status.summary;
      case 'skipped': return `${status.summary} (skipped)`;
      case 'error': return 'Check failed';
      default: return connected ? 'Not checked yet' : '';
    }
  });
  const checkedLabel = $derived(status.checkedAt ? `Checked ${relativeTime(status.checkedAt, now())}` : '');

  async function run(task: () => Promise<unknown>) {
    if (busy) return;
    busy = true;
    try {
      await task();
    } finally {
      busy = false;
    }
  }


  function connect() {
    if (!draft.source) return;
    void run(() => vm.connectOpenApiSource(collection.id, draft));
  }

  function save() {
    void run(() => vm.saveOpenApiSource(collection.id, draft));
  }
</script>

<div class="settings-section openapi-sync-section">
  {#if connected}
    <div class="openapi-sync-status" data-state={status.state} role="status">
      <span class="openapi-sync-dot" aria-hidden="true"></span>
      <span class="openapi-sync-status-text">
        <strong>{#if status.state === 'checking'}<BirdSpinner label="Checking the spec" />{:else}{statusLabel}{/if}</strong>
        {#if status.state === 'error'}<span class="openapi-sync-error">{status.message}</span>{:else if checkedLabel}<span>{checkedLabel}</span>{/if}
      </span>
      <span class="openapi-sync-actions">
        <button class="btn btn-secondary" type="button" disabled={busy || workspaceBlocked || status.state === 'checking'} onclick={() => run(() => vm.reviewOpenApiChanges(collection.id))}>{status.state === 'updates' || status.state === 'skipped' ? 'Review changes' : 'Check now'}</button>
        <button class="btn btn-ghost" type="button" disabled={busy || workspaceBlocked} onclick={() => run(() => vm.disconnectOpenApiSource(collection.id))}>Disconnect</button>
      </span>
    </div>
  {:else}
    <div class="openapi-sync-intro">
      <strong>Keep this collection in sync with an OpenAPI spec</strong>
      <span>Kurlo checks the spec for new, changed and removed endpoints and shows them before anything changes. Your scripts, tests and settings are never touched. No limits on how often you sync.</span>
    </div>
  {/if}

  {#if collection.openapi?.spec}
  <div class="settings-list">
    <SettingRow title="Spec" element="div" className="openapi-linked-spec">
      {#snippet description()}
        {#if linkedSpec}
          {linkedSpec.name}{linkedSource ? ` · ${linkedSource.name}` : ''}{linkedSpec.path ? ` · ${linkedSpec.path}` : ''}{linkedSpec.version ? ` · pinned ${linkedSpec.version}` : ''}. The version is chosen on the spec, for every collection that uses it.
        {:else}
          The spec <code>{collection.openapi?.spec}</code> is no longer in this workspace.
        {/if}
      {/snippet}
      {#if linkedSpec}
        <span class="openapi-linked-actions">
          <button class="btn btn-secondary" type="button" onclick={() => vm.openApiReference({ specId: linkedSpec?.id, collectionId: collection.id })}>Open reference</button>
          {#if linkedSource}<button class="btn btn-ghost" type="button" onclick={() => linkedSource && vm.openApiSpecSource(linkedSource.id)}>{linkedSource.name}</button>{/if}
        </span>
      {/if}
    </SettingRow>
  </div>
  {:else}
  {#if !connected && workspaceSpecs.length}
    <div class="settings-list">
      <SettingRow title="Workspace spec" description="Link a spec listed under Specs. Its version is pinned on the spec." element="div">
        <span class="openapi-linked-actions">
          <Select value={linkSpecId} options={workspaceSpecs.map(spec => ({ value: spec.id, label: spec.path ? `${spec.name} · ${spec.path}` : spec.name }))} className="setting-select" ariaLabel="Workspace spec" onChange={value => (linkSpecId = value)} />
          <button class="btn btn-secondary" type="button" disabled={!linkSpecId || busy || workspaceBlocked} onclick={() => run(() => vm.connectCollectionToApiSpec(collection.id, linkSpecId))}>Link</button>
        </span>
      </SettingRow>
    </div>
  {/if}
  <div class="settings-list">
    <SettingRow title="Spec source" element="div" className="openapi-source-setting">
      {#snippet description()}A URL, or a file path relative to the workspace folder. <code>&#123;&#123;variables&#125;&#125;</code> work.{/snippet}
      <FilePathField
        bind:value={source}
        allowUrl
        ariaLabel="Spec source"
        dialogTitle="Choose an OpenAPI spec file"
        placeholder="https://api.example.com/openapi.json"
        suggestions={vm.variableSuggestions}
      />
    </SettingRow>
    <SettingRow title="Check for updates" description="While Kurlo is open. A minimized window checks when you come back." element="div">
      <Select bind:value={interval} options={intervalOptions} className="setting-select" />
    </SettingRow>
    {#if isUrl}
      <SettingRow title="Skip TLS certificate check" description="For self-signed or internal certificates. Only use it for a server you trust.">
        <Switch bind:checked={skipTls} />
      </SettingRow>
      <SettingRow title="Request headers" element="div" className="openapi-headers-setting">
        {#snippet description()}Sent when Kurlo downloads the spec, for example <code>Authorization: Bearer &#123;&#123;specToken&#125;&#125;</code>.{/snippet}
        <div class="kv-table openapi-headers" style="--kw: 11rem; --vw: 14rem">
          {#each headers as row, i (row.id)}
            <div class="kv-row openapi-header-row">
              <input type="checkbox" class="check" bind:checked={row.enabled} aria-label="Send header" disabled={!row.key && !row.value} />
              <input class="field field-bare kv-input" bind:value={row.key} placeholder="Header" spellcheck="false" oninput={() => guardTrailing(headers, i)} autocomplete="off" autocorrect="off" autocapitalize="none" />
              <input class="field field-bare kv-input" bind:value={row.value} placeholder="Value" spellcheck="false" autocomplete="off" oninput={() => guardTrailing(headers, i)} autocorrect="off" autocapitalize="none" />
              <button class="btn btn-ghost btn-icon btn-sm kv-del" type="button" onclick={() => removeRow(headers, i)} aria-label="Remove header"><AddCloseIcon /></button>
            </div>
          {/each}
        </div>
      </SettingRow>
    {/if}
  </div>

  {/if}

  <div class="openapi-sync-foot">
    {#if connected && collection.openapi?.spec}
      <span class="openapi-sync-hint">The spec from the last sync is kept in <code>openapi/spec.json</code> next to <code>collection.yml</code>. Commit it with the collection so teammates see the same changes.</span>
    {:else if connected}
      <span class="openapi-sync-hint">The spec from the last sync is kept in <code>openapi/spec.json</code> next to <code>collection.yml</code>. Commit it with the collection so teammates see the same changes.</span>
      <button class="btn btn-primary" type="button" disabled={!dirty || !draft.source || busy || workspaceBlocked} onclick={save}>Save</button>
    {:else}
      <span class="openapi-sync-hint">Requests are matched to spec operations by method and path.</span>
      <button class="btn btn-primary" type="button" disabled={!draft.source || busy || workspaceBlocked} onclick={connect}>{busy ? 'Connecting…' : 'Connect'}</button>
    {/if}
  </div>
</div>
