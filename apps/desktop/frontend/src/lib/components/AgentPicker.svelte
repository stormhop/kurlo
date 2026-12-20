<script lang="ts">
  import Chevron from './Chevron.svelte';
  import BirdSpinner from './BirdSpinner.svelte';
  import AddCloseIcon from './AddCloseIcon.svelte';
  import AgentGlyph from './AgentGlyph.svelte';
  import { tick } from 'svelte';
  import { vm } from '../stores/app.svelte';
  import { agentNavigation, agentStoreFor, codexAgentStore, claudeAgentStore, agentStore as kurloAgentStore, switchAgent } from '../stores/agent.svelte';
  import { claudeConnectionStore as claude } from '../stores/claude.svelte';
  import { codexConnectionStore } from '../stores/codex.svelte';
  import { aiConnectionsStore } from '../stores/aiConnections.svelte';
  import KurloGlyph from './KurloGlyph.svelte';
  import AiProviderIcon from './AiProviderIcon.svelte';

  let { disabled = false }: { disabled?: boolean } = $props();

  let open = $state(false);
  let trigger = $state<HTMLButtonElement>();
  let panel = $state<HTMLDivElement>();
  let panelStyle = $state('');

  function placePanel() {
    if (!trigger) return;
    if (trigger.closest('[inert]')) {
      close(false);
      return;
    }
    const main = trigger.closest('.agent-main')?.getBoundingClientRect();
    const anchor = trigger.getBoundingClientRect();
    const rem = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
    const gap = rem * 0.5;
    const left = Math.max(0, main?.left ?? 0) + gap;
    const right = Math.min(window.innerWidth, main?.right ?? window.innerWidth) - gap;
    const width = Math.max(0, Math.min(26 * rem, right - left));
    const edge = Math.min(right, Math.max(left + width, anchor.right));
    const above = anchor.top - Math.max(0, main?.top ?? 0) - 2 * gap;
    const below = Math.min(window.innerHeight, main?.bottom ?? window.innerHeight) - anchor.bottom - 2 * gap;
    const side = above >= below ? 'bottom' : 'top';
    const height = Math.max(0, above, below);
    panelStyle = `right:${anchor.right - edge}px;width:${width}px;${side}:calc(100% + ${gap}px);--picker-space:${height}px;`;
  }

  $effect(() => {
    if (!open || !panel || !trigger) return;
    const observer = new ResizeObserver(placePanel);
    observer.observe(trigger);
    for (const selector of ['.agent-main', '.agent-composer', '.agent-composer-actions']) {
      const area = trigger.closest(selector);
      if (area) observer.observe(area);
    }
    window.addEventListener('resize', placePanel);
    placePanel();
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', placePanel);
    };
  });

  const store = $derived(agentStoreFor(agentNavigation.mode));
  const codex = $derived(codexConnectionStore.status);
  const codexReady = $derived(codex.connected);
  const connections = $derived(aiConnectionsStore.list);
  const lockedMode = $derived(store.activeChatId ? agentNavigation.mode : null);
  const codexModelId = $derived(codexAgentStore.model || codex.model);
  const codexModel = $derived(codex.models.find(model => model.id === codexModelId));
  const connection = $derived(connections.find(item => item.id === kurloAgentStore.connectionId) ?? aiConnectionsStore.defaultConnection);
  const external = $derived(agentNavigation.mode === 'external');
  const usingClaude = $derived(agentNavigation.mode === 'claude');
  const kurloModel = $derived(kurloAgentStore.model || connection?.model || '');
  let modelQuery = $state('');
  const claudeModelId = $derived(claudeAgentStore.model || claude.status.model);
  const claudeModel = $derived(claude.models.find(model => model.id === claudeModelId));

  type ModelChoice = { id: string; name: string; weakTools?: boolean };
  type ModelSource = {
    label: string;
    models: ModelChoice[];
    chosen: string;
    defaultId: string;
    pick: (id: string) => void;
    loading?: boolean;
    error?: string;
    retry?: () => void;
  };

  const source = $derived.by((): ModelSource | null => {
    if (external) {
      if (!codexReady) return null;
      return { label: 'Codex', models: codex.models, chosen: codexModelId, defaultId: codex.model, pick: pickCodexModel };
    }
    if (usingClaude) {
      if (!claude.usable) return null;
      return { label: 'Claude Code', models: claude.models, chosen: claudeModelId, defaultId: claude.status.model, pick: pickClaudeModel };
    }
    if (!connection) return null;
    const id = connection.id;
    const models = aiConnectionsStore.models[id] ?? [];
    return {
      label: connection.label, models, chosen: kurloModel, defaultId: connection.model, pick: pickKurloModel,
      loading: !models.length && aiConnectionsStore.modelsLoading[id],
      error: !models.length ? aiConnectionsStore.modelsError[id] : '',
      retry: () => void aiConnectionsStore.loadModels(id, true),
    };
  });

  const models = $derived.by((): ModelChoice[] => {
    if (!source) return [];
    const { chosen, models } = source;
    if (usingClaude || !chosen || models.some(model => model.id === chosen)) return models;
    return [{ id: chosen, name: chosen }, ...models];
  });

  const filteredModels = $derived.by(() => {
    const terms = modelQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return terms.length ? models.filter(model => terms.every(term => `${model.name} ${model.id}`.toLowerCase().includes(term))) : models;
  });

  const summary = $derived(external
    ? codexModel?.name || codexModelId || 'Codex'
    : usingClaude ? claudeModel?.name || claudeModelId || 'Claude Code' : connection ? (kurloModel || connection.label) : 'No model');

  function reveal(item: Element | null | undefined) {
    if (!item) return;
    const list = item.closest<HTMLElement>('.agent-pick-sources, .agent-model-list');
    if (!list) return;
    const row = item.getBoundingClientRect();
    const bounds = list.getBoundingClientRect();
    const padding = item.classList.contains('agent-pick-connection') ? 4 : 0;
    if (row.top < bounds.top + padding) list.scrollTop += Math.floor(row.top - bounds.top) - padding;
    else if (row.bottom > bounds.bottom - padding) list.scrollTop += Math.ceil(row.bottom - bounds.bottom) + padding;
  }

  function revealOnResize(node: HTMLElement) {
    const observer = new ResizeObserver(() => {
      const current = document.activeElement;
      reveal(current instanceof HTMLElement && node.contains(current) ? current : node.querySelector('.selected'));
    });
    observer.observe(node);
    return { destroy: () => observer.disconnect() };
  }

  $effect(() => {
    if (!open || !panel) return;
    const root = panel;
    const query = modelQuery;
    const selected = source?.chosen;
    const count = filteredModels.length;
    void tick().then(() => {
      if (!query) reveal(root.querySelector('.agent-pick-connection.selected'));
      const list = root.querySelector<HTMLElement>('.agent-model-list');
      if (!list) return;
      if (query || !selected || !count) list.scrollTop = 0;
      else reveal(list.querySelector('.agent-model-option.selected'));
    });
  });

  async function focusSearch() {
    await tick();
    panel?.querySelector<HTMLInputElement>('.agent-model-search input')?.focus({ preventScroll: true });
  }

  async function toggle() {
    open = !open;
    if (!open) return;
    modelQuery = '';
    if (!external && !usingClaude && connection) void aiConnectionsStore.loadModels(connection.id);
    await tick();
    const current = panel?.querySelector<HTMLButtonElement>('.agent-model-option[aria-checked="true"]:not(:disabled)') ?? panel?.querySelector<HTMLButtonElement>('[data-pick][aria-checked="true"]:not(:disabled)') ?? panel?.querySelector<HTMLButtonElement>('[data-pick]:not(:disabled)');
    current?.focus({ preventScroll: true });
    reveal(current);
  }

  function close(focusTrigger = true) {
    open = false;
    if (focusTrigger) trigger?.focus({ preventScroll: true });
  }

  function pickCodex() {
    switchAgent('external');
    modelQuery = '';
    void focusSearch();
  }

  function pickCodexModel(id: string) {
    switchAgent('external');
    codexAgentStore.model = id;
    const next = codex.models.find(model => model.id === id);
    if (!(next?.efforts ?? []).includes(codexAgentStore.effort)) codexAgentStore.effort = '';
    close();
  }

  function pickClaude() {
    switchAgent('claude');
    modelQuery = '';
    void focusSearch();
  }

  function pickClaudeModel(id: string) {
    switchAgent('claude');
    claudeAgentStore.model = id === claude.status.model ? '' : id;
    close();
  }

  function pickConnection(id: string) {
    switchAgent('kurlo');
    if (kurloAgentStore.connectionId !== id) kurloAgentStore.model = '';
    kurloAgentStore.connectionId = id;
    modelQuery = '';
    void aiConnectionsStore.loadModels(id);
    void focusSearch();
  }

  function pickKurloModel(id: string) {
    switchAgent('kurlo');
    if (connection) kurloAgentStore.connectionId = connection.id;
    kurloAgentStore.model = id === connection?.model ? '' : id;
    close();
  }

  function manage(intent: '' | 'key' = '') {
    close(false);
    aiConnectionsStore.intent = intent;
    aiConnectionsStore.reveal = agentNavigation.mode === 'external' ? 'codex' : agentNavigation.mode === 'claude' ? 'claude' : intent ? 'kurlo' : '';
    vm.openSettings('ai');
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close();
      return;
    }
    if (event.key === 'Enter' && event.target instanceof HTMLInputElement && !event.isComposing) {
      event.preventDefault();
      const choice = modelQuery.trim() ? filteredModels[0] : filteredModels.find(model => model.id === source?.chosen) ?? filteredModels[0];
      if (choice && source && !source.loading && !source.error) source.pick(choice.id);
      return;
    }
    if ((event.key === 'Home' || event.key === 'End') && event.target instanceof HTMLElement && event.target.matches('.agent-model-option')) {
      event.preventDefault();
      const target = panel?.querySelector<HTMLButtonElement>(event.key === 'Home' ? '.agent-model-option:first-child' : '.agent-model-option:last-child');
      target?.focus({ preventScroll: true });
      reveal(target);
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const items = Array.from(panel?.querySelectorAll<HTMLButtonElement>('[data-pick]:not(:disabled)') ?? []);
    if (!items.length) return;
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = event.key === 'ArrowDown' ? (index + 1) % items.length : (index - 1 + items.length) % items.length;
    items[next]?.focus({ preventScroll: true });
    reveal(items[next]);
  }

  function onFocusOut(event: FocusEvent) {
    if (event.relatedTarget instanceof Node && event.currentTarget instanceof HTMLElement && !event.currentTarget.contains(event.relatedTarget)) close(false);
  }

  function onWindowPointerDown(event: PointerEvent) {
    if (!open) return;
    const target = event.target;
    if (target instanceof Element && target.closest('.agent-picker')) return;
    open = false;
  }
</script>

<svelte:window onpointerdown={onWindowPointerDown} />

{#snippet check()}
  <svg class="agent-pick-check" width="0.75rem" height="0.75rem" viewBox="0 0 12 12" fill="none" aria-hidden="true"><path d="M2.5 6.5 5 9l4.5-6" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>
{/snippet}

<div class="agent-picker" onfocusout={onFocusOut}>
  <button
    class="agent-picker-trigger"
    class:open
    type="button"
    bind:this={trigger}
    aria-haspopup="dialog"
    aria-expanded={open}
    aria-label={`Agent: ${external ? 'Codex' : usingClaude ? 'Claude Code' : 'Kurlo agent'} · ${summary}`}
    onclick={() => void toggle()}
    {disabled}
  >
    {#if external || usingClaude}
      <span class="agent-glyph agent-glyph-codex" class:agent-glyph-claude={usingClaude} aria-hidden="true"><AgentGlyph driver={usingClaude ? 'claude-code' : 'codex'} /></span>
      <span class="agent-picker-name">{usingClaude ? 'Claude Code' : 'Codex'}</span>
    {:else}
      <span class="agent-glyph agent-glyph-kurlo" aria-hidden="true"><KurloGlyph size="0.8125rem" /></span>
    {/if}
    <span class="agent-picker-summary">{summary}</span>
    <Chevron class="agent-picker-chevron" />
  </button>

  {#if open}
    <div class="agent-picker-panel" role="dialog" aria-label="Choose agent and model" tabindex="-1" bind:this={panel} onkeydown={onKeydown} style={panelStyle}>
      <div class="agent-pick-sources" use:revealOnResize>
        <div class="agent-pick-section">
          <span class="agent-pick-label">On this computer</span>
          {#if codexReady}
            <div role="radiogroup" aria-label="Codex">
              <button class="menu-item agent-pick-option agent-pick-connection" class:selected={external} type="button" role="radio" aria-checked={external} data-pick disabled={lockedMode !== null && lockedMode !== 'external'} onclick={pickCodex}>
                <span class="agent-glyph agent-glyph-codex agent-glyph-lg" aria-hidden="true"><AgentGlyph driver="codex" size="1rem" /></span>
                <span class="agent-pick-text">
                  <span class="agent-pick-title">Codex</span>
                  <span class="agent-pick-meta">{external ? (codexModel?.name || codexModelId || codex.account || 'Signed in') : (codex.account || 'Signed in')}</span>
                </span>
                <span class="agent-pick-state" class:agent-pick-state-error={Boolean(codex.error)}><span class="agent-dot" class:agent-dot-ok={!codex.error}></span>{codex.error ? 'Unavailable' : 'Ready'}</span>
                {#if external}{@render check()}{/if}
              </button>
            </div>
          {:else}
            <div class="agent-pick-agent">
              <span class="agent-glyph agent-glyph-codex agent-glyph-lg" aria-hidden="true"><AgentGlyph driver="codex" size="1rem" /></span>
              <span class="agent-pick-text">
                <span class="agent-pick-title">Codex</span>
                <span class="agent-pick-meta">{#if codex.installed}Not connected{:else if codexConnectionStore.loaded}Not installed{:else}<BirdSpinner size="0.875rem" label="Checking Codex" />{/if}</span>
              </span>
              <button class="btn btn-secondary btn-xs" type="button" data-pick onclick={() => manage()}>Connect</button>
            </div>
          {/if}
          {#if claude.usable}
            <div role="radiogroup" aria-label="Claude Code">
              <button class="menu-item agent-pick-option agent-pick-connection" class:selected={usingClaude} type="button" role="radio" aria-checked={usingClaude} data-pick disabled={lockedMode !== null && lockedMode !== 'claude'} onclick={pickClaude}>
                <span class="agent-glyph agent-glyph-codex agent-glyph-claude agent-glyph-lg" aria-hidden="true"><AgentGlyph driver="claude-code" size="1rem" /></span>
                <span class="agent-pick-text">
                  <span class="agent-pick-title">Claude Code</span>
                  <span class="agent-pick-meta">{usingClaude ? (claudeModel?.name || claudeModelId || claude.status.account) : (claude.status.account || 'Signed in')}</span>
                </span>
                <span class="agent-pick-state"><span class="agent-dot agent-dot-ok"></span>Ready</span>
                {#if usingClaude}{@render check()}{/if}
              </button>
            </div>
          {:else}
            <div class="agent-pick-agent">
              <span class="agent-glyph agent-glyph-codex agent-glyph-claude agent-glyph-lg" aria-hidden="true"><AgentGlyph driver="claude-code" size="1rem" /></span>
              <span class="agent-pick-text"><span class="agent-pick-title">Claude Code</span><span class="agent-pick-meta">{#if !claude.loaded}<BirdSpinner size="0.875rem" label="Checking Claude Code" />{:else}{claude.status.authenticated ? 'Not connected' : claude.status.installed ? 'Not signed in' : 'Not installed'}{/if}</span></span>
              <button class="btn btn-secondary btn-xs" type="button" data-pick onclick={() => manage()}>Connect</button>
            </div>
          {/if}
        </div>

        <div class="agent-pick-section">
          <span class="agent-pick-label agent-pick-label-kurlo"><KurloGlyph size="0.75rem" />Kurlo agent · any model</span>
          {#if connections.length}
            <div role="radiogroup" aria-label="Kurlo agent model">
              {#each connections as item (item.id)}
                {@const selected = !external && !usingClaude && item.id === connection?.id}
                <button class="menu-item agent-pick-option agent-pick-connection" class:selected type="button" role="radio" aria-checked={selected} data-pick disabled={lockedMode !== null && lockedMode !== 'kurlo'} onclick={() => pickConnection(item.id)}>
                  <span class="agent-glyph agent-glyph-lg agent-glyph-kind" aria-hidden="true"><AiProviderIcon kind={item.kind} /></span>
                  <span class="agent-pick-text">
                    <span class="agent-pick-title">{item.label}</span>
                    <span class="agent-pick-meta">{(selected ? kurloModel : item.model) || 'Choose a model'}</span>
                  </span>
                  {#if item.default}<span class="agent-pick-badge">Default</span>{/if}
                  {#if selected}{@render check()}{/if}
                </button>
              {/each}
            </div>
          {:else}
            <button class="menu-item agent-pick-option" type="button" data-pick onclick={() => manage('key')}>
              <span class="agent-glyph agent-glyph-lg agent-glyph-kind" aria-hidden="true"><AddCloseIcon add /></span>
              <span class="agent-pick-text">
                <span class="agent-pick-title">Add a model</span>
                <span class="agent-pick-meta">OpenRouter, RouterAI, an API key or a local model</span>
              </span>
            </button>
          {/if}
        </div>
      </div>

      {#if source}
        {@const current = source}
        <div class="agent-pick-models">
          <label class="agent-model-search">
            <svg width="0.75rem" height="0.75rem" viewBox="0 0 13 13" fill="none" aria-hidden="true"><circle cx="5.8" cy="5.8" r="3.8" stroke="currentColor" stroke-width="1.3"/><path d="M8.7 8.7l2.7 2.7" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/></svg>
            <input type="search" bind:value={modelQuery} placeholder={`Filter ${current.label} models…`} aria-label={`Filter ${current.label} models`} spellcheck="false" data-pick autocomplete="off" autocorrect="off" autocapitalize="none" />
            {#if models.length && !current.loading && !current.error}
              <span class="agent-model-count" aria-hidden="true">{modelQuery ? `${filteredModels.length} / ${models.length}` : models.length}</span>
            {/if}
          </label>
          {#if current.loading}
            <span class="agent-model-note"><BirdSpinner size="1.125rem" label="Loading models" /></span>
          {:else if current.error}
            <span class="agent-model-note agent-model-error" role="alert">{current.error} <button class="btn-link" type="button" onclick={current.retry}>Retry</button></span>
          {:else}
            {@const tabStop = filteredModels.find(model => model.id === current.chosen) ?? filteredModels[0]}
            <div
              class="agent-model-list"
              role="radiogroup"
              tabindex="-1"
              aria-label={`${current.label} model`}
              use:revealOnResize
              style:--model-count={Math.max(1, Math.min(6, models.length))}
            >
              {#each filteredModels as model (model.id)}
                {@const chosen = model.id === current.chosen}
                <button
                  class="menu-item agent-pick-option agent-model-option"
                  class:selected={chosen}
                  type="button"
                  role="radio"
                  aria-checked={chosen}
                  tabindex={model === tabStop ? 0 : -1}
                  data-pick
                  onclick={() => current.pick(model.id)}
                >
                  <span class="agent-pick-title">{model.name || model.id}</span>
                  {#if model.name && model.name !== model.id}<span class="sr-only">{model.id}</span>{/if}
                  {#if model.weakTools}<span class="agent-pick-badge">No tools</span>{/if}
                  {#if model.id === current.defaultId}<span class="agent-pick-meta">Default</span>{/if}
                  {#if chosen}{@render check()}{/if}
                </button>
              {:else}
                <span class="agent-model-note">{models.length ? 'No model matches.' : 'This connection listed no models.'}</span>
              {/each}
            </div>
          {/if}
        </div>
      {/if}

      {#if lockedMode}
        <p class="agent-pick-note">Start a new chat to switch to another agent.</p>
      {/if}

      <div class="agent-pick-footer">
        <button class="btn-link agent-pick-manage" type="button" onclick={() => manage()}>Manage connections</button>
      </div>
    </div>
  {/if}
</div>

<style>
  .agent-picker {
    position: relative;
    min-width: 0;
    flex: 1 1 auto;
  }
  .agent-picker-trigger {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1-5);
    width: 100%;
    max-width: 100%;
    min-width: 0;
    height: var(--control-md);
    padding: 0 var(--space-2) 0 var(--space-1);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--bg);
    color: var(--text);
    font: inherit;
    font-size: var(--text-label);
    cursor: pointer;
    transition: background var(--dur-fast), border-color var(--dur-fast), box-shadow var(--dur-fast);
  }
  .agent-picker-trigger:hover:not(:disabled) {
    background: var(--hover);
  }
  .agent-picker-trigger.open {
    border-color: var(--accent);
    box-shadow: var(--focus-ring);
  }
  .agent-picker-trigger:disabled {
    opacity: var(--opacity-disabled);
    cursor: not-allowed;
  }
  .agent-picker-name {
    font-weight: var(--weight-medium);
    white-space: nowrap;
  }
  .agent-picker-summary {
    min-width: 0;
    overflow: hidden;
    color: var(--text-2);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  :global(.agent-picker-chevron) {
    flex: 0 0 auto;
    color: var(--text-3);
  }
  @container agent-main (max-width: 34rem) {
    .agent-picker-name {
      display: none;
    }
  }
  .agent-glyph {
    display: inline-flex;
    flex: 0 0 auto;
    align-items: center;
    justify-content: center;
    width: 1.125rem;
    height: 1.125rem;
    border-radius: var(--radius-sm);
    font-family: var(--font-mono);
    font-size: 0.5625rem;
    font-weight: var(--weight-semibold);
    line-height: 1;
  }
  .agent-glyph-lg {
    width: 1.5rem;
    height: 1.5rem;
    border-radius: var(--radius-md);
    font-size: var(--text-micro);
  }
  .agent-glyph-codex {
    background: var(--text);
    color: var(--bg);
  }
  .agent-glyph-claude {
    background: var(--claude-tile);
  }
  .agent-glyph-kurlo {
    background: var(--accent-dim);
    color: var(--accent-badge-text);
  }
  .agent-glyph-kind {
    background: var(--elevated);
    color: var(--text-2);
  }
  .agent-picker-panel {
    position: absolute;
    z-index: 150;
    display: flex;
    flex-direction: column;
    max-height: min(34rem, var(--picker-space));
    overflow: clip;
    border: 1px solid var(--border);
    border-radius: var(--radius-xl);
    background: var(--modal-bg);
    box-shadow: var(--shadow-popover);
  }
  .agent-picker-panel:focus {
    outline: none;
  }
  .agent-pick-sources {
    flex: 1 1 auto;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    scrollbar-gutter: stable;
  }
  .agent-pick-section {
    display: flex;
    flex-direction: column;
    padding: var(--space-1-5);
  }
  .agent-pick-section + .agent-pick-section {
    border-top: 1px solid var(--border);
  }
  .agent-pick-label {
    padding: var(--space-1) var(--space-2) var(--space-1);
    color: var(--text-3);
    font-size: var(--text-caption);
    font-weight: var(--weight-medium);
  }
  .agent-pick-label-kurlo {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1-5);
  }
  .agent-pick-label-kurlo :global(.kurlo-glyph) {
    color: var(--accent-text);
  }
  .agent-pick-agent {
    display: flex;
    align-items: center;
    gap: var(--space-2-5);
    padding: var(--space-1-5) var(--space-2);
  }
  .agent-pick-text {
    display: flex;
    flex: 1 1 auto;
    flex-direction: column;
    min-width: 0;
  }
  .agent-pick-title {
    min-width: 0;
    overflow: hidden;
    color: var(--text);
    font-size: var(--text-body);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .agent-pick-meta {
    min-width: 0;
    overflow: hidden;
    color: var(--text-3);
    font-size: var(--text-caption);
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .agent-pick-state {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1);
    color: var(--s2xx);
    font-size: var(--text-caption);
  }
  .agent-pick-state-error {
    color: var(--s5xx);
  }
  .agent-dot {
    width: 0.4375rem;
    height: 0.4375rem;
    border-radius: var(--radius-full);
    background: currentColor;
  }
  .agent-dot-ok {
    background: var(--s2xx);
  }
  .agent-pick-option {
    gap: var(--space-2-5);
    min-height: var(--control-lg);
    padding: var(--space-1) var(--space-2);
    border-radius: var(--radius-md);
  }
  .agent-pick-option.selected {
    background: var(--accent-dim);
  }
  .agent-pick-option:focus-visible {
    box-shadow: inset 0 0 0 1px var(--accent-border-48);
  }
  .agent-pick-state, .agent-pick-agent > .btn, .agent-model-option > .agent-pick-meta {
    flex: none;
  }
  .agent-pick-connection, .agent-pick-agent {
    min-height: 2.5rem;
  }
  .agent-pick-option > .agent-pick-title {
    flex: 1 1 auto;
  }
  .agent-pick-check {
    flex: 0 0 auto;
    margin-left: auto;
    color: var(--accent-text);
  }
  .agent-pick-badge {
    flex: 0 0 auto;
    padding: 0 var(--space-1-5);
    border-radius: var(--radius-sm);
    background: var(--elevated);
    color: var(--text-2);
    font-size: var(--text-caption);
    line-height: 1.5;
  }
  .agent-pick-models {
    display: flex;
    flex-direction: column;
    flex: none;
    --model-area: min(14rem, var(--picker-space) * 0.47);
    max-height: var(--model-area);
    min-height: 0;
    gap: var(--space-1);
    padding: var(--space-2) var(--space-1-5) var(--space-1-5);
    border-top: 1px solid var(--border);
    background: var(--bg);
  }
  .agent-model-search {
    display: flex;
    align-items: center;
    gap: var(--space-1-5);
    flex: none;
    height: var(--control-lg);
    margin: 0 var(--space-1) var(--space-0-5);
    padding: 0 var(--space-2);
    border: 1px solid var(--border);
    border-radius: var(--radius-md);
    background: var(--bg);
    color: var(--text-3);
  }
  .agent-model-search:focus-within {
    border-color: var(--accent);
    box-shadow: var(--focus-ring);
  }
  .agent-model-search input {
    flex: 1;
    min-width: 0;
    border: none;
    outline: none;
    background: transparent;
    color: var(--text);
    font: inherit;
    font-size: var(--text-label);
    text-overflow: ellipsis;
  }
  .agent-model-search input::placeholder {
    color: var(--text-3);
    opacity: 1;
  }
  .agent-model-count {
    flex: none;
    min-width: 10ch;
    text-align: right;
    color: var(--text-3);
    font-size: var(--text-caption);
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }
  .agent-model-list {
    position: relative;
    display: flex;
    flex-direction: column;
    min-height: 0;
    height: calc(var(--model-count, 1) * var(--control-md));
    max-height: round(down, max(var(--control-md), var(--model-area) - var(--control-lg) - var(--space-5) - 1px), var(--control-md));
    overflow-y: auto;
    overflow-x: hidden;
    scrollbar-gutter: stable;
  }
  .agent-model-option {
    flex: none;
    min-height: var(--control-md);
    padding-inline: var(--space-2-5);
  }
  .agent-model-note {
    min-height: 0;
    color: var(--text-3);
    overflow: auto;
    overflow-wrap: anywhere;
    padding: var(--space-1-5) var(--space-2);
  }
  .agent-model-error {
    color: var(--danger);
    font-size: var(--text-caption);
  }
  .agent-pick-note {
    flex: none;
    margin: 0;
    padding: var(--space-2) var(--space-3);
    border-top: 1px solid var(--border-subtle);
    color: var(--text-3);
    font-size: var(--text-caption);
  }
  .agent-pick-footer {
    display: flex;
    flex: none;
    align-items: center;
    padding: var(--space-2) var(--space-3);
    border-top: 1px solid var(--border);
    background: var(--surface);
  }
  .agent-pick-manage {
    font-size: var(--text-label);
  }
</style>
