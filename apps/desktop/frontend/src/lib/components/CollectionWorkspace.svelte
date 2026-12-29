<script lang="ts">
  import EmptyState from './EmptyState.svelte';
  import { overflowFade } from '../overflowFade';
  import { selectName } from '../selectName';
  import KvTable from './KvTable.svelte';
  import PageHeader from './PageHeader.svelte';
  import BulkEditToggle from './BulkEditToggle.svelte';
  import BulkEditPanel from './BulkEditPanel.svelte';
  import SettingRow from './SettingRow.svelte';
  import Switch from './Switch.svelte';
  import { networkStore } from '../stores/network.svelte';
  import { sslVerificationNote } from '../network';
  import { environmentColorVar } from '../environmentColors';
  import { DEFAULT_AUTOSAVE_DELAY_MS } from '../autosaveDelay';
  import SaveActions from './SaveActions.svelte';
  import { useClock } from '../clock.svelte';
  const now = useClock();
  import { tabListKeyboard } from '../a11y';
  import { AUTH_OPTIONS, COLLECTION_AUTH_OPTIONS, JWT_ALGORITHM_OPTIONS, OAUTH1_SIGNATURE_OPTIONS, NAME_MAX_LENGTH, shortName } from '../constants';
  import { HEADER_PICKER_NAMES, getHeaderValues } from '../headers';
  import { collectionSettingsFingerprint, emptyCollectionDefaults, emptyFolderDefaults, folderDefaultsFingerprint, folderDefaultsFor, inheritedAuthSource, normalizeCollectionDefaults, onlyOAuth2TokensChanged, rebaseOAuth2Tokens } from '../collectionDefaults';
  import { activeCount, cloneRowsForStore, guardTrailing, jwtAlgorithmUsesSecret, removeRow, restoreRows, scriptLineCount } from '../utils';
  import { collectionUnsavedDrafts } from '../workspaceViewState';
  import type { AuthState, Collection, CollectionDefaults, Environment, FolderDefaults, JwtAlgorithm, KVRow, OAuth1AddTo, OAuth1SignatureMethod, OAuth2FormFields, RequestSettings } from '../types/models';
  import { defaultPinnedEnvironmentId, normalizeCollectionEnvironmentPins } from '../collectionEnvironments';
  import type { VariableSuggestion } from '../variables';
  import CodeEditor from '../CodeEditor.svelte';
  import ScriptEditor from './ScriptEditor.svelte';
  import BeautifyButton from './BeautifyButton.svelte';
  import { FormatFlash } from '../formatFlash.svelte';
  import Select from './Select.svelte';
  import AddCloseIcon from './AddCloseIcon.svelte';
  import SearchPicker from './SearchPicker.svelte';
  import VariableInput from './VariableInput.svelte';
  import FilePathField from './FilePathField.svelte';
  import SecretInput from './SecretInput.svelte';
  import SchemaRegistrySetting from './SchemaRegistrySetting.svelte';
  import CollapsibleMarkdown from './CollapsibleMarkdown.svelte';
  import OAuth2Auth from './OAuth2Auth.svelte';
  import OpenApiSyncPanel from './OpenApiSyncPanel.svelte';
  import { vm } from '../stores/app.svelte';
  import { authWithOAuth2Result } from '../stores/features/auth';
  import CollectionIcon from './CollectionIcon.svelte';
  import { collectionIcons } from '../collectionIcons.svelte';
  import { markdownSizeLabel, markdownTooLongToPreview } from '../markdown';
  import MenuIcon from './MenuIcon.svelte';
  import { onDestroy, tick } from 'svelte';
  import { relativeTime, type CollectionRunTally } from '../collectionRuns';

  type CollectionSettingsTab = 'overview' | 'headers' | 'vars' | 'auth' | 'script' | 'tests' | 'proxy' | 'openapi';
  type CollectionSettingsPatch = Pick<Collection, 'name' | 'description' | 'defaults' | 'environmentIds' | 'defaultEnvironmentId'> & { baseFingerprint?: string };
  type AutosaveDraft =
    | { kind: 'collection'; collectionId: string; patch: CollectionSettingsPatch }
    | { kind: 'folder'; collectionId: string; folder: FolderDefaults; baseFingerprint: string };

  const HTTP_VERSION_OPTIONS = [
    { value: 'auto', label: 'Auto' },
    { value: '1.1', label: 'HTTP/1.1' },
    { value: '2', label: 'HTTP/2 preferred' },
  ];




  let {
    collection,
    environments = [],
    requestCount = 0,
    lastRun = null,
    onOpenRunner,
    collectionSettingsTab = $bindable<CollectionSettingsTab>('overview'),
    autosave = false,
    autosaveDelayMs = DEFAULT_AUTOSAVE_DELAY_MS,
    saveState = 'idle',
    workspaceBlocked = false,
    variableSuggestions = [],
    onSave,
    onReset,
    onCreateRequest,
    folderPath = [],
    folderRequestCount = 0,
    onSaveFolder = () => false,
    onResetFolder = () => false,
    onCreateRequestInFolder = () => {},
    onBuildDocs,
    onExport = () => {},
    onDelete = () => {},
  }: {
    collection: Collection | undefined;
    environments?: Environment[];
    requestCount?: number;
    lastRun?: (CollectionRunTally & { finishedAt: number }) | null;
    onOpenRunner: (collectionId: string) => void;
    collectionSettingsTab: CollectionSettingsTab;
    autosave?: boolean;
    autosaveDelayMs?: number;
    saveState?: 'idle' | 'saving' | 'saved';
    workspaceBlocked?: boolean;
    variableSuggestions?: VariableSuggestion[];
    onSave: (collectionId: string, patch: CollectionSettingsPatch) => boolean | void | Promise<boolean | void>;
    onReset: (collectionId: string) => boolean | Promise<boolean>;
    onCreateRequest: (collectionId: string) => void | Promise<void>;
    folderPath?: string[];
    folderRequestCount?: number;
    onSaveFolder?: (collectionId: string, folder: FolderDefaults, baseFingerprint?: string) => boolean | Promise<boolean>;
    onResetFolder?: (collectionId: string, folderPath: string[]) => boolean | Promise<boolean>;
    onCreateRequestInFolder?: (collectionId: string, folderPath: string[]) => void | Promise<void>;
    onBuildDocs: (collectionId: string) => void;
    onExport?: (collectionId: string) => void | Promise<void>;
    onDelete?: (collectionId: string) => void | Promise<void>;
  } = $props();

  const FOLDER_AUTH_OPTIONS = [
    { value: 'inherit' as const, label: 'Inherit from parent' },
    ...COLLECTION_AUTH_OPTIONS,
  ];

  const isFolder = $derived(folderPath.length > 0);
  const folderName = $derived(folderPath.at(-1) ?? '');
  const authOptions = $derived(isFolder ? FOLDER_AUTH_OPTIONS : COLLECTION_AUTH_OPTIONS);
  const parentAuthSource = $derived.by(() => {
    if (!collection || !isFolder) return '';
    const source = inheritedAuthSource(collection, folderPath.slice(0, -1));
    if (source.kind === 'folder') return `the ${source.folder.path.at(-1)} folder (${AUTH_OPTIONS.find(option => option.value === source.folder.auth.type)?.label ?? source.folder.auth.type})`;
    const type = collection.defaults.auth.type;
    return type === 'none' ? 'the collection, which sets no auth' : `the collection (${AUTH_OPTIONS.find(option => option.value === type)?.label ?? type})`;
  });
  let folderId = $state('');
  let settingsScriptEditor: { format: () => boolean } | undefined = $state();
  const scriptFormatFlash = new FormatFlash();

  function settingsKey(target: Collection | undefined): string {
    return target ? `${target.id}\u001f${folderPath.join('\u001f')}` : '';
  }

  function incomingFingerprint(target: Collection): string {
    return isFolder ? folderDefaultsFingerprint(folderDefaultsFor(target, folderPath)) : collectionSettingsFingerprint(target);
  }

  $effect(() => {
    if (isFolder && (collectionSettingsTab === 'overview' || collectionSettingsTab === 'vars' || collectionSettingsTab === 'proxy' || collectionSettingsTab === 'openapi')) {
      collectionSettingsTab = 'headers';
    }
  });

  let loadedCollectionId = $state('');
  let loadedFingerprint = $state('');
  let externalUpdate = $state(false);
  let name = $state('');
  let description = $state('');
  let headers = $state<KVRow[]>([]);
  let variables = $state<KVRow[]>([]);
  let bulkHeaders = $state(false);
  let bulkVars = $state(false);
  let auth = $state<AuthState>(emptyCollectionDefaults().auth);
  let preRequestScriptJs = $state('');
  let testScriptJs = $state('');
  let settings = $state<RequestSettings>(emptyCollectionDefaults().settings);
  let pinnedEnvironmentIds = $state<string[]>([]);
  let defaultEnvironmentId = $state('');
  const pinnedEnvironmentCount = $derived(environments.filter(environment => pinnedEnvironmentIds.includes(environment.id)).length);
  const effectiveDefaultEnvironmentId = $derived(defaultPinnedEnvironmentId({ environmentIds: pinnedEnvironmentIds, defaultEnvironmentId }, environments));
  const pinnedEnvironments = $derived(environments.filter(environment => pinnedEnvironmentIds.includes(environment.id)));
  const unpinnedEnvironmentOptions = $derived(environments.filter(environment => !pinnedEnvironmentIds.includes(environment.id)).map(environment => {
    const count = (environment.values ?? []).filter(row => row.key?.trim()).length;
    return { value: environment.id, label: environment.name, hint: `${count} ${count === 1 ? 'variable' : 'variables'}`, color: environmentColorVar(environment) };
  }));

  let savingInFlight = $state(false);
  let autosaveTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingAutosave: AutosaveDraft | null = null;

  const draftDirty = $derived(Boolean(collection) && draftFingerprint() !== loadedFingerprint);

  $effect(() => {
    if (!collection) return;
    const incoming = incomingFingerprint(collection);
    if (settingsKey(collection) !== loadedCollectionId) {
      if (autosave) void flushAutosave();
      else saveUnsavedDraft();
      loadCollection(collection);
      return;
    }


    if (savingInFlight) return;
    if (incoming !== loadedFingerprint) {
      if (draftFingerprint() === loadedFingerprint) {
        loadCollection(collection);
      } else if (onlyOAuth2TokensChanged(loadedFingerprint, incoming)) {
        auth = rebaseOAuth2Tokens(auth, loadedFingerprint, incoming);
        loadedFingerprint = incoming;
      } else {
        externalUpdate = true;
      }
    }
  });

  $effect(() => {
    if (!autosave || workspaceBlocked || externalUpdate) {
      pendingAutosave = null;
      return;
    }
    if (!collection) return;
    if (savingInFlight) return;

    if (draftFingerprint() === loadedFingerprint) {
      pendingAutosave = null;
      return;
    }
    pendingAutosave = captureAutosaveDraft();
    if (autosaveTimer) clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => {
      autosaveTimer = null;
      pendingAutosave = null;
      void save();
    }, autosaveDelayMs);
    return () => {
      if (autosaveTimer) {
        clearTimeout(autosaveTimer);
        autosaveTimer = null;
      }
    };
  });

  let destroyed = false;
  const oauth2OwnerId = $derived(`defaults:${settingsKey(collection)}`);
  const oauth2Busy = $derived(vm.oauth2Loading && vm.oauth2RequestId === oauth2OwnerId);
  const oauth2Prompt = $derived(vm.oauth2RequestId === oauth2OwnerId ? vm.oauth2DevicePrompt : null);

  async function requestOAuth2Token(refresh: boolean) {
    if (!collection || workspaceBlocked) return;
    const key = settingsKey(collection);
    const collectionId = collection.id;
    const path = [...folderPath];
    const { enableSSLVerification } = isFolder ? normalizeCollectionDefaults(collection.defaults).settings : settings;
    const result = await vm.requestDefaultsOAuth2Token({ ownerId: oauth2OwnerId, collectionId, auth: { ...auth }, verifySsl: enableSSLVerification, refresh });
    if (!result) return;
    if (!destroyed && loadedCollectionId === key) {
      if (auth.type === 'oauth2') auth = authWithOAuth2Result(auth, result);
      return;
    }
    const draft = collectionUnsavedDrafts.get(key);
    if (draft?.auth.type === 'oauth2') draft.auth = authWithOAuth2Result(draft.auth, result);
    else vm.storeDefaultsOAuth2Token(collectionId, path, result);
  }

  onDestroy(() => {
    destroyed = true;
    if (autosave) void flushAutosave();
    else saveUnsavedDraft();
  });

  function saveUnsavedDraft() {
    if (!loadedCollectionId) return;
    if (draftFingerprint() === loadedFingerprint) {
      collectionUnsavedDrafts.delete(loadedCollectionId);
      return;
    }
    collectionUnsavedDrafts.set(loadedCollectionId, {
      baseFingerprint: loadedFingerprint,
      name,
      description,
      headers: headers.map(row => ({ ...row })),
      variables: variables.map(row => ({ ...row })),
      auth: { ...auth },
      preRequestScriptJs,
      testScriptJs,
      settings: { ...settings },
      pinnedEnvironmentIds: [...pinnedEnvironmentIds],
      defaultEnvironmentId,
    });
  }

  function loadCollection(next: Collection) {
    loadedCollectionId = settingsKey(next);
    loadedFingerprint = incomingFingerprint(next);
    externalUpdate = false;
    const savedDraft = !autosave ? collectionUnsavedDrafts.get(loadedCollectionId) : undefined;
    if (savedDraft && (savedDraft.baseFingerprint === loadedFingerprint || onlyOAuth2TokensChanged(savedDraft.baseFingerprint, loadedFingerprint))) {
      if (isFolder) folderId = (folderDefaultsFor(next, folderPath) ?? emptyFolderDefaults(folderPath)).id;
      name = savedDraft.name;
      description = savedDraft.description;
      headers = savedDraft.headers.map(row => ({ ...row }));
      variables = savedDraft.variables.map(row => ({ ...row }));
      auth = rebaseOAuth2Tokens({ ...savedDraft.auth }, savedDraft.baseFingerprint, loadedFingerprint);
      preRequestScriptJs = savedDraft.preRequestScriptJs;
      testScriptJs = savedDraft.testScriptJs;
      settings = { ...savedDraft.settings };
      pinnedEnvironmentIds = [...savedDraft.pinnedEnvironmentIds];
      defaultEnvironmentId = savedDraft.defaultEnvironmentId;
      return;
    }
    collectionUnsavedDrafts.delete(loadedCollectionId);
    if (isFolder) {
      const folder = folderDefaultsFor(next, folderPath) ?? emptyFolderDefaults(folderPath);
      folderId = folder.id;
      name = next.name;
      description = next.description ?? '';
      headers = restoreRows(folder.headers);
      variables = [];
      auth = { ...folder.auth };
      preRequestScriptJs = folder.preRequestScriptJs;
      testScriptJs = folder.testScriptJs;
      return;
    }
    const defaults = normalizeCollectionDefaults(next.defaults);
    name = next.name;
    description = next.description ?? '';
    headers = restoreRows(defaults.headers);
    variables = restoreRows(defaults.variables);
    auth = { ...defaults.auth };
    preRequestScriptJs = defaults.preRequestScriptJs;
    testScriptJs = defaults.testScriptJs;
    settings = { ...defaults.settings };
    const pins = normalizeCollectionEnvironmentPins(next);
    pinnedEnvironmentIds = [...(pins.environmentIds ?? [])];
    defaultEnvironmentId = pins.defaultEnvironmentId ?? '';
  }

  function togglePinnedEnvironment(environmentId: string, pinned: boolean) {
    pinnedEnvironmentIds = pinned
      ? [...pinnedEnvironmentIds.filter(id => id !== environmentId), environmentId]
      : pinnedEnvironmentIds.filter(id => id !== environmentId);
    if (!pinned && defaultEnvironmentId === environmentId) defaultEnvironmentId = '';
  }

  function pinEnvironment(environmentId: string) {
    if (environmentId) togglePinnedEnvironment(environmentId, true);
  }

  function draftPins() {
    return normalizeCollectionEnvironmentPins({ environmentIds: pinnedEnvironmentIds, defaultEnvironmentId });
  }

  function inputValue(event: Event): string {
    const target = event.currentTarget;
    return target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement ? target.value : '';
  }

  function inputNumber(event: Event): number {
    const target = event.currentTarget;
    return target instanceof HTMLInputElement ? Number(target.value) : 0;
  }

  function setCollectionCertField(field: 'clientCertPath' | 'clientKeyPath', value: string) {
    settings[field] = value;
    if (field === 'clientCertPath' && !value) {
      settings.clientKeyPath = '';
      settings.clientKeyPassword = '';
    }
  }

  function draftDefaults(): CollectionDefaults {
    return normalizeCollectionDefaults({
      headers: cloneRowsForStore(headers),
      variables: cloneRowsForStore(variables),
      auth,
      preRequestScriptJs,
      testScriptJs,
      settings,
    });
  }

  function draftFolder(): FolderDefaults {
    return {
      id: folderId || emptyFolderDefaults(folderPath).id,
      path: [...folderPath],
      headers: cloneRowsForStore(headers),
      auth: { ...auth },
      preRequestScriptJs,
      testScriptJs,
    };
  }

  function savedDescription(): string {
    return description.trim() ? description : '';
  }

  function captureAutosaveDraft(): AutosaveDraft | null {
    if (!collection) return null;
    if (isFolder) {
      return { kind: 'folder', collectionId: collection.id, folder: draftFolder(), baseFingerprint: loadedFingerprint };
    }
    const pins = draftPins();
    return {
      kind: 'collection',
      collectionId: collection.id,
      patch: {
        name,
        description: savedDescription(),
        defaults: draftDefaults(),
        environmentIds: pins.environmentIds ?? [],
        defaultEnvironmentId: pins.defaultEnvironmentId ?? '',
        baseFingerprint: loadedFingerprint,
      },
    };
  }

  async function flushAutosave() {
    const draft = pendingAutosave;
    pendingAutosave = null;
    if (autosaveTimer) {
      clearTimeout(autosaveTimer);
      autosaveTimer = null;
    }
    if (!draft) return;
    if (draft.kind === 'folder') await onSaveFolder(draft.collectionId, draft.folder, draft.baseFingerprint);
    else await onSave(draft.collectionId, draft.patch);
  }

  function draftFingerprint(): string {
    if (isFolder) return folderDefaultsFingerprint(draftFolder());
    return collectionSettingsFingerprint({
      name,
      description: savedDescription(),
      defaults: draftDefaults(),
      ...draftPins(),
    });
  }

  export async function save() {
    if (!collection || !draftDirty || workspaceBlocked || savingInFlight) return;
    pendingAutosave = null;
    if (autosaveTimer) {
      clearTimeout(autosaveTimer);
      autosaveTimer = null;
    }
    const baseFingerprint = loadedFingerprint;
    savingInFlight = true;
    try {
      if (isFolder) {
        const folder = draftFolder();
        folderId = folder.id;
        const didSaveFolder = await onSaveFolder(collection.id, folder, baseFingerprint);
        if (!didSaveFolder) return;
        loadedFingerprint = incomingFingerprint(collection);
        collectionUnsavedDrafts.delete(loadedCollectionId);
        externalUpdate = false;
        return;
      }
      const pins = draftPins();
      const didSave = await onSave(collection.id, {
        name,
        description: savedDescription(),
        defaults: draftDefaults(),
        environmentIds: pins.environmentIds ?? [],
        defaultEnvironmentId: pins.defaultEnvironmentId ?? '',
        baseFingerprint,
      });
      if (didSave === false) return;


      loadedFingerprint = collectionSettingsFingerprint(collection);
      collectionUnsavedDrafts.delete(loadedCollectionId);
      externalUpdate = false;
    } finally {
      savingInFlight = false;
    }
  }

  let renaming = $state(false);
  let nameDraft = $state('');
  let nameInput = $state<HTMLInputElement>();
  let editingDocs = $state(false);
  let docsInput = $state<HTMLTextAreaElement>();
  let docsCollectionId = $state('');
  let moreMenuOpen = $state(false);
  let moreMenuRoot = $state<HTMLElement | null>(null);
  let moreMenuButton = $state<HTMLButtonElement | null>(null);

  $effect(() => {
    const id = loadedCollectionId;
    if (id === docsCollectionId) return;
    docsCollectionId = id;
    editingDocs = false;
    renaming = false;
    moreMenuOpen = false;
    bulkHeaders = false;
    bulkVars = false;
  });

  async function startRename() {
    if (workspaceBlocked || isFolder) return;
    nameDraft = name;
    renaming = true;
    await tick();
    selectName(nameInput);
  }

  function finishRename(commit: boolean) {
    if (!renaming) return;
    renaming = false;
    const next = nameDraft.trim();
    if (!commit || !next || next === name) return;
    name = next;
    void save();
  }

  function onNameKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault();
      finishRename(true);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      finishRename(false);
    }
  }

  async function editDocs() {
    editingDocs = true;
    await tick();
    docsInput?.focus();
  }

  function onDocsKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      editingDocs = false;
    }
  }

  function runMenuAction(action: () => unknown) {
    moreMenuOpen = false;
    void action();
  }

  function closeMoreMenuOnFocusOut(event: FocusEvent) {
    const current = event.currentTarget;
    const next = event.relatedTarget;
    if (!(current instanceof HTMLElement) || next === null) return;
    if (next instanceof Node && current.contains(next)) return;
    moreMenuOpen = false;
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

  function plural(count: number, word: string): string {
    return `${count} ${word}${count === 1 ? '' : 's'}`;
  }

  const changedSettingsCount = $derived.by(() => {
    const base = emptyCollectionDefaults().settings as Record<string, unknown>;
    const current = settings as Record<string, unknown>;
    return Object.keys(base).filter(key => JSON.stringify(current[key] ?? null) !== JSON.stringify(base[key] ?? null)).length;
  });

  const defaultRows = $derived.by((): Array<{ tab: CollectionSettingsTab; label: string; value: string; set: boolean }> => {
    const headerCount = activeCount(headers);
    const variableCount = activeCount(variables);
    const preLines = scriptLineCount(preRequestScriptJs);
    const testLines = scriptLineCount(testScriptJs);
    const authSet = auth.type !== 'none' && auth.type !== 'inherit';
    return [
      { tab: 'headers', label: 'Headers', value: headerCount ? plural(headerCount, 'header') : 'None', set: headerCount > 0 },
      { tab: 'vars', label: 'Variables', value: variableCount ? plural(variableCount, 'variable') : 'None', set: variableCount > 0 },
      { tab: 'auth', label: 'Auth', value: authSet ? (AUTH_OPTIONS.find(option => option.value === auth.type)?.label ?? auth.type) : 'None', set: authSet },
      { tab: 'script', label: 'Pre-request script', value: preLines ? plural(preLines, 'line') : 'None', set: preLines > 0 },
      { tab: 'tests', label: 'Tests', value: testLines ? plural(testLines, 'line') : 'None', set: testLines > 0 },
      { tab: 'proxy', label: 'Proxy and settings', value: settings.proxyUrl?.trim() ? `Proxy ${settings.proxyUrl.trim()}` : changedSettingsCount ? `${plural(changedSettingsCount, 'setting')} changed` : 'Defaults', set: Boolean(settings.proxyUrl?.trim()) || changedSettingsCount > 0 },
    ];
  });

  async function reset() {
    if (!collection || savingInFlight) return;
    savingInFlight = true;
    try {
      if (isFolder) {
        const didResetFolder = await onResetFolder(collection.id, folderPath);
        if (!didResetFolder) return;
        const empty = emptyFolderDefaults(folderPath);
        folderId = empty.id;
        headers = restoreRows([]);
        auth = { ...empty.auth };
        preRequestScriptJs = '';
        testScriptJs = '';
        loadedFingerprint = incomingFingerprint(collection);
        externalUpdate = false;
        return;
      }
      const didReset = await onReset(collection.id);
      if (!didReset) return;
      const defaults = emptyCollectionDefaults();
      headers = restoreRows(defaults.headers);
      variables = restoreRows(defaults.variables);
      auth = { ...defaults.auth };
      preRequestScriptJs = '';
      testScriptJs = '';
      settings = { ...defaults.settings };
      loadedFingerprint = collectionSettingsFingerprint(collection);
      externalUpdate = false;
    } finally {
      savingInFlight = false;
    }
  }
</script>

<svelte:document onpointerdowncapture={closeMoreMenuOnOutsidePointer} onkeydowncapture={closeMoreMenuOnEscape} />

<section class="collection-workspace" class:collection-script-mode={collectionSettingsTab === 'script' || collectionSettingsTab === 'tests'}>
  {#if collection}
    <PageHeader titleLabel={isFolder ? folderName : undefined} className={['collection-workspace-head', !isFolder && 'page-header-editable'].filter(Boolean).join(' ')}>
      {#snippet title()}
        {#if isFolder}
          {@const target = { id: collection.id, workspaceId: collection.workspaceId, folderPath }}
          {#if collectionIcons.has(target)}<CollectionIcon collection={target} size="1.125rem" /> {/if}{folderName}
        {:else if renaming}
          <input
            class="field overview-name-input"
            maxlength={NAME_MAX_LENGTH}
            bind:this={nameInput}
            bind:value={nameDraft}
            onkeydown={onNameKeydown}
            onblur={() => finishRename(true)}
            aria-label="Collection name"
            spellcheck="false"
            autocomplete="off"
            autocorrect="off"
            autocapitalize="none"
          />
        {:else}
          <button class="overview-name" type="button" onclick={startRename} disabled={workspaceBlocked} aria-label={`Rename collection ${name}`}>
            {#if collectionIcons.has(collection)}<CollectionIcon {collection} size="1.25rem" />{/if}
            <span>{name}</span>
            <MenuIcon name="rename" />
          </button>
        {/if}
      {/snippet}
      {#snippet subtitle()}
        {#if isFolder}
          <span class="overview-folder-path">Folder in {[collection.name, ...folderPath.slice(0, -1)].map(segment => shortName(segment)).join(' / ')} · {folderRequestCount} request{folderRequestCount === 1 ? '' : 's'} · applies to every request inside, subfolders included</span>
        {:else}
          {requestCount} request{requestCount === 1 ? '' : 's'} · defaults are applied when requests are sent
        {/if}
        {#if lastRun && !isFolder}
          <span class="collection-last-run">
            <span class="collection-last-run-dot" class:fail={lastRun.failed > 0} aria-hidden="true"></span>
            <button class="btn-link collection-last-run-link" type="button" onclick={() => onOpenRunner(collection.id)} disabled={workspaceBlocked}>Last run {relativeTime(lastRun.finishedAt, now())}</button>
            · {lastRun.passed} of {lastRun.total} passed{#if lastRun.failed} · {lastRun.failed} failed{/if}
          </span>
        {/if}
      {/snippet}
      {#snippet actions()}
        {#if externalUpdate}
          <span class="env-save-indicator">Updated elsewhere</span>
          <button class="btn btn-secondary" type="button" onclick={() => loadCollection(collection)} disabled={workspaceBlocked}>Reload</button>
        {:else if autosave && saveState !== 'idle'}
          <span class="env-save-indicator" class:saved={saveState === 'saved'}>{saveState === 'saving' ? 'Saving changes…' : 'Saved'}</span>
        {/if}
        {#if !isFolder}
          <button class="btn btn-secondary" type="button" onclick={() => onOpenRunner(collection.id)} disabled={workspaceBlocked || requestCount === 0}><MenuIcon name="play" />Run</button>
        {/if}
        <button class="btn btn-secondary" type="button" onclick={() => (isFolder ? onCreateRequestInFolder(collection.id, folderPath) : onCreateRequest(collection.id))} disabled={workspaceBlocked}><AddCloseIcon add /> New request</button>
        {#if !autosave}
          <SaveActions saveDirty={draftDirty} canRevert={draftDirty} disabled={workspaceBlocked || savingInFlight} onSave={() => void save()} onRevert={() => { if (collection) loadCollection(collection); }} />
        {/if}
        <div class="env-more" bind:this={moreMenuRoot} onfocusout={closeMoreMenuOnFocusOut}>
          <button class="btn btn-ghost btn-icon env-more-btn" bind:this={moreMenuButton} type="button" aria-label={isFolder ? 'More folder actions' : 'More collection actions'} aria-haspopup="menu" aria-expanded={moreMenuOpen} onclick={() => (moreMenuOpen = !moreMenuOpen)} disabled={workspaceBlocked}>•••</button>
          {#if moreMenuOpen}
            <div class="menu request-menu env-more-menu" role="menu">
              {#if !isFolder}
                <button class="menu-item" type="button" role="menuitem" onclick={() => runMenuAction(() => onBuildDocs(collection.id))}><MenuIcon name="docs" />Build documentation</button>
                <button class="menu-item" type="button" role="menuitem" onclick={() => runMenuAction(() => onExport(collection.id))}><MenuIcon name="export" />Export…</button>
              {/if}
              <button class="menu-item" type="button" role="menuitem" onclick={() => runMenuAction(reset)}><MenuIcon name="restore" />Reset defaults</button>
              {#if !isFolder}
                <div class="menu-separator" role="separator"></div>
                <button class="menu-item danger" type="button" role="menuitem" onclick={() => runMenuAction(() => onDelete(collection.id))}><MenuIcon name="trash" />Delete collection</button>
              {/if}
            </div>
          {/if}
        </div>
      {/snippet}
    </PageHeader>

    <div class="collection-settings-shell">
      <div class="tab-bar tab-bar-scroll tabs collection-tabs" role="tablist" use:tabListKeyboard use:overflowFade>
        {#if !isFolder}
        <button class="tab" role="tab" class:active={collectionSettingsTab === 'overview'} aria-selected={collectionSettingsTab === 'overview'} tabindex={collectionSettingsTab === 'overview' ? 0 : -1} type="button" onclick={() => (collectionSettingsTab = 'overview')}>Overview</button>
        {/if}
        <button class="tab" role="tab" class:active={collectionSettingsTab === 'headers'} aria-selected={collectionSettingsTab === 'headers'} tabindex={collectionSettingsTab === 'headers' ? 0 : -1} type="button" onclick={() => (collectionSettingsTab = 'headers')}>Headers{#if activeCount(headers) > 0}<span class="badge">{activeCount(headers)}</span>{/if}</button>
        {#if !isFolder}
        <button class="tab" role="tab" class:active={collectionSettingsTab === 'vars'} aria-selected={collectionSettingsTab === 'vars'} tabindex={collectionSettingsTab === 'vars' ? 0 : -1} type="button" onclick={() => (collectionSettingsTab = 'vars')}>Vars{#if activeCount(variables) > 0}<span class="badge">{activeCount(variables)}</span>{/if}</button>
        {/if}
        <button class="tab" role="tab" class:active={collectionSettingsTab === 'auth'} aria-selected={collectionSettingsTab === 'auth'} tabindex={collectionSettingsTab === 'auth' ? 0 : -1} type="button" onclick={() => (collectionSettingsTab = 'auth')}>Auth{#if auth.type !== 'none' && auth.type !== 'inherit'}<span class="badge badge-on">On</span>{/if}</button>
        <button class="tab" role="tab" class:active={collectionSettingsTab === 'script'} aria-selected={collectionSettingsTab === 'script'} tabindex={collectionSettingsTab === 'script' ? 0 : -1} type="button" onclick={() => (collectionSettingsTab = 'script')}>Script{#if scriptLineCount(preRequestScriptJs) > 0}<span class="badge badge-on">{scriptLineCount(preRequestScriptJs)} lines</span>{/if}</button>
        <button class="tab" role="tab" class:active={collectionSettingsTab === 'tests'} aria-selected={collectionSettingsTab === 'tests'} tabindex={collectionSettingsTab === 'tests' ? 0 : -1} type="button" onclick={() => (collectionSettingsTab = 'tests')}>Tests{#if scriptLineCount(testScriptJs) > 0}<span class="badge badge-on">{scriptLineCount(testScriptJs)} lines</span>{/if}</button>
        {#if !isFolder}
        <button class="tab" role="tab" class:active={collectionSettingsTab === 'proxy'} aria-selected={collectionSettingsTab === 'proxy'} tabindex={collectionSettingsTab === 'proxy' ? 0 : -1} type="button" onclick={() => (collectionSettingsTab = 'proxy')}>Proxy</button>
        <button class="tab" role="tab" class:active={collectionSettingsTab === 'openapi'} aria-selected={collectionSettingsTab === 'openapi'} tabindex={collectionSettingsTab === 'openapi' ? 0 : -1} type="button" onclick={() => (collectionSettingsTab = 'openapi')}>OpenAPI{#if vm.openApiHasUpdates(collection.id)}<span class="badge badge-on">{vm.openApiStatus(collection.id).pending}</span>{:else if collection.openapi}<span class="badge">On</span>{/if}</button>
        {/if}
      </div>

      <div class="collection-settings-content">
        {#if collectionSettingsTab === 'overview'}
          <div class="collection-overview-grid">
            <div class="collection-overview-main">
              <section class="overview-section" aria-labelledby="collection-docs-title">
                <div class="overview-section-head">
                  <h2 id="collection-docs-title">Documentation</h2>
                  {#if editingDocs}
                    <button class="btn btn-secondary btn-sm" type="button" onclick={() => (editingDocs = false)}>Done</button>
                  {:else if !editingDocs && description.trim()}
                    <button class="btn btn-ghost btn-sm" type="button" onclick={editDocs} disabled={workspaceBlocked}><MenuIcon name="rename" />Edit</button>
                  {/if}
                </div>
                {#if editingDocs}
                  <textarea
                    class="field field-area collection-docs-input"
                    bind:this={docsInput}
                    value={description}
                    oninput={(event) => (description = inputValue(event))}
                    onkeydown={onDocsKeydown}
                    aria-label="Documentation"
                    placeholder={'# What this collection covers\n\nAuth, base URLs, conventions, links to the API docs.'}
                    spellcheck="false"
                    disabled={workspaceBlocked}
                  ></textarea>
                  {#if markdownTooLongToPreview(description)}
                    <p class="overview-readme-hint error" role="alert">Documentation is {markdownSizeLabel(description)}. Kurlo saves it, but only previews documentation up to 256 KB.</p>
                  {:else}
                    <p class="overview-readme-hint">Markdown. Saved with the collection.</p>
                  {/if}
                {:else if description.trim()}
                  <CollapsibleMarkdown source={description} resetKey={loadedCollectionId} />
                {:else}
                  <div class="overview-readme-empty">
                    <p>Auth, base URLs, conventions, links to the API docs — what someone needs before sending these requests.</p>
                    <button class="btn btn-secondary btn-sm" type="button" onclick={editDocs} disabled={workspaceBlocked}><AddCloseIcon add /> Write documentation</button>
                  </div>
                {/if}
              </section>

              <section class="overview-section collection-environments" aria-labelledby="collection-environments-title">
                <div class="overview-section-head">
                  <h2 id="collection-environments-title">Environments</h2>
                </div>
                {#if environments.length}<p class="collection-environments-hint">{pinnedEnvironmentCount ? 'The switcher lists only these while you work here. Opening the collection selects the default.' : 'Pin environments to list only them in the switcher while you work in this collection.'}</p>{/if}
                {#if environments.length}
                  {#if pinnedEnvironments.length}
                    <div class="collection-environment-list" role="list" aria-label="Pinned environments">
                      {#each pinnedEnvironments as environment (environment.id)}
                        <div class="collection-environment-row" role="listitem">
                          <span class="collection-environment-name">{#if environment.color}<span class="env-color-dot" style:--env-color={environmentColorVar(environment)} aria-hidden="true"></span>{/if}{environment.name}</span>
                          <span class="collection-environment-actions">
                            {#if environment.id === effectiveDefaultEnvironmentId}
                              <span class="collection-environment-default">Default</span>
                            {:else}
                              <button class="btn btn-ghost btn-sm" type="button" onclick={() => (defaultEnvironmentId = environment.id)} disabled={workspaceBlocked}>Set as default</button>
                            {/if}
                            <button class="btn btn-ghost btn-icon btn-sm" type="button" onclick={() => togglePinnedEnvironment(environment.id, false)} aria-label={`Unpin ${environment.name}`} disabled={workspaceBlocked}><AddCloseIcon /></button>
                          </span>
                        </div>
                      {/each}
                    </div>
                  {/if}
                  {#if unpinnedEnvironmentOptions.length}
                    <SearchPicker
                      className="collection-environment-picker"
                      options={unpinnedEnvironmentOptions}
                      placeholder={pinnedEnvironments.length ? 'Pin another environment…' : 'Pin an environment…'}
                      searchPlaceholder="Filter environments…"
                      ariaLabel="Pin environment"
                      emptyText="No environment matches."
                      disabled={workspaceBlocked}
                      onChoose={pinEnvironment}
                    />
                  {/if}
                {:else}
                  <p class="collection-environment-empty">This workspace has no environments yet.</p>
                {/if}
              </section>
            </div>

            <aside class="overview-section collection-defaults" aria-labelledby="collection-defaults-title">
              <h2 id="collection-defaults-title">Applied to every request</h2>
              <div class="overview-list">
                {#each defaultRows as row (row.tab)}
                  <button class="overview-row collection-default-row" type="button" onclick={() => (collectionSettingsTab = row.tab)}>
                    <span class="overview-row-name">{row.label}</span>
                    <span class="collection-default-value" class:set={row.set}>{row.value}</span>
                    <svg class="collection-default-chevron" width="0.75rem" height="0.75rem" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5"/></svg>
                  </button>
                {/each}
              </div>
              <p class="collection-defaults-hint">Every request here inherits these. A request header with the same key, or the request's own auth, wins; collection scripts run before the request's.</p>
            </aside>
          </div>
        {:else if collectionSettingsTab === 'headers'}
          <div class="request-section-bar">
            <span class="request-section-title">Default headers</span>
            <span class="request-section-meta">{isFolder ? 'Added to every request in this folder; they override the collection and parent folders, and a request header with the same key overrides them' : 'Request headers with the same key override these defaults'}</span>
            <BulkEditToggle bind:active={bulkHeaders} />
          </div>
          <KvTable bind:rows={headers} rowLabel="header" suggestions={variableSuggestions} className="collection-kv-table" bulkEdit={bulkHeaders} onbulk={(next) => (headers = next)}>
            {#snippet keyCell(row, _i, edited)}
              <VariableInput className="field field-bare kv-input" bind:value={row.key} suggestions={variableSuggestions} placeholder="Key" pickerOptions={HEADER_PICKER_NAMES} pickerLabel="Header names" oninput={edited} />
            {/snippet}
            {#snippet valueCell(row, _i, edited)}
              <VariableInput className="field field-bare kv-input" bind:value={row.value} suggestions={variableSuggestions} placeholder="Value" pickerOptions={getHeaderValues(row.key)} pickerLabel="Header values" oninput={edited} />
            {/snippet}
          </KvTable>
        {:else if collectionSettingsTab === 'vars'}
          <div class="request-section-bar">
            <span class="request-section-title">Collection variables</span>
            <span class="request-section-meta">Use as {'{{variableName}}'}; active environment values take precedence</span>
            <BulkEditToggle bind:active={bulkVars} />
          </div>
          {#if bulkVars}
            <BulkEditPanel rows={variables} hideSecrets apply={(next) => (variables = next)} />
          {:else}
          <div class="environment-editor-card collection-vars-card">
            <div class="kv-head env-kv-head">
              <span></span>
              <span>Variable</span>
              <span>Type</span>
              <span>Value</span>
              <span>Description</span>
              <span></span>
            </div>
            {#each variables as row, i (row.id)}
              <div class="kv-row env-kv-row" class:inactive-row={!row.enabled && (row.key || row.value || row.description)}>
                <input type="checkbox" class="check" bind:checked={row.enabled} aria-label="Enable variable" disabled={!row.key && !row.value} />
                <input class="field field-bare kv-input" bind:value={row.key} placeholder="baseUrl" oninput={() => guardTrailing(variables, i)} spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="none" />
                <button class="env-type-toggle" class:secret={row.secret} type="button" onclick={() => (row.secret = !row.secret)} disabled={!row.key && !row.value}>{row.secret ? 'Secret' : 'Default'}</button>
                <input class="field field-bare kv-input" type={row.secret ? 'password' : 'text'} bind:value={row.value} placeholder="https://api.example.com" oninput={() => guardTrailing(variables, i)} spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="none" />
                <input class="field field-bare kv-input kv-desc" bind:value={row.description} placeholder="Description" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck={false} />
                <button class="btn btn-ghost btn-icon btn-sm kv-del" type="button" onclick={() => removeRow(variables, i)} aria-label="Remove variable"><AddCloseIcon /></button>
              </div>
            {/each}
          </div>
          {/if}
        {:else if collectionSettingsTab === 'auth'}
          <div class="auth-section collection-auth-section">
            <div class="auth-type-column">
              <span class="field-label">Auth type</span>
              <Select
                className="auth-select"
  floating
                ariaLabel="Auth type"
                bind:value={auth.type}
                options={authOptions.map(option => ({ value: option.value, label: option.label }))}
              />
            </div>
            <div class="auth-fields">
              {#if auth.type === 'bearer'}
                <label class="field-label" for="collection-bearer-token">Token</label>
                <SecretInput id="collection-bearer-token" className="field field-input field-mono" bind:value={auth.bearerToken} suggestions={variableSuggestions} placeholder="Bearer token" />
              {:else if auth.type === 'basic' || auth.type === 'digest' || auth.type === 'ntlm'}
                <label class="field-label" for="collection-auth-user">Username</label>
                <VariableInput id="collection-auth-user" className="field field-input" bind:value={auth.basicUser} suggestions={variableSuggestions} />
                <label class="field-label" for="collection-auth-pass">Password</label>
                <SecretInput id="collection-auth-pass" className="field field-input" bind:value={auth.basicPass} suggestions={variableSuggestions} />
              {:else if auth.type === 'apikey'}
                <label class="field-label" for="collection-apikey-name">Key name</label>
                <VariableInput id="collection-apikey-name" className="field field-input" bind:value={auth.apiKeyName} suggestions={variableSuggestions} />
                <label class="field-label" for="collection-apikey-value">Key value</label>
                <SecretInput id="collection-apikey-value" className="field field-input field-mono" bind:value={auth.apiKeyValue} suggestions={variableSuggestions} />
                <span class="field-label">Add to</span>
                <div class="segmented radio-group" role="radiogroup">
                  <label class="segmented-item radio-label"><input type="radio" bind:group={auth.apiKeyIn} value="header" /> Header</label>
                  <label class="segmented-item radio-label"><input type="radio" bind:group={auth.apiKeyIn} value="query" /> Query string</label>
                </div>
              {:else if auth.type === 'oauth2'}
                <OAuth2Auth
                  bind:auth={() => auth as OAuth2FormFields, value => (auth = { ...auth, ...value })}
                  ownerKey={settingsKey(collection)}
                  idPrefix="collection-oauth2"
                  collectionId={collection.id}
                  verifySsl={isFolder ? normalizeCollectionDefaults(collection.defaults).settings.enableSSLVerification : settings.enableSSLVerification}
                  busy={oauth2Busy}
                  prompt={oauth2Prompt}
                  suggestions={variableSuggestions}
                  disabled={workspaceBlocked}
                  onFetch={() => requestOAuth2Token(false)}
                  onRefresh={() => requestOAuth2Token(true)}
                />
              {:else if auth.type === 'oauth1'}
                <div class="auth-grid-2">
                  <div>
                    <span class="field-label">Signature method</span>
                    <Select value={auth.oauth1SignatureMethod ?? 'HMAC-SHA1'} options={OAUTH1_SIGNATURE_OPTIONS} className="auth-field-select" ariaLabel="Signature method" onChange={value => (auth.oauth1SignatureMethod = value as OAuth1SignatureMethod)} />
                  </div>
                  <div>
                    <span class="field-label">Add parameters to</span>
                    <div class="segmented radio-group" role="radiogroup">
                      {#each [['header', 'Header'], ['query', 'Query'], ['body', 'Body']] as [value, label] (value)}
                        <label class="segmented-item radio-label"><input type="radio" checked={(auth.oauth1AddTo ?? 'header') === value} onchange={() => (auth.oauth1AddTo = value as OAuth1AddTo)} /> {label}</label>
                      {/each}
                    </div>
                  </div>
                  <div><label class="field-label" for="collection-oauth1-key">Consumer key</label><VariableInput id="collection-oauth1-key" className="field field-input field-mono" bind:value={auth.oauth1ConsumerKey} suggestions={variableSuggestions} /></div>
                  {#if (auth.oauth1SignatureMethod ?? '').startsWith('RSA-')}
                    <div class="auth-grid-span"><label class="field-label" for="collection-oauth1-private-key">Private key (PEM)</label><SecretInput id="collection-oauth1-private-key" className="field field-input field-mono oauth2-key-input" bind:value={auth.oauth1PrivateKey} placeholder="-----BEGIN PRIVATE KEY-----" multiline /></div>
                  {:else}
                    <div><label class="field-label" for="collection-oauth1-secret">Consumer secret</label><SecretInput id="collection-oauth1-secret" className="field field-input field-mono" bind:value={auth.oauth1ConsumerSecret} suggestions={variableSuggestions} /></div>
                  {/if}
                  <div><label class="field-label" for="collection-oauth1-token">Access token</label><SecretInput id="collection-oauth1-token" className="field field-input field-mono" bind:value={auth.oauth1Token} suggestions={variableSuggestions} /></div>
                  {#if !(auth.oauth1SignatureMethod ?? '').startsWith('RSA-')}
                    <div><label class="field-label" for="collection-oauth1-token-secret">Token secret</label><SecretInput id="collection-oauth1-token-secret" className="field field-input field-mono" bind:value={auth.oauth1TokenSecret} suggestions={variableSuggestions} /></div>
                  {/if}
                  <div><label class="field-label" for="collection-oauth1-realm">Realm</label><VariableInput id="collection-oauth1-realm" className="field field-input" bind:value={auth.oauth1Realm} suggestions={variableSuggestions} /></div>
                </div>
              {:else if auth.type === 'jwt'}
                <div class="auth-grid-2">
                  <div>
                    <span class="field-label">Algorithm</span>
                    <Select value={auth.jwtAlgorithm ?? 'HS256'} options={JWT_ALGORITHM_OPTIONS} className="auth-field-select" ariaLabel="JWT algorithm" onChange={value => (auth.jwtAlgorithm = value as JwtAlgorithm)} />
                  </div>
                  <div>
                    <span class="field-label">Add token to</span>
                    <div class="segmented radio-group" role="radiogroup" aria-label="Add JWT to">
                      {#each [['header', 'Header'], ['query', 'Query string']] as [value, label] (value)}
                        <label class="segmented-item radio-label"><input type="radio" checked={(auth.jwtAddTo ?? 'header') === value} onchange={() => (auth.jwtAddTo = value === 'query' ? 'query' : 'header')} /> {label}</label>
                      {/each}
                    </div>
                  </div>
                  {#if jwtAlgorithmUsesSecret(auth.jwtAlgorithm)}
                    <div class="auth-grid-span">
                      <label class="field-label" for="collection-jwt-secret">Secret</label>
                      <SecretInput id="collection-jwt-secret" className="field field-input field-mono" bind:value={auth.jwtSecret} suggestions={variableSuggestions} />
                      <label class="check-label jwt-secret-base64"><input class="check" type="checkbox" bind:checked={auth.jwtSecretBase64} /> Secret is base64-encoded</label>
                    </div>
                  {:else}
                    <div class="auth-grid-span"><label class="field-label" for="collection-jwt-private-key">Private key (PEM)</label><SecretInput id="collection-jwt-private-key" className="field field-input field-mono oauth2-key-input" bind:value={auth.jwtPrivateKey} placeholder="-----BEGIN PRIVATE KEY-----" multiline /></div>
                  {/if}
                  {#if auth.jwtAddTo === 'query'}
                    <div><label class="field-label" for="collection-jwt-query-param">Query parameter</label><VariableInput id="collection-jwt-query-param" className="field field-input field-mono" bind:value={auth.jwtQueryParam} suggestions={variableSuggestions} placeholder="token" /></div>
                  {:else}
                    <div><label class="field-label" for="collection-jwt-header-prefix">Header prefix</label><VariableInput id="collection-jwt-header-prefix" className="field field-input field-mono" bind:value={auth.jwtHeaderPrefix} suggestions={variableSuggestions} placeholder="Bearer" /></div>
                  {/if}
                  <div><label class="field-label" for="collection-jwt-expires-in">Expires in, seconds <span class="field-label-hint">(adds iat and exp)</span></label><input id="collection-jwt-expires-in" class="field field-input field-mono" bind:value={auth.jwtExpiresIn} inputmode="numeric" placeholder="Not set" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="none" /></div>
                </div>
                <span class="field-label">Payload <span class="field-label-hint">— JSON claims</span></span>
                <div class="jwt-editor">
                  <CodeEditor bind:value={auth.jwtPayload} language="json" minHeight="5rem" maxHeight="14rem" ariaLabel="JWT payload" {variableSuggestions} placeholder={'{ "sub": "{{userId}}" }'} />
                </div>
                <span class="field-label">Extra header fields <span class="field-label-hint">— JSON, for example kid</span></span>
                <div class="jwt-editor">
                  <CodeEditor bind:value={auth.jwtHeaders} language="json" minHeight="3.25rem" maxHeight="8rem" ariaLabel="JWT header fields" {variableSuggestions} placeholder={'{ "kid": "key-1" }'} />
                </div>
              {:else if auth.type === 'aws'}
                <div class="auth-grid-2">
                  <div><label class="field-label" for="collection-aws-key">Access key ID</label><SecretInput id="collection-aws-key" className="field field-input field-mono" bind:value={auth.awsAccessKey} suggestions={variableSuggestions} visible /></div>
                  <div><label class="field-label" for="collection-aws-secret">Secret access key</label><SecretInput id="collection-aws-secret" className="field field-input field-mono" bind:value={auth.awsSecretKey} suggestions={variableSuggestions} /></div>
                  <div><label class="field-label" for="collection-aws-region">Region</label><VariableInput id="collection-aws-region" className="field field-input" bind:value={auth.awsRegion} suggestions={variableSuggestions} /></div>
                  <div><label class="field-label" for="collection-aws-service">Service</label><VariableInput id="collection-aws-service" className="field field-input" bind:value={auth.awsService} suggestions={variableSuggestions} /></div>
                </div>
              {:else if auth.type === 'nkey'}
                <label class="field-label" for="collection-nats-seed">User seed</label>
                <SecretInput id="collection-nats-seed" className="field field-input field-mono" bind:value={auth.natsSeed} suggestions={variableSuggestions} placeholder="SU…" />
              {:else if auth.type === 'natscreds'}
                <span class="field-label">Credentials file</span>
                <FilePathField variant="cell" bind:value={() => auth.natsCredentials ?? '', value => (auth.natsCredentials = value)} ariaLabel="NATS credentials file" dialogTitle="Choose a NATS .creds file" placeholder="path/to/user.creds" suggestions={variableSuggestions} />
              {:else if auth.type === 'clientcert'}
                <p class="auth-none-hint">RabbitMQ requests sign in with the client certificate from their settings.</p>
              {:else if auth.type === 'inherit'}
                <p class="auth-none-hint">Requests in this folder that inherit auth take it from {parentAuthSource}.</p>
              {:else if isFolder}
                <p class="auth-none-hint">Requests in this folder that inherit auth are sent without auth, whatever the collection sets.</p>
              {:else}
                <p class="auth-none-hint">Requests in this collection use their own auth unless a default is configured here.</p>
              {/if}
            </div>
          </div>
        {:else if collectionSettingsTab === 'script'}
          <div class="script-section collection-script-section">
            <div class="script-head"><span class="script-hint">JavaScript · {isFolder ? 'runs after the collection and parent folder scripts, before each request’s own pre-request script' : 'runs before each request\'s own pre-request script'}</span><span class="script-head-actions"><BeautifyButton onbeautify={() => settingsScriptEditor?.format()} beautified={scriptFormatFlash.active} /></span></div>
            <ScriptEditor bind:this={settingsScriptEditor} onformat={scriptFormatFlash.show} bind:value={preRequestScriptJs} {collection} viewStateKey={`settings:${settingsKey(collection)}:script`} ariaLabel="Pre-request script editor" placeholder={'pm.variables.set("traceId", "kurlo-001")'} />
          </div>
        {:else if collectionSettingsTab === 'tests'}
          <div class="script-section collection-script-section">
            <div class="script-head"><span class="script-hint">JavaScript · {isFolder ? 'runs after each request’s own test script, before the parent folder and collection tests' : 'runs after each request\'s own test script, after the response arrives'}</span><span class="script-head-actions"><BeautifyButton onbeautify={() => settingsScriptEditor?.format()} beautified={scriptFormatFlash.active} /></span></div>
            <ScriptEditor bind:this={settingsScriptEditor} onformat={scriptFormatFlash.show} bind:value={testScriptJs} {collection} tests viewStateKey={`settings:${settingsKey(collection)}:tests`} ariaLabel="Test script editor" placeholder={'pm.test("No server error", () => pm.expect(pm.response.code).to.be.below(500))'} />
          </div>
        {:else if collectionSettingsTab === 'openapi'}
          <OpenApiSyncPanel {collection} {workspaceBlocked} />
        {:else if collectionSettingsTab === 'proxy'}
          <div class="settings-section collection-proxy-section">
            <div class="settings-list">
              <SettingRow title="HTTP version" description="Used when a request keeps its default HTTP version.">
                <Select bind:value={settings.httpVersion} options={HTTP_VERSION_OPTIONS} className="setting-select" />
              </SettingRow>
              <SettingRow title="Enable SSL certificate verification" description="Verify TLS certificates by default for this collection." note={sslVerificationNote(networkStore.skipTLSVerification)}>
                <Switch bind:checked={settings.enableSSLVerification} />
              </SettingRow>
              <SettingRow title="Automatically follow redirects" description="Follow HTTP 3xx responses unless a request overrides it.">
                <Switch bind:checked={settings.followRedirects} />
              </SettingRow>
              <SettingRow title="Maximum number of redirects" description="Stop following redirects after this many hops.">
                <input class="field setting-number" type="number" value={settings.maxRedirects} min="0" max="50" step="1" disabled={!settings.followRedirects} oninput={(event) => (settings.maxRedirects = inputNumber(event))} />
              </SettingRow>
              <SettingRow title="Request timeout" description="Abort requests when they take longer than this value.">
                <span class="setting-inline-number"><input class="field setting-number" type="number" value={settings.timeoutMs} min="0" step="1000" oninput={(event) => (settings.timeoutMs = inputNumber(event))} /><span>ms</span></span>
              </SettingRow>
              <SettingRow title="Script timeout" description="How long a pre-request or test script may run. 0 keeps the 2000 ms default. Waiting for setTimeout does not count.">
                <span class="setting-inline-number"><input class="field setting-number" type="number" value={settings.scriptTimeoutMs} min="0" max="60000" step="500" oninput={(event) => (settings.scriptTimeoutMs = inputNumber(event))} /><span>ms</span></span>
              </SettingRow>
              <SettingRow title="Allow pm.sendRequest" description="Let scripts in this collection make their own HTTP calls. Off means the sandbox has no network.">
                <Switch bind:checked={settings.allowSendRequest} />
              </SettingRow>
              <SettingRow title="HTTP proxy" description="Route requests through a proxy. Leave empty to use system proxy settings.">
                <input class="field field-mono kv-input setting-proxy" type="text" placeholder="http://localhost:8080" bind:value={settings.proxyUrl} spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="none" />
              </SettingRow>
              <SettingRow title="Host overrides" description="Connect to another address without changing DNS or the URLs. Separate several with commas.">
                <input class="field field-mono kv-input setting-proxy" type="text" aria-label="Host overrides" placeholder="api.example.com=10.0.0.5" bind:value={settings.hostOverrides} spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="none" />
              </SettingRow>
              <SettingRow title="Compress request body" description="Send bodies gzipped with a Content-Encoding: gzip header.">
                <Switch bind:checked={settings.compressRequestBody} />
              </SettingRow>
              <SettingRow title="Client certificate (mTLS)" description="Presented by every request in this collection that does not set its own." element="div" className="client-cert-setting">
                <div class="client-cert-fields">
                  <div class="client-cert-row">
                    <span class="client-cert-label">Certificate (CRT/PEM)</span>
                    <FilePathField
                      value={settings.clientCertPath}
                      keepAbsolute
                      ariaLabel="Client certificate path"
                      placeholder="/path/to/client.pem"
                      dialogTitle="Select client certificate"
                      suggestions={variableSuggestions}
                      onchange={(path) => setCollectionCertField('clientCertPath', path)}
                    />
                  </div>
                  <div class="client-cert-row">
                    <span class="client-cert-label">Private key (optional)</span>
                    <FilePathField
                      value={settings.clientKeyPath}
                      keepAbsolute
                      disabled={!settings.clientCertPath}
                      ariaLabel="Private key path"
                      placeholder="/path/to/client.key"
                      dialogTitle="Select client key"
                      suggestions={variableSuggestions}
                      onchange={(path) => setCollectionCertField('clientKeyPath', path)}
                    />
                  </div>
                  <div class="client-cert-row">
                    <span class="client-cert-label">Key passphrase</span>
                    <SecretInput
                      className="field field-input client-cert-pass"
                      placeholder="Leave blank if the key is unencrypted"
                      bind:value={settings.clientKeyPassword}
                      disabled={!settings.clientCertPath}
                    />
                  </div>
                  <p class="client-cert-hint">The key file defaults to the certificate file when left blank (combined PEM). Use <code>&#123;&#123;variable&#125;&#125;</code> in the passphrase to keep it in workspace secrets.</p>
                </div>
              </SettingRow>
              <SchemaRegistrySetting description="Used by every Kafka request in this collection that does not set its own." value={settings} suggestions={variableSuggestions} idPrefix="collection-registry" onchange={(field, value) => Object.assign(settings, { [field]: value })} />
              <SettingRow title="Browser request emulation" description="Send browser-like Origin, User-Agent, and Sec-Fetch headers by default.">
                <Switch bind:checked={settings.browserEmulation} />
              </SettingRow>
              <SettingRow title="Browser origin" description="Default page origin for CORS and CSP checks.">
                <input class="field field-mono kv-input setting-proxy" type="text" placeholder="http://localhost:5173" bind:value={settings.browserOrigin} spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="none" />
              </SettingRow>
              <SettingRow title="Include browser credentials" description="Require credentialed CORS rules by default.">
                <Switch bind:checked={settings.browserWithCredentials} />
              </SettingRow>
              <SettingRow title="Enforce CORS" description="Run browser-style preflight and response checks by default.">
                <Switch bind:checked={settings.browserEnforceCORS} />
              </SettingRow>
              <SettingRow title="Enforce CSP connect-src" description="Block requests that the page policy would reject.">
                <Switch bind:checked={settings.browserEnforceCSP} />
              </SettingRow>
              <SettingRow title="CSP policy" description="Default page Content-Security-Policy for connect-src checks." tall>
                <textarea class="field field-area setting-textarea" bind:value={settings.browserCSP} spellcheck="false"></textarea>
              </SettingRow>
              <SettingRow title="Disable cookie jar" description="Prevent cookies from being stored and reused by default.">
                <Switch bind:checked={settings.disableCookieJar} />
              </SettingRow>
            </div>
          </div>
        {/if}
      </div>
    </div>
  {:else}
    <EmptyState title="No collection selected" text="Open a collection from the sidebar to edit its defaults." className="environment-empty-main" />
  {/if}
</section>
