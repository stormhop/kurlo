<script lang="ts">
  import BirdSpinner from './BirdSpinner.svelte';
  import AgentMcpSettings from './AgentMcpSettings.svelte';
  import AgentGlyph from './AgentGlyph.svelte';
  import KurloGlyph from './KurloGlyph.svelte';
  import RowMenu from './RowMenu.svelte';
  import Chevron from './Chevron.svelte';
  import { codexConnectionStore } from '../stores/codex.svelte';
  import { claudeConnectionStore } from '../stores/claude.svelte';
  import { agentNavigation } from '../stores/agent.svelte';
  import { onMount, tick } from 'svelte';
  import Select from './Select.svelte';
  import ClaudeConnectionSettings from './ClaudeConnectionSettings.svelte';
  import CodexConnectionSettings from './CodexConnectionSettings.svelte';
  import AiModelCombobox from './AiModelCombobox.svelte';
  import AiProviderIcon from './AiProviderIcon.svelte';
  import { aiConnectionsStore } from '../stores/aiConnections.svelte';
  import {
    aiConnections, saveAiConnection, removeAiConnection, setDefaultAiConnection, testAiConnection,
    discoverLocalAiServers, startAiConnect, cancelAiConnect, reopenAiConnect,
    aiConnectStatus, onAiConnect,
    type AiConnection, type AiConnectionInput, type AiConnectionModel, type AiConnectionsState,
    type AiLocalServer, type AiConnectState, type AiSignInKind,
  } from '../backend';

  type KeyKind = 'anthropic' | 'openai' | 'compatible';
  type AgentView = 'overview' | 'kurlo' | 'codex' | 'claude';
  type Tone = 'ok' | 'warn' | 'off' | 'error' | 'busy';
  type AgentCard = { id: 'kurlo' | 'codex' | 'claude'; name: string; status: string; detail: string; tone: Tone; inUse: boolean };

  const KIND_LABELS: Record<string, string> = {
    openrouter: 'OpenRouter',
    routerai: 'RouterAI',
    anthropic: 'Anthropic',
    openai: 'OpenAI',
    compatible: 'OpenAI-compatible',
    local: 'Local model',
  };
  const KEY_KINDS: Array<{ value: KeyKind; label: string }> = [
    { value: 'anthropic', label: 'Anthropic' },
    { value: 'openai', label: 'OpenAI' },
    { value: 'compatible', label: 'OpenAI-compatible' },
  ];
  const KEY_PLACEHOLDERS: Record<KeyKind, string> = {
    anthropic: 'sk-ant-…',
    openai: 'sk-proj-…',
    compatible: 'Optional for servers without auth',
  };

  const AI_CONNECTION_LIMIT = 10;

  let connections = $state<AiConnection[]>([]);
  const atLimit = $derived(connections.length >= AI_CONNECTION_LIMIT);
  let listError = $state('');
  let loaded = $state(false);
  let addMode = $state<'none' | 'key' | 'local'>('none');
  let view = $state<AgentView>('overview');
  let root = $state<HTMLElement>();
  const revealed = aiConnectionsStore.reveal;
  aiConnectionsStore.reveal = '';

  const fallback = $derived(connections.find(connection => connection.default) ?? connections[0]);

  function codexCard(): AgentCard {
    const store = codexConnectionStore;
    const status = store.status;
    const card: AgentCard = { id: 'codex', name: 'Codex', status: '', detail: status.account || (status.installed ? `CLI ${status.version}` : 'Your ChatGPT plan or API billing'), tone: 'off', inUse: agentNavigation.mode === 'external' };
    const model = status.models.find(item => item.id === status.model)?.name || status.model;
    if (status.waiting) return { ...card, status: 'Signing in…', tone: 'busy' };
    if (!store.loaded) return { ...card, status: 'Checking…', tone: 'busy' };
    if (status.installed && status.error) return { ...card, status: 'Unavailable', tone: 'error' };
    if (!status.installed) return { ...card, status: 'Not installed', detail: 'Set up in a minute' };
    if (status.connected && status.authenticated) return { ...card, status: model || 'Connected', tone: 'ok' };
    if (status.connected) return { ...card, status: 'Signed out', tone: 'warn' };
    if (status.authenticated) return { ...card, status: 'Ready to connect' };
    return { ...card, status: 'Sign in to use' };
  }

  function claudeCard(): AgentCard {
    const store = claudeConnectionStore;
    const status = store.status;
    const card: AgentCard = { id: 'claude', name: 'Claude Code', status: '', detail: status.account || (status.installed ? `CLI ${status.version}` : 'Your Claude plan or API key'), tone: 'off', inUse: agentNavigation.mode === 'claude' };
    const model = store.models.find(item => item.id === status.model)?.name || status.model;
    if (store.signingIn) return { ...card, status: 'Signing in…', tone: 'busy' };
    if (!store.loaded) return { ...card, status: 'Checking…', tone: 'busy' };
    if (status.installed && status.error) return { ...card, status: 'Unavailable', tone: 'error' };
    if (!status.installed) return { ...card, status: 'Not installed', detail: 'Set up in a minute' };
    if (status.connected && status.authenticated) return { ...card, status: model || 'Connected', tone: 'ok' };
    if (status.connected) return { ...card, status: 'Signed out', tone: 'warn' };
    if (status.authenticated) return { ...card, status: 'Ready to connect' };
    return { ...card, status: 'Sign in to use' };
  }

  function kurloCard(): AgentCard {
    const card: AgentCard = { id: 'kurlo', name: 'Kurlo agent', status: '', detail: '', tone: 'off', inUse: agentNavigation.mode === 'kurlo' };
    if (!loaded) return { ...card, status: 'Loading…', tone: 'busy' };
    if (!fallback) return { ...card, status: 'No model yet', detail: 'Set up in a minute' };
    const model = (aiConnectionsStore.models[fallback.id] ?? []).find(item => item.id === fallback.model)?.name || fallback.model;
    return { ...card, status: model || fallback.label, detail: fallback.label, tone: 'ok' };
  }

  const cards = $derived([kurloCard(), claudeCard(), codexCard()]);

  let signIn = $state<AiConnectState>({ status: 'idle', authUrl: '' });

  let keyKind = $state<KeyKind>('anthropic');
  let keyValue = $state('');
  let keyBaseURL = $state('');
  let keyBusy = $state(false);
  let keyError = $state('');
  let keyModels = $state<AiConnectionModel[]>([]);
  let keyModel = $state('');

  let localBusy = $state(false);
  let localSearched = $state(false);
  let localServers = $state<AiLocalServer[]>([]);
  let localChoice = $state<Record<string, string>>({});
  let localManualURL = $state('');
  let localManualModels = $state<AiConnectionModel[]>([]);
  let localManualModel = $state('');
  let localError = $state('');

  let pendingRemove = $state('');
  let removing = $state(false);

  let starting = $state(false);
  const waiting = $derived(signIn.status === 'waiting');
  const addItems = [
    { kind: 'openrouter', icon: openrouterIcon, label: 'OpenRouter', hint: 'Sign in once for Claude, GPT, Gemini and more.', onselect: () => void connect('openrouter') },
    { kind: 'routerai', icon: routeraiIcon, label: 'RouterAI', hint: 'Sign in at routerai.ru and pay in rubles.', onselect: () => void connect('routerai') },
    { kind: 'key', icon: keyIcon, label: 'API key', hint: 'Anthropic, OpenAI or any OpenAI-compatible endpoint.', onselect: () => void openAdd('key') },
    { kind: 'local', icon: localIcon, label: 'Local model', hint: 'Ollama or LM Studio. Nothing leaves your computer.', onselect: () => void openAdd('local') },
  ];

  function input(fields: Partial<AiConnectionInput>): AiConnectionInput {
    return { id: '', kind: '', label: '', baseUrl: '', key: '', model: '', ...fields };
  }

  function apply(state: AiConnectionsState) {
    connections = state.connections ?? [];
    if (!state.error) aiConnectionsStore.set(connections);
    listError = state.error ?? '';
    loaded = true;
    for (const connection of connections) void aiConnectionsStore.loadModels(connection.id);
  }

  async function refresh() {
    apply(await aiConnections());
  }

  function modelsWithCurrent(models: AiConnectionModel[], current: string): AiConnectionModel[] {
    if (!current || models.some(model => model.id === current)) return models;
    return [{ id: current, name: current, recommended: false, weakTools: false }, ...models];
  }

  function firstUsableModel(models: AiConnectionModel[]): string {
    return (models.find(model => !model.weakTools) ?? models[0])?.id ?? '';
  }

  function connectionDetail(connection: AiConnection): string {
    if (connection.kind === 'local' || connection.kind === 'compatible') return connection.baseUrl;
    return connection.keyHint || 'no key';
  }

  function connectionKind(connection: AiConnection): string {
    const kind = KIND_LABELS[connection.kind] ?? connection.kind;
    return kind === connection.label ? '' : `${kind} · `;
  }

  function connectionMenu(connection: AiConnection) {
    const items = [];
    if (!connection.default) items.push({ label: 'Make default', onselect: () => void makeDefault(connection) });
    items.push({ label: 'Reload models', onselect: () => void aiConnectionsStore.loadModels(connection.id, true) });
    if (!removing) items.push({ label: 'Remove…', danger: true, separator: true, onselect: () => (pendingRemove = connection.id) });
    return items;
  }

  async function chooseModel(connection: AiConnection, model: string) {
    apply(await saveAiConnection(input({ id: connection.id, kind: connection.kind, label: connection.label, baseUrl: connection.baseUrl, model })));
  }

  async function makeDefault(connection: AiConnection) {
    apply(await setDefaultAiConnection(connection.id));
  }

  async function remove(connection: AiConnection) {
    if (removing) return;
    removing = true;
    try {
      const state = await removeAiConnection(connection.id);
      if (state.error) {
        listError = state.error;
        return;
      }
      apply(state);
      pendingRemove = '';
    } catch (error) {
      listError = error instanceof Error ? error.message : String(error);
    } finally {
      removing = false;
    }
  }

  function applySignIn(state: AiConnectState) {
    const connected = state.status === 'connected' && (signIn.status !== 'connected' || state.kind !== signIn.kind);
    signIn = state;
    if (connected) {
      if (state.connection) void aiConnectionsStore.loadModels(state.connection.id, true);
      void refresh();
    }
  }

  async function connect(kind: AiSignInKind) {
    if (starting || waiting) return;
    starting = true;
    addMode = 'none';
    try {
      applySignIn(await startAiConnect(kind));
    } finally {
      starting = false;
    }
  }

  async function cancelSignIn() {
    applySignIn(await cancelAiConnect());
  }

  async function reopenSignIn() {
    applySignIn(await reopenAiConnect());
  }

  async function pollSignIn() {
    const previous = signIn;
    const state = await aiConnectStatus();
    if (previous === signIn && (waiting || state.status === 'waiting')) applySignIn(state);
  }

  $effect(() => {
    if (!waiting) return;
    const timer = setInterval(() => void pollSignIn(), 1500);
    const onFocus = () => void pollSignIn();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
    };
  });

  function keyInput(): AiConnectionInput {
    return input({ kind: keyKind, key: keyValue, baseUrl: keyKind === 'compatible' ? keyBaseURL : '', model: keyModel });
  }

  function resetKeyForm() {
    keyValue = '';
    keyBaseURL = '';
    keyError = '';
    keyModels = [];
    keyModel = '';
  }

  async function testKey() {
    keyBusy = true;
    keyError = '';
    const result = await testAiConnection(keyInput());
    keyBusy = false;
    if (!result.ok) {
      keyError = result.error ?? 'Kurlo could not check the key.';
      keyModels = [];
      return;
    }
    keyModels = result.models;
    if (!keyModel) keyModel = firstUsableModel(result.models);
  }

  async function saveKey() {
    keyBusy = true;
    keyError = '';
    const state = await saveAiConnection(keyInput());
    keyBusy = false;
    if (state.error) {
      keyError = state.error;
      return;
    }
    apply(state);
    resetKeyForm();
    addMode = 'none';
  }

  async function findLocal() {
    localBusy = true;
    localError = '';
    const discovery = await discoverLocalAiServers();
    localBusy = false;
    localSearched = true;
    localServers = discovery.servers ?? [];
    const choice: Record<string, string> = {};
    for (const server of localServers) choice[server.baseUrl] = firstUsableModel(server.models);
    localChoice = choice;
  }

  async function useLocal(name: string, baseUrl: string, model: string) {
    localError = '';
    const state = await saveAiConnection(input({ kind: 'local', label: name, baseUrl, model }));
    if (state.error) {
      localError = state.error;
      return;
    }
    apply(state);
    addMode = 'none';
    localSearched = false;
    localManualModels = [];
  }

  async function checkManualLocal() {
    localBusy = true;
    localError = '';
    const result = await testAiConnection(input({ kind: 'local', baseUrl: localManualURL }));
    localBusy = false;
    if (!result.ok) {
      localError = result.error ?? 'Kurlo could not reach that server.';
      localManualModels = [];
      return;
    }
    localManualModels = result.models;
    localManualModel = firstUsableModel(result.models);
  }

  let addForm = $state<HTMLElement>();

  function smooth(): 'auto' | 'smooth' {
    return window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
  }

  async function openAdd(mode: 'key' | 'local') {
    view = 'kurlo';
    addMode = mode;
    if (mode === 'local' && !localSearched) void findLocal();
    await tick();
    if (!addForm) return;
    addForm.scrollIntoView({ behavior: smooth(), block: 'nearest' });
    addForm.querySelector<HTMLElement>(mode === 'key' ? '#ai-key-value' : '#ai-local-url')?.focus({ preventScroll: true });
  }

  async function show(next: AgentView) {
    view = next;
    await tick();
    root?.closest<HTMLElement>('.settings-body, .settings-content')?.scrollTo?.({ top: 0 });
    root?.scrollTo?.({ top: 0 });
    root?.querySelector<HTMLElement>(next === 'overview' ? '.ai-agent-card' : '.ai-back')?.focus({ preventScroll: true });
  }

  const viewName = $derived(view === 'kurlo' ? 'Kurlo agent' : view === 'codex' ? 'Codex' : 'Claude Code');

  onMount(() => {
    void refresh();
    if (!codexConnectionStore.loaded) void codexConnectionStore.refresh();
    if (!claudeConnectionStore.loaded) void claudeConnectionStore.refresh();
    if (revealed === 'codex' || revealed === 'claude' || revealed === 'kurlo') view = revealed;
    else if (revealed === 'models') view = 'kurlo';
    const intent = aiConnectionsStore.intent;
    aiConnectionsStore.intent = '';
    const unsubscribe = onAiConnect(applySignIn);
    if (intent === 'openrouter' || intent === 'routerai') void connect(intent);
    else {
      if (intent) void openAdd(intent);
      void pollSignIn();
    }
    return unsubscribe;
  });
</script>

{#snippet openrouterIcon()}<AiProviderIcon kind="openrouter" />{/snippet}
{#snippet routeraiIcon()}<AiProviderIcon kind="routerai" />{/snippet}
{#snippet keyIcon()}<AiProviderIcon kind="key" />{/snippet}
{#snippet localIcon()}<AiProviderIcon kind="local" />{/snippet}

<div class="settings-body ai-connections" id="settings-panel-ai" role="tabpanel" bind:this={root}>
  {#if view === 'overview'}
    <header class="settings-page-head">
      <div class="settings-page-head-text">
        <h3 class="settings-page-title">AI</h3>
        <p class="settings-page-desc">Agents for the Agent tab, and the models behind AI requests.</p>
      </div>
    </header>

    <section class="settings-block" aria-labelledby="ai-agents-label">
      <h4 class="settings-group-label" id="ai-agents-label">Agents</h4>
      <div class="ai-agent-cards">
        {#each cards as card (card.id)}
          <button class="ai-agent-card" type="button" aria-label={`${card.name}: ${card.status}${card.inUse ? ', in the Agent tab' : ''}`} onclick={() => void show(card.id)}>
            <span class="ai-agent-card-head">
              <span class="settings-glyph ai-agent-glyph ai-agent-glyph-{card.id}" aria-hidden="true">
                {#if card.id === 'kurlo'}<KurloGlyph size="1.125rem" />{:else}<AgentGlyph driver={card.id === 'claude' ? 'claude-code' : 'codex'} size="1.125rem" />{/if}
              </span>
              {#if card.inUse}<span class="settings-pill accent">In use</span>{/if}
              <span class="ai-agent-card-go" aria-hidden="true"><Chevron direction="right" /></span>
            </span>
            <span class="ai-agent-card-name">{card.name}</span>
            <span class="ai-agent-card-status">
              {#if card.tone === 'busy'}<BirdSpinner size="0.75rem" />{:else}<span class="ai-dot ai-dot-{card.tone}" aria-hidden="true"></span>{/if}
              <span class="ai-agent-card-status-text">{card.status}</span>
            </span>
            {#if card.detail}<span class="ai-agent-card-detail">{card.detail}</span>{/if}
          </button>
        {/each}
      </div>
    </section>

    <p class="settings-group-note">Claude Code and Codex run with their own account and reach this workspace through Kurlo's tools. Every agent's changes wait for your approval.</p>
  {:else}
    <header class="settings-page-head">
      <div class="settings-page-head-text">
        <nav class="settings-page-title ai-crumbs" aria-label="Breadcrumb">
          <button class="ai-back" type="button" onclick={() => void show('overview')}>AI</button>
          <Chevron direction="right" />
          <span class="ai-crumb-current" aria-current="page">{viewName}</span>
        </nav>
      </div>
    </header>
    {#if view === 'kurlo'}
      <section class="settings-block ai-models" aria-labelledby="ai-models-label">
        <div class="ai-section-head">
          <h4 class="settings-group-label" id="ai-models-label">Models <span class="ai-section-sub">also used by AI requests</span></h4>
          {#if connections.length && !atLimit && !waiting && !starting}<RowMenu label="Add a model" text="Add" items={addItems} />{/if}
        </div>
        {#if listError}<p class="settings-group-note error" role="alert">{listError}</p>{/if}

        {#if !loaded}
          <div class="settings-group"><div class="settings-row ai-loading"><BirdSpinner size="0.875rem" label="Loading connections" /></div></div>
        {:else if connections.length}
          <ul class="settings-group ai-connection-list" aria-label="AI connections">
            {#each connections as connection (connection.id)}
              <li class="settings-row ai-connection-row">
                <span class="settings-glyph" aria-hidden="true"><AiProviderIcon kind={connection.kind} /></span>
                <div class="settings-row-text">
                  <span class="settings-row-title ai-connection-name">
                    {connection.label}
                    {#if connection.default}<span class="settings-pill">Default</span>{/if}
                  </span>
                  <span class="settings-row-desc ai-connection-meta">{connectionKind(connection)}<span class="ai-mono">{connectionDetail(connection)}</span></span>
                </div>
                {#if pendingRemove === connection.id}
                  <div class="settings-row-control ai-confirm" role="group" aria-busy={removing} aria-label={`Remove ${connection.label}`}>
                    <span class="ai-confirm-text">Remove this connection?</span>
                    <button class="btn btn-ghost btn-sm" type="button" disabled={removing} onclick={() => (pendingRemove = '')}>Cancel</button>
                    <button class="btn btn-secondary btn-danger btn-sm" type="button" disabled={removing} onclick={() => void remove(connection)}>Remove</button>
                  </div>
                {:else}
                  <div class="settings-row-control ai-connection-controls">
                    <div class="ai-connection-model">
                      <AiModelCombobox
                        models={modelsWithCurrent(aiConnectionsStore.models[connection.id] ?? [], connection.model)}
                        value={connection.model}
                        loading={aiConnectionsStore.modelsLoading[connection.id] ?? false}
                        error={aiConnectionsStore.modelsError[connection.id] ?? ''}
                        source={connection.label}
                        ariaLabel={`Model for ${connection.label}`}
                        onOpen={() => void aiConnectionsStore.loadModels(connection.id)}
                        onRetry={() => void aiConnectionsStore.loadModels(connection.id, true)}
                        onChange={value => chooseModel(connection, value)}
                      />
                    </div>
                    <RowMenu label={`${connection.label} options`} items={connectionMenu(connection)} />
                  </div>
                {/if}
              </li>
            {/each}
            {#if waiting}
              <li class="settings-row ai-waiting-row" role="status">
                <BirdSpinner size="0.875rem" />
                <span class="settings-row-text"><span class="settings-row-title">{KIND_LABELS[signIn.kind ?? '']}</span><span class="settings-row-desc">Finish signing in in your browser.</span></span>
                <div class="settings-row-control">
                  <button class="btn btn-secondary btn-sm" type="button" onclick={reopenSignIn}>Reopen browser</button>
                  <button class="btn btn-ghost btn-sm" type="button" onclick={cancelSignIn}>Cancel</button>
                </div>
              </li>
            {/if}
          </ul>
        {:else}
          <div class="settings-group ai-options" aria-label="Connect a model">
            {#each addItems as item (item.kind)}
              {@const browser = item.kind === 'openrouter' || item.kind === 'routerai'}
              {@const pending = waiting && signIn.kind === item.kind}
              <div class="settings-row ai-option">
                <span class="settings-glyph" aria-hidden="true">
                  {@render item.icon()}
                </span>
                <div class="settings-row-text">
                  <span class="settings-row-title">{item.label}</span>
                  {#if pending}
                    <span class="settings-row-desc ai-waiting" role="status"><BirdSpinner size="0.75rem" /> Finish signing in in your browser.</span>
                  {:else}
                    <span class="settings-row-desc">{item.hint}</span>
                  {/if}
                </div>
                <div class="settings-row-control">
                  {#if pending}
                    <button class="btn btn-secondary btn-sm" type="button" onclick={reopenSignIn}>Reopen browser</button>
                    <button class="btn btn-ghost btn-sm" type="button" onclick={cancelSignIn}>Cancel</button>
                  {:else}
                    <button class={browser ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm'} type="button" disabled={starting || waiting} aria-expanded={browser ? undefined : addMode === item.kind} onclick={item.onselect}>
                      {browser ? `Connect ${item.label}` : item.kind === 'key' ? 'Add key' : 'Find local models'}
                    </button>
                  {/if}
                </div>
              </div>
            {/each}
          </div>
        {/if}

        {#if signIn.error}<p class="settings-group-note error" role="alert">{signIn.error}</p>{/if}
        {#if atLimit}
          <p class="settings-group-note ai-limit" role="status">You have {AI_CONNECTION_LIMIT} connections, the most Kurlo keeps. Remove one to add another.</p>
        {/if}

        {#if addMode === 'key'}
          <form class="settings-group ai-form" bind:this={addForm} aria-label="Add an API key" onsubmit={(event) => { event.preventDefault(); void saveKey(); }}>
            <div class="ai-form-head">
              <span class="settings-row-title">Add an API key</span>
              <button class="btn btn-ghost btn-icon btn-sm" type="button" aria-label="Close" onclick={() => { resetKeyForm(); addMode = 'none'; }}>
                <svg width="0.75rem" height="0.75rem" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>
              </button>
            </div>
            <div class="ai-form-row">
              <span class="ai-form-label">Provider</span>
              <Select value={keyKind} options={KEY_KINDS} ariaLabel="Provider" onChange={value => { keyKind = value as KeyKind; keyModels = []; keyModel = ''; keyError = ''; }}>
                {#snippet optionIcon(kind: string)}<AiProviderIcon {kind} />{/snippet}
              </Select>
            </div>
            {#if keyKind === 'compatible'}
              <div class="ai-form-row">
                <label class="ai-form-label" for="ai-key-base-url">Base URL</label>
                <input id="ai-key-base-url" class="field ai-form-input" type="url" spellcheck="false" autocomplete="off" placeholder="https://llm.example.com/v1" bind:value={keyBaseURL} autocorrect="off" autocapitalize="none" />
              </div>
            {/if}
            <div class="ai-form-row">
              <label class="ai-form-label" for="ai-key-value">API key</label>
              <input id="ai-key-value" class="field ai-form-input ai-mono" type="password" spellcheck="false" autocomplete="off" placeholder={KEY_PLACEHOLDERS[keyKind]} bind:value={keyValue} oninput={() => { keyModels = []; }} autocorrect="off" autocapitalize="none" />
            </div>
            {#if keyModels.length}
              <div class="ai-form-row">
                <span class="ai-form-label">Model</span>
                <AiModelCombobox models={keyModels} value={keyModel} ariaLabel="Model" onChange={value => (keyModel = value)} />
              </div>
              <span class="ai-ok ai-form-note" role="status">The key works. {keyModels.length} {keyModels.length === 1 ? 'model' : 'models'} available.</span>
            {/if}
            {#if keyError}<span class="ai-error ai-form-note" role="alert">{keyError}</span>{/if}
            <div class="ai-form-actions">
              <span class="ai-form-hint">Encrypted with your system keychain, never written to workspace files.</span>
              <button class="btn btn-secondary btn-sm" type="button" disabled={keyBusy} onclick={testKey}>{#if keyBusy}<BirdSpinner />{/if}Test</button>
              <button class="btn btn-primary btn-sm" type="submit" disabled={keyBusy}>Save</button>
            </div>
          </form>
        {:else if addMode === 'local'}
          <div class="settings-group ai-form" bind:this={addForm} role="group" aria-label="Local models">
            <div class="ai-form-head">
              <span class="settings-row-title">Local models</span>
              <button class="btn btn-ghost btn-icon btn-sm" type="button" aria-label="Close" onclick={() => (addMode = 'none')}>
                <svg width="0.75rem" height="0.75rem" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>
              </button>
            </div>
            {#if localBusy && !localSearched}
              <span class="ai-waiting" role="status"><BirdSpinner size="0.875rem" /> Looking for Ollama and LM Studio…</span>
            {:else if localSearched && !localServers.length}
              <span class="ai-option-text">No Ollama or LM Studio found on this machine. Start one, or enter the URL of an OpenAI-compatible server.</span>
            {/if}
            {#each localServers as server (server.baseUrl)}
              <div class="ai-local-server">
                <span class="ai-ok">{server.name} <span class="ai-mono">{server.baseUrl}</span></span>
                {#if server.models.length}
                  <div class="ai-form-row">
                    <span class="ai-form-label">Model</span>
                    <AiModelCombobox models={server.models} value={localChoice[server.baseUrl] ?? ''} ariaLabel={`${server.name} model`} onChange={value => (localChoice = { ...localChoice, [server.baseUrl]: value })} />
                    <button class="btn btn-primary btn-sm" type="button" onclick={() => useLocal(server.name, server.baseUrl, localChoice[server.baseUrl] ?? '')}>Use</button>
                  </div>
                {:else}
                  <span class="ai-option-text">This server has no models yet. Pull one, then search again.</span>
                {/if}
              </div>
            {/each}
            <div class="ai-form-row">
              <label class="ai-form-label" for="ai-local-url">Server URL</label>
              <input id="ai-local-url" class="field ai-form-input" type="url" spellcheck="false" autocomplete="off" placeholder="http://127.0.0.1:8080/v1" bind:value={localManualURL} autocorrect="off" autocapitalize="none" />
              <button class="btn btn-secondary btn-sm" type="button" disabled={localBusy || !localManualURL.trim()} onclick={checkManualLocal}>Check</button>
            </div>
            {#if localManualModels.length}
              <div class="ai-form-row">
                <span class="ai-form-label">Model</span>
                <AiModelCombobox models={localManualModels} value={localManualModel} ariaLabel="Model" onChange={value => (localManualModel = value)} />
                <button class="btn btn-primary btn-sm" type="button" onclick={() => useLocal('Local model', localManualURL, localManualModel)}>Use</button>
              </div>
            {/if}
            {#if localError}<span class="ai-error ai-form-note" role="alert">{localError}</span>{/if}
            <div class="ai-form-actions">
              <button class="btn btn-secondary btn-sm" type="button" disabled={localBusy} onclick={findLocal}>{#if localBusy}<BirdSpinner />{/if}Search again</button>
            </div>
          </div>
        {/if}
      </section>

      <AgentMcpSettings />
    {:else}
      <div class="settings-block">
        {#if view === 'codex'}<CodexConnectionSettings />{:else}<ClaudeConnectionSettings />{/if}
      </div>
    {/if}
  {/if}
</div>

<style>
  .ai-mono { font-family: var(--font-mono); font-size: var(--text-caption); }
  .ai-error { color: var(--danger); font-size: var(--text-label); line-height: 1.45; overflow-wrap: anywhere; }
  .ai-ok { color: var(--s2xx); font-size: var(--text-label); }
  .ai-waiting { display: inline-flex; align-items: center; gap: var(--space-1-5); }
  .ai-option-text { color: var(--text-2); font-size: var(--text-label); line-height: 1.5; }
  .ai-loading { gap: var(--space-2); color: var(--text-2); font-size: var(--text-label); }

  .ai-agent-cards {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(10.5rem, 1fr));
    gap: var(--space-2);
  }
  .ai-agent-card {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: var(--space-0-5);
    min-width: 0;
    padding: var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-xl);
    background: var(--bg);
    color: var(--text);
    font: inherit;
    text-align: left;
    cursor: pointer;
    transition: border-color var(--dur-fast), background var(--dur-fast);
  }
  .ai-agent-card:hover { background: var(--hover); }
  .ai-agent-card:focus-visible { outline: var(--focus-outline); outline-offset: 1px; }
  .ai-agent-card-head { display: flex; align-items: center; gap: var(--space-2); margin-bottom: var(--space-2); }
  .ai-agent-card-go { margin-left: auto; color: var(--text-3); display: inline-flex; }
  .ai-agent-card:hover .ai-agent-card-go { color: var(--text-2); }
  .ai-agent-glyph { width: 1.75rem; height: 1.75rem; }
  .ai-agent-glyph-kurlo { background: var(--accent-dim); color: var(--accent-badge-text); }
  .ai-agent-glyph-claude { background: var(--claude-tile); color: #d97757; }
  .ai-agent-glyph-codex { background: var(--text); color: var(--bg); }
  .ai-agent-card-name { font-size: var(--text-body); font-weight: var(--weight-medium); }
  .ai-agent-card-status { display: flex; align-items: center; gap: var(--space-1-5); min-width: 0; color: var(--text-2); font-size: var(--text-label); }
  .ai-agent-card-status-text, .ai-agent-card-detail { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ai-agent-card-detail { color: var(--text-3); font-size: var(--text-caption); }
  .ai-dot { flex: 0 0 auto; width: 0.4375rem; height: 0.4375rem; border-radius: var(--radius-full); background: var(--text-3); }
  .ai-dot-ok { background: var(--s2xx); }
  .ai-dot-warn { background: var(--s4xx); }
  .ai-dot-error { background: var(--danger); }
  .ai-dot-off { background: transparent; box-shadow: inset 0 0 0 1.5px var(--text-3); }

  .ai-section-head { display: flex; align-items: center; justify-content: space-between; gap: var(--space-2); min-height: var(--control-md); }
  .ai-section-sub { margin-left: var(--space-1); color: var(--text-3); font-weight: var(--weight-regular); }

  .ai-connection-name { display: inline-flex; align-items: center; gap: var(--space-1-5); }
  .ai-connection-meta { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ai-connection-row .settings-row-text { flex-basis: 9rem; }
  .ai-connection-controls { flex-wrap: nowrap; gap: var(--space-1); }
  .ai-connection-model { display: flex; width: 14rem; max-width: 100%; min-width: 0; }
  .ai-connection-model :global(.ai-combo) { flex: 1; min-width: 0; }
  .ai-confirm { gap: var(--space-1); }
  .ai-confirm-text { margin-right: var(--space-1); color: var(--text-2); font-size: var(--text-label); }
  .ai-waiting-row { gap: var(--space-3); }

  .ai-models .settings-glyph { --provider-icon-size: 1.25rem; }

  .ai-form {
    gap: var(--space-2-5);
    padding: var(--space-3);
  }
  .ai-form-head { display: flex; align-items: center; justify-content: space-between; margin: calc(var(--space-1) * -1) 0 0; }
  .ai-form-row { display: flex; align-items: center; gap: var(--space-2-5); }
  .ai-form-label { flex: 0 0 6rem; color: var(--text-2); font-size: var(--text-label); }
  .ai-form-input { flex: 1; min-width: 0; }
  .ai-form-row :global(.ai-combo) { flex: 1; }
  .ai-form-note { padding-left: calc(6rem + var(--space-2-5)); }
  .ai-form-actions { display: flex; align-items: center; justify-content: flex-end; gap: var(--space-1-5); }
  .ai-form-hint { flex: 1; min-width: 0; color: var(--text-3); font-size: var(--text-caption); }
  .ai-local-server { display: flex; flex-direction: column; gap: var(--space-2); padding-bottom: var(--space-2-5); border-bottom: 1px solid var(--border-subtle); }

  .ai-crumbs { display: flex; align-items: center; gap: var(--space-2); color: var(--text-3); }
  .ai-crumbs :global(.chevron) { flex: 0 0 auto; }
  .ai-back { margin: 0; padding: 0; border: 0; background: none; color: inherit; font: inherit; letter-spacing: inherit; line-height: inherit; cursor: pointer; border-radius: var(--radius-sm); }
  .ai-back:hover { color: var(--text); }
  .ai-back:focus-visible { outline: var(--focus-outline); outline-offset: 2px; }
  .ai-crumb-current { color: var(--text); }
</style>
