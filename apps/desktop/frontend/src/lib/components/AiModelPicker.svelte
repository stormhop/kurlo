<script module lang="ts">
  import { SvelteSet } from 'svelte/reactivity';

  const autoLoaded = new SvelteSet<string>();
</script>

<script lang="ts">
  import AiProviderIcon from './AiProviderIcon.svelte';
  import Chevron from './Chevron.svelte';
  import CheckIcon from './CheckIcon.svelte';
  import BirdSpinner from './BirdSpinner.svelte';
  import { tick } from 'svelte';
  import { editorVm } from '../stores/editorVm';
  import type { RequestFileDraft } from '../requestFileDraft.svelte';
  import { aiPresetFor, AI_PRESETS, type AiPresetId } from '../stores/features/ai';
  import { aiConnectionsStore } from '../stores/aiConnections.svelte';

  const vm = editorVm();

  let { fileDraft }: { fileDraft?: RequestFileDraft } = $props();
  let open = $state(false);
  let modelInput = $state<HTMLInputElement>();
  let triggerEl = $state<HTMLButtonElement>();
  let wrapEl = $state<HTMLDivElement>();

  const url = $derived(fileDraft?.barValue('url', vm.url) ?? vm.url);
  const provider = $derived(fileDraft?.barValue('aiProvider', vm.aiProvider, 'openai') ?? vm.aiProvider);
  const modelName = $derived(fileDraft?.barValue('aiModel', vm.aiModel) ?? vm.aiModel);
  const connectionId = $derived(fileDraft?.barValue('aiConnectionId', vm.aiConnectionId) ?? vm.aiConnectionId);
  const preset = $derived(fileDraft ? aiPresetFor(url, provider) : vm.aiCurrentPreset());
  const canLoadModels = $derived(!fileDraft || (fileDraft.ready && !fileDraft.dirty && vm.requestType === 'ai'));
  const usesConnection = $derived(preset.id === 'kurlo');
  const connection = $derived((connectionId ? aiConnectionsStore.list.find(item => item.id === connectionId) : null) ?? aiConnectionsStore.defaultConnection);
  const shownModel = $derived(usesConnection ? (connection?.model ?? '') : modelName.trim());

  $effect(() => {
    if (usesConnection) void aiConnectionsStore.refresh();
  });
  const models = $derived(url === vm.url && provider === vm.aiProvider ? vm.aiModelOptions() : []);
  const filter = $derived(modelName.trim().toLowerCase());
  const visibleModels = $derived(
    filter && !models.includes(modelName.trim()) ? models.filter(model => model.toLowerCase().includes(filter)) : models,
  );

  $effect(() => {
    if (!open || !modelName || !models.includes(modelName)) return;
    const root = wrapEl;
    void tick().then(() => root?.querySelector('.ai-model-options .active')?.scrollIntoView({ block: 'nearest' }));
  });

  function autoLoadModels(allow = true) {
    if (!canLoadModels) return;
    const key = `${vm.aiProvider}|${vm.url.trim()}`;
    if (vm.aiProvider === 'kurlo' || !vm.url.trim() || vm.aiModelOptions().length || vm.aiModelsLoading || autoLoaded.has(key)) return;
    autoLoaded.add(key);
    if (allow) void vm.loadAiModels();
  }

  async function toggle() {
    open = !open;
    if (open) {
      vm.aiModelsError = null;
      autoLoadModels();
      await tick();
      modelInput?.focus();
    }
  }

  function closeOnFocusOut(event: FocusEvent) {
    const current = event.currentTarget;
    const next = event.relatedTarget;
    if (!(current instanceof HTMLElement) || !(next instanceof Node)) return;
    if (!current.contains(next)) open = false;
  }

  function closeOnOutsidePointerDown(event: PointerEvent) {
    if (!open) return;
    const target = event.target;
    if (target instanceof Node && wrapEl?.contains(target)) return;
    open = false;
  }

  async function choosePreset(id: AiPresetId) {
    let autoLoad = false;
    if (fileDraft) {
      const next = AI_PRESETS.find(entry => entry.id === id);
      if (!next) return;
      fileDraft.currentBarValues();
      fileDraft.editBar({ aiProvider: next.provider, url: next.url, ...(preset.id !== id && modelName ? { aiModel: '' } : {}) });
    } else autoLoad = Boolean(vm.selectAiPreset(id));
    vm.aiModelsError = null;
    autoLoadModels(autoLoad);
    await tick();
    modelInput?.focus();
  }

  function setModel(model: string) {
    if (fileDraft) fileDraft.editBar({ aiModel: model });
    else vm.aiModel = model;
  }

  function choose(model: string) {
    setModel(model);
    open = false;
    triggerEl?.focus();
  }

  function onKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape' || (event.key === 'Enter' && event.target === modelInput)) {
      event.preventDefault();
      open = false;
      triggerEl?.focus();
    }
  }
</script>

<svelte:document onpointerdowncapture={closeOnOutsidePointerDown} />

<div inert={!!fileDraft && !fileDraft.ready} class="grpc-method-wrap ai-model-wrap" bind:this={wrapEl} onfocusout={closeOnFocusOut}>
  <button
    class="field field-xl select-trigger grpc-method-trigger"
    class:open
    type="button"
    bind:this={triggerEl}
    aria-label="Provider and model"
    aria-haspopup="dialog"
    aria-expanded={open}
    onclick={toggle}
  >
    <span class="ai-model-provider">{preset.label}</span>
    <span class="grpc-method-label" class:ai-model-empty={!shownModel}>{shownModel || (usesConnection ? 'Choose a model in Settings → AI' : 'Choose a model')}</span>
    <Chevron />
  </button>

  {#if open}
    <div class="grpc-method-menu ai-model-menu" role="dialog" aria-label="Provider and model" tabindex="-1" onkeydown={onKeydown}>
      <span class="field-label">Provider</span>
      <div class="ai-provider-grid" role="radiogroup" aria-label="Provider">
        {#each AI_PRESETS as entry (entry.id)}
          <button
            class="btn btn-secondary btn-sm ai-provider-option"
            class:active={preset.id === entry.id}
            role="radio"
            aria-checked={preset.id === entry.id}
            type="button"
            onclick={() => choosePreset(entry.id)}
          ><AiProviderIcon kind={entry.id} />{entry.label}</button>
        {/each}
      </div>

      {#if usesConnection}
        <div class="ai-model-connection">
          {#if connection}
            <span class="ai-model-connection-name">{connection.label}</span>
            <span class="ai-model-connection-model">{connection.model || 'No model chosen yet'}</span>
          {:else}
            <span class="ai-model-connection-name">No AI connection yet</span>
          {/if}
          <p class="ai-model-hint">The request uses the default connection and its model. Change both in Settings → AI.</p>
          <button class="btn btn-secondary btn-sm" type="button" onclick={() => { open = false; aiConnectionsStore.reveal = 'models'; vm.openSettings('ai'); }}>Open Settings → AI</button>
        </div>
      {:else}
      <label class="field-label" for="ai-model-input">Model</label>
      <input
        id="ai-model-input"
        class="field field-mono"
        bind:this={modelInput}
        bind:value={() => modelName, setModel}
        placeholder={`e.g. ${preset.modelExample}`}
        autocomplete="off"
        spellcheck="false"
        autocorrect="off"
        autocapitalize="none"
      />
      <p class="ai-model-hint">The model's name at {preset.id === 'custom' ? 'your server' : preset.label}. Pick one from the list or type it.</p>

      {#if canLoadModels && vm.aiModelsLoading}
        <div class="grpc-method-empty"><BirdSpinner size="1.5rem" label="Loading the provider's models" /></div>
      {:else if canLoadModels && vm.aiModelsError}
        <div class="ai-model-problem" role="alert">
          <svg class="ai-model-problem-icon" width="0.875rem" height="0.875rem" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <path d="M8 1.75l6.5 11.5h-13L8 1.75z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>
            <path d="M8 6.25v3.25M8 11.5v.25" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
          </svg>
          <div class="ai-model-problem-body">
            <strong class="ai-model-problem-title">{vm.aiModelsError.title}</strong>
            {#if vm.aiModelsError.status || vm.aiModelsError.detail}
              <span class="ai-model-problem-detail">{#if vm.aiModelsError.status}<span class="ai-model-problem-status">{vm.aiModelsError.status}</span>{/if}{vm.aiModelsError.detail}</span>
            {/if}
            {#if vm.aiModelsError.hint}<span class="ai-model-problem-hint">{vm.aiModelsError.hint}</span>{/if}
          </div>
          <button class="btn btn-secondary btn-xs ai-model-problem-retry" type="button" onclick={() => vm.loadAiModels()}>Try again</button>
        </div>
      {:else if visibleModels.length}
        <div class="grpc-method-options ai-model-options" role="listbox" aria-label="Models">
          {#each visibleModels as model (model)}
            <button
              class="grpc-method-option"
              class:active={modelName === model}
              role="option"
              aria-selected={modelName === model}
              type="button"
              onclick={() => choose(model)}
            >
              <span class="method-check">{#if modelName === model}<CheckIcon />{/if}</span>
              <span class="grpc-option-main"><strong>{model}</strong></span>
            </button>
          {/each}
        </div>
      {:else if models.length}
        <div class="grpc-method-empty">No model in the list matches. The name you typed is sent as is.</div>
      {:else if !canLoadModels}
        <p class="ai-model-hint">Save your YAML edits to load models from this provider.</p>
      {:else}
        <button class="btn btn-ghost btn-sm ai-model-retry" type="button" onclick={() => vm.loadAiModels()}>Load the provider's models</button>
      {/if}
      {/if}
    </div>
  {/if}
</div>

<style>
  .ai-model-connection {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--space-1-5);
  }
  .ai-model-connection-name { font-weight: var(--weight-medium); color: var(--text); }
  .ai-model-connection-model { font-family: var(--font-mono); font-size: var(--text-code); color: var(--text-2); word-break: break-all; }
  .ai-model-wrap :global(.grpc-method-label) {
    flex: 1 1 auto;
    justify-self: stretch;
    text-align: left;
  }
  .ai-model-provider {
    margin-right: var(--space-2);
    color: var(--text-3);
    font-size: var(--text-label);
    white-space: nowrap;
  }
  .ai-model-empty {
    color: var(--text-3);
  }
  .ai-model-menu {
    display: flex;
    flex-direction: column;
    gap: var(--space-1-5);
    left: auto;
    right: 0;
    min-width: min(26rem, 100cqi);
  }
  @container composer (max-width: 37.5rem) {
    .ai-model-menu {
      left: 0;
      right: auto;
    }
  }
  .ai-model-menu > :global(:not(.ai-model-options)) {
    flex-shrink: 0;
  }
  .ai-model-menu :global(.field-label) {
    margin-top: var(--space-1);
  }
  .ai-provider-grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(7.5rem, 1fr));
    gap: var(--space-1-5);
  }
  .ai-provider-option {
    --provider-icon-size: 0.875rem;
    gap: var(--space-1-5);
    justify-content: flex-start;
  }
  .ai-provider-option.active {
    border-color: var(--accent);
    background: var(--accent-dim);
    color: var(--text);
  }
  .ai-model-hint {
    margin: 0;
    color: var(--text-3);
    font-size: var(--text-caption);
  }
  .ai-model-options {
    min-height: min(6rem, 24vh);
    max-height: 14rem;
    overflow: auto;
  }
  .ai-model-options :global(.grpc-method-option) {
    min-height: var(--control-lg);
  }
  .ai-model-retry {
    align-self: flex-start;
  }
  .ai-model-problem {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto;
    align-items: start;
    gap: var(--space-2);
    margin-top: var(--space-1);
    padding: var(--space-2-5) var(--space-3);
    border: 1px solid var(--warning-border);
    border-radius: var(--radius-md);
    background: var(--warning-bg-subtle);
  }
  .ai-model-problem-icon {
    margin-top: var(--space-0-5);
    color: var(--warning);
  }
  .ai-model-problem-body {
    display: flex;
    flex-direction: column;
    gap: var(--space-1);
    min-width: 0;
  }
  .ai-model-problem-title {
    color: var(--text);
    font-size: var(--text-label);
    font-weight: var(--weight-semibold);
    line-height: var(--leading-normal);
  }
  .ai-model-problem-detail {
    color: var(--text-2);
    font-family: var(--font-mono);
    font-size: var(--text-caption);
    line-height: var(--leading-normal);
    overflow-wrap: anywhere;
    -webkit-user-select: text;
    user-select: text;
  }
  .ai-model-problem-detail {
    white-space: pre-line;
  }
  .ai-model-problem-status {
    display: inline-block;
    margin-right: var(--space-1-5);
    padding: 0 var(--space-1-5);
    border-radius: var(--radius-xs);
    background: var(--warning-bg);
    color: var(--text);
    font-weight: var(--weight-medium);
  }
  .ai-model-problem-hint {
    color: var(--text-3);
    font-size: var(--text-caption);
    line-height: var(--leading-normal);
  }
  .ai-model-problem-retry {
    align-self: start;
  }
</style>
