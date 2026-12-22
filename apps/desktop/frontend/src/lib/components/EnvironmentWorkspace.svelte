<script lang="ts">
  import { revealPostmanField } from '../postmanReport';
  import { selectName } from '../selectName';
  import { untrack } from 'svelte';
  import BulkEditToggle from './BulkEditToggle.svelte';
  import BulkEditPanel from './BulkEditPanel.svelte';
  import SaveActions from './SaveActions.svelte';
  import PageHeader from './PageHeader.svelte';
  import ShowMore from './ShowMore.svelte';
  import EmptyState from './EmptyState.svelte';
  import { NAME_MAX_LENGTH, shortName } from '../constants';
  import AddCloseIcon from './AddCloseIcon.svelte';
  import MenuIcon from './MenuIcon.svelte';
  import EnvironmentMatrix from './EnvironmentMatrix.svelte';
  import EnvironmentTableHeader from './EnvironmentTableHeader.svelte';
  import { environmentColumnTemplate, readEnvironmentWidths, writeEnvironmentWidths } from '../environmentColumnWidths';
  import Select from './Select.svelte';
  import { effectiveEnvironmentRows, environmentChain, environmentParentCandidates, parentEnvironment, protectingAncestor } from '../environmentInheritance';
  import { rowHasContent } from '../utils';
  import type { Environment, EnvironmentColor, KVRow } from '../types/models';
  import { ENVIRONMENT_COLORS, environmentColorVar } from '../environmentColors';
  import SecretRefChip from './SecretRefChip.svelte';
  import SecretLinkPopover from './SecretLinkPopover.svelte';
  import { linkedSecretRef } from '../linkedSecrets';
  import { ensureSecretProvidersChecked, loadSecretProviders, secretProviders } from '../stores/secretProviders.svelte';
  import { secretProviderState } from '../secretProviderTypes';
  import type { SecretRef, SecretSource } from '../types/models';
  import SecretSourcesSection from './SecretSourcesSection.svelte';

  let {
    activeEnvironment,
    importKey,
    activeEnvironmentId,
    autosave,
    environmentSaveState,
    createEnvironment,
    renameEnvironment,
    setEnvironmentProtected = () => {},
    setEnvironmentConfirmSend = () => {},
    setEnvironmentSandbox = () => {},
    setEnvironmentSecretSources = () => {},
    setEnvironmentColor = () => {},
    setEnvironmentParent = () => {},
    deleteEnvironment,
    saveEnvironment,
    discardEnvironment = () => {},
    updateEnvironmentRow,
    replaceEnvironmentRows = () => {},
    removeEnvironmentRow,
    importEnvFromFile,
    exportEnvironment,
    environments = [],
    environmentView = 'single',
    setEnvironmentView = () => {},
    openEnvironment = () => {},
    setMatrixValue = () => {},
    unsetMatrixValue = () => {},
    setVariableSecret = () => {},
    renameVariable = () => '',
    addVariable = () => {},
    removeVariable = () => {},
  }: {
    activeEnvironment: Environment | undefined;
    importKey?: string;
    activeEnvironmentId: string;
    autosave: boolean;
    environmentSaveState: 'idle' | 'dirty' | 'saving' | 'saved';
    createEnvironment: () => void;
    renameEnvironment: (environmentId: string, name: string) => void | Promise<void>;
    setEnvironmentConfirmSend?: (environmentId: string, confirmSend: boolean) => void;
    setEnvironmentProtected?: (environmentId: string, isProtected: boolean) => void;
    setEnvironmentSandbox?: (environmentId: string, sandbox: boolean) => void;
    setEnvironmentSecretSources?: (environmentId: string, sources: SecretSource[]) => void | Promise<unknown>;
    setEnvironmentColor?: (environmentId: string, color: EnvironmentColor | '') => void;
    setEnvironmentParent?: (environmentId: string, parentId: string) => void;
    deleteEnvironment: (environmentId: string) => void;
    saveEnvironment: () => void;
    discardEnvironment?: () => void;
    updateEnvironmentRow: (environmentId: string, index: number, patch: Partial<KVRow>) => void;
    replaceEnvironmentRows?: (environmentId: string, rows: KVRow[]) => void;
    removeEnvironmentRow: (environmentId: string, index: number) => void;
    importEnvFromFile: (environmentId: string) => void;
    exportEnvironment: (environmentId: string) => void;
    environments?: Environment[];
    environmentView?: 'single' | 'matrix';
    setEnvironmentView?: (view: 'single' | 'matrix') => void;
    openEnvironment?: (environmentId: string) => void;
    setMatrixValue?: (environmentId: string, key: string, value: string) => void;
    unsetMatrixValue?: (environmentId: string, key: string) => void;
    setVariableSecret?: (key: string, secret: boolean) => void;
    renameVariable?: (from: string, to: string) => string;
    addVariable?: () => void;
    removeVariable?: (key: string) => void;
  } = $props();

  const ENVIRONMENT_PICK_LIMIT = 6;
  let showMatrix = $derived(environmentView === 'matrix' && environments.length > 1);
  let activeName = $derived(environments.find(environment => environment.id === activeEnvironmentId)?.name ?? '');
  let workspaceVariableCount = $derived(new Set(environments.flatMap(environment => environment.values.map(row => row.key.trim()).filter(Boolean))).size);

  let nameInput = $state<HTMLInputElement>();
  let nameDraft = $state('');
  let nameEnvironmentId = $state('');
  let nameEditing = $state(false);

  $effect(() => {
    const id = activeEnvironment?.id ?? '';
    const name = activeEnvironment?.name ?? '';
    if (id !== nameEnvironmentId) {
      nameEnvironmentId = id;
      nameEditing = false;
      nameDraft = name;
    } else if (!nameEditing) nameDraft = name;
  });

  function focusName() {
    nameInput?.focus();
    selectName(nameInput);
  }

  function commitName() {
    if (!nameEditing) return;
    const id = nameEnvironmentId;
    const name = nameDraft.trim();
    nameEditing = false;
    if (id && name) void renameEnvironment(id, name);
    else nameDraft = activeEnvironment?.name ?? '';
  }

  function onNameKeydown(event: KeyboardEvent) {
    if (event.key === 'F2') {
      event.preventDefault();
      event.stopPropagation();
      focusName();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      event.stopPropagation();
      commitName();
      nameInput?.blur();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      nameEditing = false;
      nameDraft = activeEnvironment?.name ?? '';
      nameInput?.blur();
    }
  }

  let moreMenuOpen = $state(false);
  let moreMenuRoot = $state<HTMLDivElement>();
  let moreMenuButton = $state<HTMLButtonElement>();
  let variableCount = $derived((activeEnvironment?.values ?? []).filter(row => row.key.trim()).length);
  let parent = $derived(activeEnvironment ? parentEnvironment(environments, activeEnvironment) : undefined);
  let confirmingParent = $derived(activeEnvironment ? environmentChain(environments, activeEnvironment.id).slice(1).find(environment => environment.confirmSend) : undefined);
  let protectedBy = $derived(activeEnvironment ? protectingAncestor(environments, activeEnvironment.id) : undefined);
  let parentOptions = $derived(activeEnvironment
    ? [{ value: '', label: 'Nothing' }, ...environmentParentCandidates(environments, activeEnvironment).map(environment => ({ value: environment.id, label: environment.name, color: environmentColorVar(environment) }))]
    : []);
  let inheritedRows = $derived.by(() => {
    if (!activeEnvironment || !parent) return [];
    const own = new Set(activeEnvironment.values.filter(row => row.enabled && row.key.trim()).map(row => row.key.trim()));
    return [...effectiveEnvironmentRows(environments, activeEnvironment.id).entries()]
      .filter(([key, item]) => !own.has(key) && item.sourceId !== activeEnvironment.id)
      .map(([key, item]) => ({ key, ...item }));
  });
  let revealedInherited = $state<Set<string>>(new Set());

  function toggleInheritedReveal(key: string) {
    revealedInherited = revealedInherited.has(key)
      ? new Set([...revealedInherited].filter(item => item !== key))
      : new Set([...revealedInherited, key]);
  }

  function closeMoreMenuOnFocusOut(event: FocusEvent) {
    const current = event.currentTarget;
    const next = event.relatedTarget;
    if (!(current instanceof HTMLElement)) return;
    if (!(next instanceof Node) || !current.contains(next)) moreMenuOpen = false;
  }

  function closeMoreMenuOnOutsidePointer(event: PointerEvent) {
    if (moreMenuOpen && event.target instanceof Node && !moreMenuRoot?.contains(event.target)) moreMenuOpen = false;
  }

  function closeMoreMenuOnEscape(event: KeyboardEvent) {
    if (!moreMenuOpen || event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    moreMenuOpen = false;
    moreMenuButton?.focus();
  }

  function runMenuAction(action: () => void) {
    moreMenuOpen = false;
    action();
  }

  const ENVIRONMENT_ROW_STEP = 100;
  let valueLimit = $state(ENVIRONMENT_ROW_STEP);
  let bulkValues = $state(false);
  const tableWorkspaceId = $derived(activeEnvironment?.workspaceId ?? '');
  let columnWidths = $derived(readEnvironmentWidths(tableWorkspaceId));

  function resizeColumns(widths: number[] | null, save: boolean) {
    columnWidths = widths;
    if (save) writeEnvironmentWidths(tableWorkspaceId, widths);
  }

  let previousRowCount = 0;
  let previousRowKey = '';
  const activeEnvironmentKey = $derived(activeEnvironment?.id ?? '');
  let pagedEnvironmentRows = $derived.by(() => {
    const values = activeEnvironment?.values ?? [];
    const last = values.at(-1);
    const trailing = last && !rowHasContent(last) ? last : null;
    return { values, data: trailing ? values.slice(0, -1) : values, trailing };
  });
  const importIndex = $derived.by(() => {
    if (!importKey) return -1;
    const { data, trailing } = pagedEnvironmentRows;
    const index = data.findIndex(row => row.key.trim() === importKey);
    return index >= 0 ? index : trailing ? data.length : -1;
  });
  let visibleEnvironmentRows = $derived.by(() => {
    const { values, data, trailing } = pagedEnvironmentRows;
    const rows = data.slice(0, valueLimit).map((row, index) => ({ row, index }));
    if (trailing && valueLimit >= data.length) rows.push({ row: trailing, index: values.length - 1 });
    return rows;
  });

  $effect(() => {
    activeEnvironmentKey;
    tableWorkspaceId;
    environmentView;
    moreMenuOpen = false;
    linkTarget = null;
    revealedInherited = new Set();
    bulkValues = false;
  });

  $effect.pre(() => {
    const key = `${activeEnvironmentKey}:${environmentView}`;
    const count = pagedEnvironmentRows.data.length;
    untrack(() => {
      if (key !== previousRowKey) valueLimit = ENVIRONMENT_ROW_STEP;
      else if (count === previousRowCount + 1 && previousRowCount <= valueLimit) valueLimit = Math.max(valueLimit, count);
    });
    if (importIndex >= 0) untrack(() => { valueLimit = Math.max(valueLimit, importIndex + 1); });
    previousRowKey = key;
    previousRowCount = count;
  });


  let linkTarget = $state<{ environmentId: string; rowId: number; index: number; anchor: DOMRect } | null>(null);
  const linkEnvironment = $derived(linkTarget ? environments.find(env => env.id === linkTarget?.environmentId) : undefined);
  const linkRow = $derived(linkTarget && linkEnvironment ? linkEnvironment.values[linkTarget.index] : undefined);

  let labelsWorkspace = '';
  $effect(() => {
    const workspaceId = activeEnvironment?.workspaceId ?? environments[0]?.workspaceId ?? '';
    const linked = environments.some(env => (env.values ?? []).some(row => linkedSecretRef(row)));
    if (!workspaceId || !linked) return;
    untrack(() => {
      const reload = labelsWorkspace !== workspaceId && secretProviders.providers.some(provider => provider.type === 'passwork');
      labelsWorkspace = workspaceId;
      void ensureSecretProvidersChecked(workspaceId, reload);
    });
  });

  function openLink(event: MouseEvent, index: number, rowId: number, environmentId = activeEnvironment?.id ?? '') {
    const target = event.currentTarget;
    if (!(target instanceof HTMLElement) || !environmentId) return;
    const workspaceId = environments.find(env => env.id === environmentId)?.workspaceId ?? activeEnvironment?.workspaceId ?? '';
    if (workspaceId) void loadSecretProviders(workspaceId);
    linkTarget = { environmentId, rowId, index, anchor: target.getBoundingClientRect() };
  }

  function openMatrixLink(environmentId: string, index: number, event: MouseEvent) {
    const env = environments.find(item => item.id === environmentId);
    const row = env?.values[index];
    if (!row) return;
    openLink(event, index, row.id, environmentId);
  }

  function linkVariable(ref: SecretRef) {
    if (!linkTarget || !linkEnvironment) return;
    const workspaceId = linkEnvironment.workspaceId;
    updateEnvironmentRow(linkTarget.environmentId, linkTarget.index, { secretRef: ref, secret: true, value: '' });
    linkTarget = null;
    void Promise.resolve(saveEnvironment()).then(() => loadSecretProviders(workspaceId));
  }

  function unlinkVariable() {
    if (!linkTarget || !linkEnvironment) return;
    const workspaceId = linkEnvironment.workspaceId;
    updateEnvironmentRow(linkTarget.environmentId, linkTarget.index, { secretRef: undefined, value: '' });
    linkTarget = null;
    void Promise.resolve(saveEnvironment()).then(() => loadSecretProviders(workspaceId));
  }

  function chipTone(ref: SecretRef): 'ok' | 'error' | 'untrusted' | 'loading' {
    const provider = secretProviders.providers.find(item => item.id === ref.provider);
    if (!provider) return secretProviders.loaded ? 'error' : 'loading';
    const state = secretProviderState(provider, secretProviders.statuses[provider.id]);
    if (state === 'untrusted') return 'untrusted';
    if (state === 'checking') return 'loading';
    if (state === 'signin' || state === 'nocli' || state === 'error' || state === 'invalid') return 'error';
    return 'ok';
  }

  function inputValue(event: Event): string {
    const target = event.currentTarget;
    return target instanceof HTMLInputElement ? target.value : '';
  }

  function inputChecked(event: Event): boolean {
    const target = event.currentTarget;
    return target instanceof HTMLInputElement ? target.checked : false;
  }
</script>

<svelte:document onpointerdowncapture={closeMoreMenuOnOutsidePointer} onkeydowncapture={closeMoreMenuOnEscape} />

<section class="environment-workspace" class:matrix={showMatrix}>
  {#snippet viewSwitch()}
    {#if environments.length > 1}
      <div class="segmented env-view-switch" role="radiogroup" aria-label="Environment view">
        <button class="segmented-item" type="button" role="radio" aria-checked={showMatrix} class:active={showMatrix} onclick={() => setEnvironmentView('matrix')}>Matrix</button>
        <button class="segmented-item" type="button" role="radio" aria-checked={!showMatrix} class:active={!showMatrix} onclick={() => setEnvironmentView('single')}>Single</button>
      </div>
    {/if}
  {/snippet}
  {#if showMatrix}
    <PageHeader title="Variables" className="environment-page-head">
      {#snippet subtitle()}
        {workspaceVariableCount} {workspaceVariableCount === 1 ? 'variable' : 'variables'} across {environments.length} environments{activeName ? ` · ${shortName(activeName)} is in use` : ''}
        {#if environmentSaveState !== 'idle'}
          <span class="env-save-indicator" class:saved={environmentSaveState === 'saved'} class:dirty={environmentSaveState === 'dirty'}> · {environmentSaveState === 'saving' ? 'Saving…' : environmentSaveState === 'dirty' ? 'Unsaved changes' : 'Saved'}</span>
        {/if}
      {/snippet}
      {#snippet actions()}
        {@render viewSwitch()}
        {#if !autosave}
          <SaveActions saveDirty={environmentSaveState === 'dirty'} canRevert={environmentSaveState === 'dirty'} disabled={environmentSaveState === 'saving'} onSave={saveEnvironment} onRevert={discardEnvironment} />
        {/if}
        <button class="btn btn-primary" type="button" onclick={addVariable}><AddCloseIcon add /> Variable</button>
      {/snippet}
    </PageHeader>
    <EnvironmentMatrix
      {environments}
      {activeEnvironmentId}
      onSetValue={setMatrixValue}
      onUnsetValue={unsetMatrixValue}
      onSetSecret={setVariableSecret}
      onRename={renameVariable}
      onRemove={removeVariable}
      onOpenEnvironment={(id) => { openEnvironment(id); setEnvironmentView('single'); }}
      {chipTone}
      onEditLink={openMatrixLink}
    />
  {:else if activeEnvironment}
    <PageHeader titleLabel={activeEnvironment.name} className="environment-page-head page-header-editable">
      {#snippet title()}
        {#if activeEnvironment.color}<span class="env-color-dot env-title-color" style:--env-color={environmentColorVar(activeEnvironment)} aria-hidden="true"></span>{/if}
        <span class="env-name-fit" data-value={nameDraft}>
          <input class="request-title-input env-name" size="1" maxlength={NAME_MAX_LENGTH} bind:this={nameInput} bind:value={nameDraft} aria-label="Environment name" spellcheck="false" onfocus={() => { nameEditing = true; }} onblur={commitName} onkeydown={onNameKeydown} autocomplete="off" autocorrect="off" autocapitalize="none" />
        </span>
        {#if activeEnvironment.protected}
          <span class="env-protected"><MenuIcon name="lock" />Protected</span>
        {:else if protectedBy}
          <span class="env-protected"><MenuIcon name="lock" />Protected through {shortName(protectedBy.name)}</span>
        {:else if activeEnvironment.sandbox}
          <span class="env-protected env-sandbox"><MenuIcon name="play" />Sandbox</span>
        {/if}
        {#if activeEnvironment.confirmSend || confirmingParent}
          <span class="env-protected env-confirms"><MenuIcon name="shield" />Asks before sending</span>
        {/if}
      {/snippet}
      {#snippet subtitle()}
        {variableCount} {variableCount === 1 ? 'variable' : 'variables'}{#if parent}{` · ${inheritedRows.length} inherited from ${shortName(parent.name)}`}{/if} · use them in requests as {'{{variableName}}'}
        {#if environmentSaveState !== 'idle'}
          <span class="env-save-indicator" class:saved={environmentSaveState === 'saved'} class:dirty={environmentSaveState === 'dirty'}> · {environmentSaveState === 'saving' ? 'Saving…' : environmentSaveState === 'dirty' ? 'Unsaved changes' : 'Saved'}</span>
        {/if}
      {/snippet}
      {#snippet actions()}
        {@render viewSwitch()}
        {#if !autosave}
          <SaveActions saveDirty={environmentSaveState === 'dirty'} canRevert={environmentSaveState === 'dirty'} disabled={environmentSaveState === 'saving'} onSave={saveEnvironment} onRevert={discardEnvironment} />
        {/if}
        <div class="env-more" bind:this={moreMenuRoot} onfocusout={closeMoreMenuOnFocusOut}>
          <button class="btn btn-ghost btn-icon env-more-btn" bind:this={moreMenuButton} type="button" aria-label="More environment actions" aria-haspopup="menu" aria-expanded={moreMenuOpen} onclick={() => (moreMenuOpen = !moreMenuOpen)}>•••</button>
          {#if moreMenuOpen}
            <div class="menu request-menu env-more-menu" role="menu">
              <button class="menu-item" type="button" role="menuitem" onclick={() => runMenuAction(focusName)}><MenuIcon name="rename" />Rename</button>
              <button class="menu-item" type="button" role="menuitemcheckbox" aria-checked={Boolean(activeEnvironment.protected || protectedBy)} disabled={Boolean(protectedBy && !activeEnvironment.protected)} onclick={() => runMenuAction(() => setEnvironmentProtected(activeEnvironment.id, !activeEnvironment.protected))}><MenuIcon name="lock" />{activeEnvironment.protected ? 'Unprotect from AI agents' : 'Protect from AI agents'}</button>
              <button class="menu-item" type="button" role="menuitemcheckbox" aria-checked={Boolean(activeEnvironment.sandbox)} disabled={Boolean(activeEnvironment.protected || protectedBy)} onclick={() => runMenuAction(() => setEnvironmentSandbox(activeEnvironment.id, !activeEnvironment.sandbox))}><MenuIcon name="play" />{activeEnvironment.sandbox ? 'Stop treating as a sandbox' : 'Sandbox for the agent'}</button>
              <button class="menu-item" type="button" role="menuitemcheckbox" aria-checked={Boolean(activeEnvironment.confirmSend || confirmingParent)} disabled={Boolean(confirmingParent && !activeEnvironment.confirmSend)} onclick={() => runMenuAction(() => setEnvironmentConfirmSend(activeEnvironment.id, !activeEnvironment.confirmSend))}><MenuIcon name="shield" />{activeEnvironment.confirmSend ? 'Stop asking before sending' : 'Ask before sending changes'}</button>
              <div class="menu-separator" role="separator"></div>
              <div class="menu-label">Color</div>
              <div class="env-color-swatches" role="group" aria-label="Environment color">
                <button class="env-color-swatch env-color-swatch-none" type="button" role="menuitemradio" aria-checked={!activeEnvironment.color} aria-label="No color" onclick={() => runMenuAction(() => setEnvironmentColor(activeEnvironment.id, ''))}></button>
                {#each ENVIRONMENT_COLORS as color (color.value)}
                  <button class="env-color-swatch" type="button" role="menuitemradio" aria-checked={activeEnvironment.color === color.value} aria-label={color.label} style:--env-color={color.cssVar} onclick={() => runMenuAction(() => setEnvironmentColor(activeEnvironment.id, color.value))}></button>
                {/each}
              </div>
              <div class="menu-separator" role="separator"></div>
              <button class="menu-item" type="button" role="menuitem" onclick={() => runMenuAction(() => importEnvFromFile(activeEnvironment.id))}><MenuIcon name="import" />Import .env</button>
              <button class="menu-item" type="button" role="menuitem" onclick={() => runMenuAction(() => exportEnvironment(activeEnvironment.id))}><MenuIcon name="export" />Export…</button>
              <div class="menu-separator" role="separator"></div>
              <button class="menu-item danger" type="button" role="menuitem" onclick={() => runMenuAction(() => deleteEnvironment(activeEnvironment.id))}><MenuIcon name="trash" />Delete</button>
            </div>
          {/if}
        </div>
      {/snippet}
    </PageHeader>
    {#if parentOptions.length > 1}
      <div class="env-parent">
        <span class="env-parent-label">Inherits from</span>
        <Select value={activeEnvironment.parentId ?? ''} options={parentOptions} className="env-parent-select" searchable={parentOptions.length > 8} searchPlaceholder="Filter environments…" ariaLabel="Inherits from" onChange={value => setEnvironmentParent(activeEnvironment.id, value)} />
        <span class="env-parent-hint">{parent ? `Variables not set here come from ${shortName(parent.name)}.` : 'Pick an environment to take the variables this one does not set.'}</span>
      </div>
    {/if}
    <div class="env-table-tools">
      {#if columnWidths && !bulkValues}
        <button type="button" class="btn btn-ghost btn-xs" onclick={() => resizeColumns(null, true)}>Reset column widths</button>
      {/if}
      <BulkEditToggle bind:active={bulkValues} />
    </div>
    {#if bulkValues}
      <BulkEditPanel rows={activeEnvironment.values} hideSecrets apply={(next) => replaceEnvironmentRows(activeEnvironment.id, next)} />
    {:else}
    <div class="environment-editor-card" style:--env-columns={environmentColumnTemplate(columnWidths)}>
      <EnvironmentTableHeader onResize={resizeColumns} />
      {#each visibleEnvironmentRows as item (item.row.id)}
        {@const row = item.row}
        {@const i = item.index}
        {@const linkedRef = linkedSecretRef(row)}
        <div class="kv-row env-kv-row" use:revealPostmanField={i === importIndex} data-testid="environment-variable-row" class:inactive-row={!row.enabled && (row.key || row.value || row.description)}>
          <input type="checkbox" class="check" checked={row.enabled} onchange={(event) => updateEnvironmentRow(activeEnvironment.id, i, { enabled: inputChecked(event) })} aria-label="Enable variable" disabled={!row.key && !row.value} />
          <input class="field field-bare kv-input" value={row.key} placeholder="Add variable" aria-label="Environment variable key" oninput={(event) => updateEnvironmentRow(activeEnvironment.id, i, { key: inputValue(event) })} spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="none" />
          {#if linkedRef}
            <span class="env-type-linked"><MenuIcon name="key" />Linked</span>
            <span class="secret-link-cell">
              <SecretRefChip workspaceId={activeEnvironment.workspaceId} secretRef={linkedRef} tone={chipTone(linkedRef)} onclick={(event) => openLink(event, i, row.id)} />
            </span>
          {:else}
            <button
              class="env-type-toggle"
              class:secret={row.secret}
              type="button"
              onclick={() => updateEnvironmentRow(activeEnvironment.id, i, { secret: !row.secret })}
              disabled={!row.key && !row.value}
            >
              {row.secret ? 'Secret' : 'Default'}
            </button>
            <span class="secret-link-cell">
              <input class="field field-bare kv-input" type={row.secret ? 'password' : 'text'} value={row.value} placeholder="Value" aria-label="Environment variable value" oninput={(event) => updateEnvironmentRow(activeEnvironment.id, i, { value: inputValue(event) })} spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="none" />
              {#if row.key.trim()}
                <button class="btn btn-ghost btn-icon btn-sm secret-link-button" type="button" aria-label={`Link ${row.key} to a secret manager`} title="Link to secret manager" aria-haspopup="dialog" aria-expanded={linkTarget?.rowId === row.id} onclick={(event) => openLink(event, i, row.id)}><MenuIcon name="link" /></button>
              {/if}
            </span>
          {/if}
          <input class="field field-bare kv-input kv-desc" value={row.description} placeholder="Description" aria-label="Environment variable description" oninput={(event) => updateEnvironmentRow(activeEnvironment.id, i, { description: inputValue(event) })} autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck={false} />
          <button class="btn btn-ghost btn-icon btn-sm kv-del" type="button" onclick={() => removeEnvironmentRow(activeEnvironment.id, i)} aria-label="Remove variable"><AddCloseIcon /></button>
        </div>
      {/each}
      <ShowMore className="environment-show-more" shown={Math.min(valueLimit, pagedEnvironmentRows.data.length)} total={pagedEnvironmentRows.data.length} step={ENVIRONMENT_ROW_STEP} onmore={() => (valueLimit += ENVIRONMENT_ROW_STEP)} onall={() => (valueLimit = pagedEnvironmentRows.data.length)} />
      {#if inheritedRows.length}
        <div class="env-inherited-head">Inherited</div>
        {#each inheritedRows as item (item.key)}
          {@const inheritedRef = linkedSecretRef(item.row)}
          <div class="kv-row env-kv-row env-inherited-row" data-testid="environment-inherited-row">
            <span></span>
            <span class="env-inherited-key">{item.key}</span>
            {#if inheritedRef}
              <span class="env-type-toggle secret linked"><MenuIcon name="key" />Linked</span>
              <span class="secret-link-cell">
                <SecretRefChip workspaceId={activeEnvironment.workspaceId} secretRef={inheritedRef} tone={chipTone(inheritedRef)} />
              </span>
            {:else if item.row.secret}
              <button class="env-type-toggle secret" type="button" onclick={() => toggleInheritedReveal(item.key)}>Secret</button>
              <span class="env-inherited-value">{!revealedInherited.has(item.key) ? '••••••••' : item.row.value || 'empty'}</span>
            {:else}
              <span class="env-inherited-type">Default</span>
              <span class="env-inherited-value">{item.row.value || 'empty'}</span>
            {/if}
            <span class="env-inherited-source">
              <span>from {item.sourceName}</span>
              <button class="btn btn-ghost btn-sm" type="button" aria-label={`Override ${item.key} in ${activeEnvironment.name}`} onclick={() => setMatrixValue(activeEnvironment.id, item.key, item.row.value)}>Override</button>
            </span>
            <span></span>
          </div>
        {/each}
      {/if}
    </div>
    {/if}
    <SecretSourcesSection environment={activeEnvironment} {environments} onChange={sources => setEnvironmentSecretSources(activeEnvironment.id, sources)} />
  {:else if environments.length}
    <EmptyState icon="bird" title="No environment in use" text="Requests go out without variables. Pick an environment to edit its variables and send requests with it." className="environment-none-state" testId="environment-none-state">
      {#each environments.slice(0, ENVIRONMENT_PICK_LIMIT) as environment (environment.id)}
        <button class="btn btn-secondary" type="button" onclick={() => openEnvironment(environment.id)}>
          {#if environment.color}<span class="env-color-dot" style:--env-color={environmentColorVar(environment)} aria-hidden="true"></span>{/if}
          {shortName(environment.name)}
        </button>
      {/each}
      {#if environments.length > 1}
        <button class="btn btn-ghost" type="button" onclick={() => setEnvironmentView('matrix')}>Compare all in matrix</button>
      {/if}
    </EmptyState>
  {:else}
    <EmptyState icon="bird" title="No environments yet" text="Create one to reuse variables in URLs, headers, params, auth, and bodies." className="environment-none-state" testId="environment-empty-state">
      <button class="btn btn-primary" type="button" onclick={createEnvironment}><AddCloseIcon add /> Create environment</button>
    </EmptyState>
  {/if}
  {#if linkTarget && linkRow && linkEnvironment}
    <SecretLinkPopover
      variableKey={linkRow.key}
      current={linkedSecretRef(linkRow)}
      workspaceId={linkEnvironment.workspaceId}
      anchor={linkTarget.anchor}
      onLink={linkVariable}
      onUnlink={unlinkVariable}
      onClose={() => (linkTarget = null)}
    />
  {/if}
</section>

<style>
  .env-name-fit {
    display: inline-grid;
    flex: 0 1 auto;
    min-width: 0;
    margin-left: calc(var(--space-1-5) * -1);
  }
  .env-name-fit::after {
    content: attr(data-value) ' ';
    grid-area: 1 / 1;
    height: 0;
    padding: 0 var(--space-1-5);
    border: 1px solid transparent;
    overflow: hidden;
    visibility: hidden;
    white-space: pre;
  }
  .env-name-fit .env-name {
    grid-area: 1 / 1;
    width: 100%;
    min-width: 4rem;
    max-width: none;
    height: 2rem;
    font-size: inherit;
    font-weight: inherit;
    letter-spacing: inherit;
  }
  :global(.environment-page-head .env-protected) {
    flex-shrink: 0;
  }
</style>
