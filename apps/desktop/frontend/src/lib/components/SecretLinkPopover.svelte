<script lang="ts">
  import { tick, untrack } from 'svelte';
  import AddCloseIcon from './AddCloseIcon.svelte';
  import MenuIcon from './MenuIcon.svelte';
  import ProviderLogo from './ProviderLogo.svelte';
  import Select from './Select.svelte';
  import SecretBrowser from './SecretBrowser.svelte';
  import PassworkItemSearch from './PassworkItemSearch.svelte';
  import { trapFocus } from '../a11y';
  import { portal } from '../portal';
  import { revealSecretRef, testSecretRef } from '../secretProvidersBackend';
  import { passworkFieldKey, passworkFieldLabel, passworkFieldTitle, passworkItemName, secretLinkDraft, secretProviderTypeInfo, secretYamlScalar } from '../secretProviderTypes';
  import { passworkItemIdProblem } from '../secretProviderValidation';
  import { matchReferenceProvider, parseSecretReference } from '../secretReferenceParse';
  import { secretProviders } from '../stores/secretProviders.svelte';
  import { openAddSecretProvider, openSecretProviders } from '../secretProvidersNav';
  import type { SecretRef } from '../types/models';
  import type { SecretBrowseEntry, SecretRefTestResult } from '../wire';

  let {
    variableKey,
    current,
    workspaceId,
    onLink,
    onUnlink,
    onClose,
  }: {
    variableKey: string;
    current?: SecretRef;
    workspaceId: string;
    anchor?: DOMRect;
    onLink: (ref: SecretRef) => void;
    onUnlink: () => void;
    onClose: () => void;
  } = $props();

  const validProviders = $derived(secretProviders.workspaceId === workspaceId ? secretProviders.providers.filter(provider => provider.valid) : []);
  let providerId = $state('');
  let path = $state('');
  let explicitField = $state<string>();
  let version = $state('');
  let initialized = false;
  $effect(() => {
    if (initialized) return;
    initialized = true;
    providerId = current?.provider ?? validProviders[0]?.id ?? '';
    path = current?.path ?? '';
    explicitField = current?.field;
    version = current?.version ?? '';
  });
  $effect(() => {
    if (!providerId && validProviders[0]) providerId = validProviders[0].id;
  });

  const provider = $derived(validProviders.find(item => item.id === providerId));
  const info = $derived(secretProviderTypeInfo(provider?.type ?? ''));
  const passwork = $derived(info?.type === 'passwork');
  const pathProblem = $derived(passwork ? passworkItemIdProblem(path) : '');
  let itemMode = $state<'auto' | 'id' | 'search'>('auto');
  let selectedItem = $state<{ path: string; name: string }>();
  const canSearch = $derived(passwork && provider?.trusted && secretProviders.workspaceId === workspaceId);
  const searching = $derived(canSearch && (itemMode === 'search' || (itemMode === 'auto' && !path)));
  const itemName = $derived(canSearch && itemMode !== 'id' ? (selectedItem?.path === path ? selectedItem.name : passworkItemName(provider, path)) : '');
  const { field, ref } = $derived(secretLinkDraft({ provider: providerId, path, field: explicitField, version }, info));
  const validRef = $derived(Boolean(provider && !searching && ref.path && !pathProblem && (!info?.fieldRequired || ref.field)));
  const canBrowse = $derived(Boolean(info?.browse && provider?.trusted));
  let browsing = $state(false);
  let pathTouched = $state(false);
  const showPathProblem = $derived(Boolean(pathProblem && (path || pathTouched)));
  $effect(() => {
    providerId;
    browsing = false;
    pathTouched = false;
    if (!info) return;
    if (!info.versionHint) version = '';
    if (info.fieldDefault && !untrack(() => explicitField?.trim())) explicitField = undefined;
  });

  let recognized = $state('');

  function onPathPaste(event: ClipboardEvent) {
    const text = event.clipboardData?.getData('text/plain') ?? '';
    if (info?.type === 'passwork') {
      if (/[\r\n]/.test(text)) {
        event.preventDefault();
        path = text;
      }
      return;
    }
    const parsed = parseSecretReference(text);
    if (!parsed) return;
    event.preventDefault();
    const match = matchReferenceProvider(parsed, validProviders, providerId);
    if (!match) {
      path = text.trim();
      recognized = `This is a ${parsed.label}. Add a ${secretProviderTypeInfo(parsed.type)?.name ?? parsed.type} provider${parsed.host ? ` for ${parsed.host}` : parsed.region ? ` in ${parsed.region}` : ''} to use it.`;
      return;
    }
    providerId = match.id;
    path = parsed.path;
    if (parsed.field) explicitField = parsed.field;
    version = parsed.version ?? '';
    recognized = `${parsed.label} · ${match.id}`;
  }

  function pick(entry: SecretBrowseEntry) {
    path = entry.path ?? path;
    if (passwork) {
      selectedItem = { path, name: entry.name };
      itemMode = 'auto';
      void tick().then(() => document.getElementById('secret-link-field')?.focus());
    } else {
      explicitField = entry.field;
    }
    browsing = false;
  }

  async function enterId() {
    itemMode = 'id';
    pathTouched = false;
    await tick();
    document.getElementById('secret-link-path')?.focus();
  }

  function fieldLabel(name: string) {
    return passwork ? passworkFieldLabel(name, provider?.fieldLanguage) : name;
  }

  let typedField = $state<string>();

  function editField(event: Event) {
    const value = inputValue(event);
    typedField = value;
    explicitField = passwork ? passworkFieldKey(value, discoveredFields, provider?.fieldLanguage) : value;
  }

  let testing = $state(false);
  let result = $state<SecretRefTestResult | null>(null);
  let discoveredFields = $state<string[] | null>(null);
  const fieldChoices = $derived(discoveredFields ?? info?.fieldSuggestions ?? []);
  const visibleFieldChoices = $derived.by(() => {
    const query = field.trim().toLowerCase();
    if (!query || fieldChoices.some(name => name.toLowerCase() === query)) return fieldChoices;
    const matches = fieldChoices.filter(name => name.toLowerCase().includes(query) || fieldLabel(name).toLowerCase().includes(query));
    return matches.length ? matches : fieldChoices;
  });
  const fieldProblem = $derived(info?.fieldRequired && !ref.field ? 'Choose a Passwork field.' : '');
  const canLink = $derived(validRef && !testing && result?.ok !== false);
  const canTest = $derived(validRef && !testing && provider?.trusted && secretProviders.workspaceId === workspaceId);
  const providerSettings = $derived(JSON.stringify([provider?.config, provider?.trusted, provider?.savedCredentials]));
  let revealed = $state('');
  let revealError = $state('');
  let revealTimer: ReturnType<typeof setTimeout> | undefined;
  let testSequence = 0;
  let revealSequence = 0;

  $effect(() => {
    workspaceId; variableKey; secretProviders.workspaceId;
    providerSettings; providerId;
    itemMode = 'auto';
    selectedItem = undefined;
    typedField = undefined;
  });

  $effect(() => {
    workspaceId; variableKey; secretProviders.workspaceId;
    providerSettings;
    providerId; path; version;
    discoveredFields = null;
  });

  $effect(() => {
    workspaceId; variableKey; secretProviders.workspaceId;
    providerSettings;
    providerId; path; field; version; searching;
    result = null;
    testing = false;
    hideValue();
    return () => {
      testSequence++;
      testing = false;
      hideValue();
    };
  });

  function hideValue() {
    revealSequence++;
    revealed = '';
    revealError = '';
    if (revealTimer) clearTimeout(revealTimer);
    revealTimer = undefined;
  }

  function chooseField(name: string) {
    explicitField = name;
    typedField = undefined;
    result = null;
    testing = false;
    testSequence++;
    hideValue();
  }

  async function test() {
    if (!canTest) return;
    hideValue();
    const sequence = ++testSequence;
    const targetWorkspace = workspaceId;
    const targetRef = { ...ref };
    testing = true;
    try {
      const outcome = await testSecretRef(targetWorkspace, targetRef);
      if (sequence === testSequence) {
        result = outcome;
        if (passwork && outcome.itemName) {
          selectedItem = { path, name: outcome.itemName };
          itemMode = 'auto';
        }
        if (outcome.fields.length) discoveredFields = outcome.fields;
      }
    } catch (error) {
      if (sequence === testSequence) result = { ok: false, message: error instanceof Error ? error.message : String(error), length: 0, fields: [], durationMs: 0 };
    } finally {
      if (sequence === testSequence) testing = false;
    }
  }

  async function reveal() {
    if (!canTest || !result?.ok || document.hidden) return;
    hideValue();
    const sequence = revealSequence;
    const targetWorkspace = workspaceId;
    const targetRef = { ...ref };
    try {
      const outcome = await revealSecretRef(targetWorkspace, targetRef);
      if (sequence !== revealSequence || document.hidden) return;
      if (outcome.message) {
        revealError = outcome.message;
        return;
      }
      revealed = outcome.value;
      revealTimer = setTimeout(hideValue, 30_000);
    } catch (error) {
      if (sequence === revealSequence) revealError = error instanceof Error ? error.message : String(error);
    }
  }

  const yaml = $derived([
    `- key: ${secretYamlScalar(variableKey || 'variable')}`,
    '  secret: true',
    '  secretRef:',
    `    provider: ${secretYamlScalar(ref.provider || '…')}`,
    `    path: ${secretYamlScalar(pathProblem ? '…' : ref.path || '…')}`,
    ...(ref.field ? [`    field: ${secretYamlScalar(ref.field)}`] : []),
    ...(ref.version ? [`    version: ${secretYamlScalar(ref.version)}`] : []),
  ].join('\n'));

  let height = $state(0);

  function onKeydown(event: KeyboardEvent) {
    if (event.defaultPrevented || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    onClose();
  }

  function inputValue(event: Event) {
    return event.currentTarget instanceof HTMLInputElement ? event.currentTarget.value : '';
  }
</script>

<svelte:window onblur={hideValue} onkeydown={onKeydown} />
<svelte:document onvisibilitychange={() => { if (document.hidden) hideValue(); }} />

<div class="dialog-backdrop" role="presentation" use:portal onmousedown={(event) => event.target === event.currentTarget && onClose()}>
<div class="secret-popover" class:passwork bind:offsetHeight={height} role="dialog" aria-modal="true" aria-labelledby="secret-link-title"
  style="--popover-height: {height}px"
  tabindex="-1" use:trapFocus>
  <div class="secret-popover-head">
    <h3 id="secret-link-title">Link {variableKey || 'variable'}</h3>
    <button class="btn btn-ghost btn-icon btn-sm" type="button" onclick={onClose} aria-label="Close"><AddCloseIcon /></button>
  </div>
  {#if !validProviders.length}
    <div class="secret-popover-body">
      <p class="secret-popover-note">This workspace has no secret providers yet. Add Vault, 1Password, a cloud secret manager or environment variables first.</p>
    </div>
    <div class="secret-popover-foot">
      <span class="spacer"></span>
      <button class="btn btn-secondary btn-sm" type="button" onclick={onClose}>Cancel</button>
      <button class="btn btn-primary btn-sm" type="button" onclick={() => { onClose(); openAddSecretProvider(); }} data-autofocus=""><AddCloseIcon add /> Add provider</button>
    </div>
  {:else}
    <div class="secret-popover-body">
      <div class="secret-popover-field">
        <span>Provider</span>
        <div class="secret-provider-select">
          {#if provider}<ProviderLogo type={provider.type} size="sm" />{/if}
          <Select floating value={providerId} options={validProviders.map(item => ({ value: item.id, label: `${item.name || item.id} · ${secretProviderTypeInfo(item.type)?.short ?? item.type}` }))} ariaLabel="Secret provider" onChange={value => { providerId = value; recognized = ''; }} />
        </div>
        {#if provider && !provider.trusted}
          <small>Not trusted on this device yet. <button class="btn-link" type="button" onclick={() => { onClose(); openSecretProviders(provider.id); secretProviders.trustPromptId = provider.id; }}>Review</button></small>
        {/if}
      </div>
      {#if searching}
        {#key JSON.stringify([workspaceId, providerId, providerSettings])}
          <PassworkItemSearch {workspaceId} {providerId} onPick={pick} onCancel={enterId} />
        {/key}
      {:else if itemName}
        <div class="secret-popover-field">
          <span>Item</span>
          <div class="secret-path-row">
            <div class="passwork-selected"><MenuIcon name="key" /><strong>{itemName}</strong></div>
            <button type="button" class="btn btn-secondary btn-sm" onclick={() => (itemMode = 'search')}>Change</button>
          </div>
          <div class="passwork-item-head">
            <small class="passwork-id">{path}</small>
            <button class="btn-link" type="button" onclick={enterId}>Edit ID</button>
          </div>
        </div>
      {:else}
        <div class="secret-popover-field">
          <label for="secret-link-path">{info?.pathLabel ?? 'Path'}</label>
          <div class="secret-path-row">
            <input id="secret-link-path" class="field field-mono" value={path} placeholder={info?.pathPlaceholder ?? ''} oninput={(event) => { path = inputValue(event); recognized = ''; }} onpaste={onPathPaste} onblur={() => (pathTouched = true)} aria-invalid={showPathProblem} aria-describedby="secret-link-path-hint" autocomplete="off" spellcheck="false" autocorrect="off" autocapitalize="none" data-autofocus="" />
            {#if canSearch}
              <button class="btn btn-secondary btn-sm" type="button" onclick={() => (itemMode = 'search')}>Find by name</button>
            {:else if info?.browse}
              <button class="btn btn-secondary btn-sm" type="button" onclick={() => (browsing = !browsing)} disabled={!canBrowse} aria-expanded={browsing} aria-label="Browse the secrets of this provider"><MenuIcon name="folder" />Browse</button>
            {/if}
          </div>
          {#if browsing && provider}
            <SecretBrowser {workspaceId} providerId={provider.id} providerName={provider.name || provider.id} onPick={pick} />
          {/if}
          <small id="secret-link-path-hint" class:secret-recognized={Boolean(recognized)} class:secret-path-error={showPathProblem} role={showPathProblem ? 'alert' : recognized ? 'status' : undefined}>{showPathProblem ? pathProblem : recognized || info?.pathHint}</small>
        </div>
      {/if}
      <div class:secret-popover-pair={Boolean(info?.versionHint)}>
        <div class="secret-popover-field">
          <label for="secret-link-field">Field</label>
          <input id="secret-link-field" class="field field-mono" value={typedField ?? fieldLabel(field)} required={info?.fieldRequired} aria-invalid={Boolean(fieldProblem)} aria-describedby={fieldProblem ? 'secret-link-field-error' : undefined} placeholder={info?.fieldHint ?? 'Field'} oninput={editField} onblur={() => (typedField = undefined)} autocomplete="off" spellcheck="false" autocorrect="off" autocapitalize="none" />
          {#if fieldProblem}<small id="secret-link-field-error" class="secret-path-error" role="alert">{fieldProblem}</small>{/if}
        </div>
        {#if info?.versionHint}
          <label class="secret-popover-field">
            <span>{info.versionLabel ?? 'Version'}</span>
            <input class="field field-mono" value={version} placeholder={info.versionPlaceholder ?? 'Latest'} oninput={(event) => (version = inputValue(event))} autocomplete="off" spellcheck="false" autocorrect="off" autocapitalize="none" />
          </label>
        {/if}
      </div>
      {#if visibleFieldChoices.length}
        <div class="secret-field-choices" role="group" aria-label="Suggested fields">
          {#each visibleFieldChoices as name (name)}
            <button type="button" class="btn btn-secondary btn-sm" aria-pressed={field === name} onclick={() => chooseField(name)}>{passwork ? passworkFieldTitle(name, provider?.fieldLanguage) : name}</button>
          {/each}
        </div>
      {/if}
      {#if result}
        <div class="secret-popover-result" class:ok={result.ok} class:error={!result.ok} class:checking={testing} aria-busy={testing} role="status">
          <MenuIcon name={result.ok ? 'shield' : 'warning'} />
          <span>
            {#if result.ok}
              {`Fetched just now · ${result.length} ${result.length === 1 ? 'character' : 'characters'}`}
            {:else}
              {result.message}
            {/if}
          </span>
          {#if result.ok}
            {#if revealed}
              <button class="btn btn-ghost btn-sm" type="button" onclick={hideValue}><MenuIcon name="eye" />Hide</button>
            {:else}
              <button class="btn btn-ghost btn-sm" type="button" onclick={reveal} disabled={testing}><MenuIcon name="eye" />Reveal</button>
            {/if}
          {/if}
        </div>
        {#if revealed}
          <div class="secret-popover-result"><span class="secret-popover-reveal">{revealed}</span><small>hides in 30 s</small></div>
        {:else if revealError}
          <div class="secret-popover-result error"><span>{revealError}</span></div>
        {/if}
      {/if}
      <pre class="secret-popover-yaml" aria-label="Saved in the environment file">{yaml}</pre>
      <p class="secret-popover-note">Only the reference is saved. A value typed on this device is removed when you link, and the environment is saved right away.</p>
    </div>
    <div class="secret-popover-foot">
      {#if current}
        <button class="btn btn-ghost btn-sm secret-danger" type="button" onclick={onUnlink}><MenuIcon name="unlink" />Unlink</button>
      {/if}
      <span class="spacer"></span>
      <button class="btn btn-secondary btn-sm" type="button" onclick={test} disabled={!canTest} aria-busy={testing}><MenuIcon name="refresh" />{testing ? 'Testing…' : 'Test'}</button>
      <button class="btn btn-secondary btn-sm" type="button" onclick={onClose}>Cancel</button>
      <button class="btn btn-primary btn-sm" type="button" onclick={() => onLink(ref)} disabled={!canLink}><MenuIcon name="link" />{current ? 'Update' : 'Link'}</button>
    </div>
  {/if}
</div>
</div>
