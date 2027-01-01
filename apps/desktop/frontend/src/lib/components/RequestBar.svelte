<script lang="ts">
  import KafkaConnection from './KafkaConnection.svelte';
  import KafkaMode from './KafkaMode.svelte';
  import AmqpConnection from './AmqpConnection.svelte';
  import AmqpMode from './AmqpMode.svelte';
  import NatsConnection from './NatsConnection.svelte';
  import NatsMode from './NatsMode.svelte';
  import McpTransport from './McpTransport.svelte';
  import MqttVersion from './MqttVersion.svelte';
  import { mqttSession } from '../stores/mqtt.svelte';
  import RequestTypeIcon from './RequestTypeIcon.svelte';
  import Chevron from './Chevron.svelte';
  import CheckIcon from './CheckIcon.svelte';
  import BirdSpinner from './BirdSpinner.svelte';
  import { normalizeHttpMethod, NAME_MAX_LENGTH } from '../constants';
  import { onMount } from 'svelte';
  import RequestShortcutHint from './RequestShortcutHint.svelte';
  import RequestRunsMenu from './RequestRunsMenu.svelte';
  import SaveActions from './SaveActions.svelte';
  import type { RequestFileDraft } from '../requestFileDraft.svelte';
  import VariableInput from './VariableInput.svelte';
  import { urlGhost, urlGhostCandidates } from '../ghostText';
  import AiModelPicker from './AiModelPicker.svelte';
  import { aiConnectionsStore } from '../stores/aiConnections.svelte';
  import { editorVm } from '../stores/editorVm';
  import { aiEndpointParts } from '../stores/features/ai';
  import { requestKindFor } from '../utils';
  import { PROTOCOL_GROUPS, pickerMenu } from '../requestPicker';
  import type { VariableSuggestion } from '../variables';
  import type { GrpcMethodInfo, RequestType, SSEStatus, WebSocketStatus, SocketIOStatus } from '../types/models';

  const vm = editorVm();


  let {
    codePanelOpen = $bindable(false),
    codePanelAvailable = false,
    requestName,
    requestLocation = '',
    fileDraft,
    showSave = false,
    saveDirty = false,
    canRevert = false,
    onSave = () => {},
    onRevert = () => {},
    requestType,
    method = $bindable('GET'),
    url = $bindable(''),
    urlInputRef = $bindable<HTMLInputElement | undefined>(),
    requestTypes,
    methods,
    loading,
    methodColor,
    requestTypeLabel,
    requestTypeEditable = true,
    variableSuggestions = [],
    onRequestNameInput,
    onRequestNameCommit,
    onRequestTypeChange,
    onUrlPaste,
    onUrlInput = () => {},
    onSend,
    onSendAndDownload = () => {},
    sseStatus = undefined,
    wsStatus = undefined,
    graphqlSubscription = false,
    sioStatus = undefined,
    grpcMethod = '',
    grpcMethods = [],
    grpcServiceLoading = false,
    grpcMethodLabel = (value: string) => value,
    onGrpcMethodChange = () => {},
    onGrpcDiscover = async () => {},
  }: {
    codePanelOpen?: boolean;
    codePanelAvailable?: boolean;
    requestName: string;
    requestLocation?: string;
    fileDraft?: RequestFileDraft;
    showSave?: boolean;
    saveDirty?: boolean;
    canRevert?: boolean;
    onSave?: () => void;
    onRevert?: () => void;
    requestType: RequestType;
    method: string;
    url: string;
    urlInputRef?: HTMLInputElement;
    requestTypes: RequestType[];
    methods: string[];
    loading: boolean;
    methodColor: (method: string) => string;
    requestTypeLabel: (type: RequestType) => string;
    requestTypeEditable?: boolean;
    variableSuggestions?: VariableSuggestion[];
    onRequestNameInput: (value: string) => void;
    onRequestNameCommit: () => void;
    onRequestTypeChange: (type: RequestType, method?: string) => void;
    onUrlPaste: (event: ClipboardEvent) => void;
    onUrlInput?: (event: Event) => void;
    onSend: () => void;
    onSendAndDownload?: () => void;
    sseStatus?: SSEStatus;
    wsStatus?: WebSocketStatus;
    graphqlSubscription?: boolean;
    sioStatus?: SocketIOStatus;
    grpcMethod?: string;
    grpcMethods?: GrpcMethodInfo[];
    grpcServiceLoading?: boolean;
    grpcMethodLabel?: (fullName: string) => string;
    onGrpcMethodChange?: (fullName: string) => void;
    onGrpcDiscover?: () => Promise<void> | void;
  } = $props();

  let urlCandidates = $derived(urlGhostCandidates(vm.requests, vm.requestHistory, {
    workspaceCollectionIds: new Set(vm.collections.filter(collection => collection.workspaceId === vm.activeWorkspaceId).map(collection => collection.id)),
    requestType,
    excludeRequestId: vm.activeRequestId,
  }));
  const urlGhostFor = (typed: string) => urlGhost(typed, urlCandidates);
  let isGRPC = $derived(requestType === 'grpc');
  let isAI = $derived(requestType === 'ai');
  const aiProvider = $derived(fileDraft?.barValue('aiProvider', vm.aiProvider, 'openai') ?? vm.aiProvider);
  const connectionId = $derived(fileDraft?.barValue('aiConnectionId', vm.aiConnectionId) ?? vm.aiConnectionId);
  const chosenAiConnection = $derived(aiConnectionsStore.list.find(connection => connection.id === connectionId));
  const running = $derived(vm.requestIsRunning(vm.activeRequestId));
  const sendType = $derived(running ? vm.requestType : requestType);
  const graphqlSubscribing = $derived(sendType === 'graphql' && graphqlSubscription);
  const connectionStatus = $derived(sendType === 'mqtt' ? mqttSession(vm.activeRequestId).status : sendType === 'ws' || graphqlSubscribing ? wsStatus : sendType === 'socketio' ? sioStatus : sseStatus);
  const connecting = $derived(connectionStatus === 'connecting' || connectionStatus === 'reconnecting');
  const connectionActive = $derived(connecting || connectionStatus === 'connected');
  const showSSEControls = $derived(sendType === 'http' && ((running ? vm.method : method) === 'SSE' || connectionActive));
  const sendBusy = $derived(loading || connectionActive);

  const mcpTransport = $derived(fileDraft?.barValue('mcpTransport', vm.mcpTransport) ?? vm.mcpTransport);
  const isMcpStdio = $derived(requestType === 'mcp' && mcpTransport === 'stdio');

  function setMcpTransport(next: string) {
    if (fileDraft) fileDraft.editBar({ mcpTransport: next });
    else vm.setMcpTransport(next);
  }

  function sendFromUrl() {
    if (!sendBusy) onSend();
  }

  let methodMenuOpen = $state(false);
  let methodDraft = $state('');
  const customMethod = $derived(normalizeHttpMethod(methodDraft));
  let grpcMethodMenuOpen = $state(false);
  let sendMenuOpen = $state(false);
  let methodButton: HTMLButtonElement | undefined;
  let sendOptionsButton = $state<HTMLButtonElement>();
  let requestComposerRef: HTMLElement | undefined = undefined;
  let grpcMethodButtonRef = $state<HTMLButtonElement | undefined>();
  let grpcMethodFilter = $state('');
  let grpcFilteredMethods = $derived.by(() => {
    const query = grpcMethodFilter.trim().toLowerCase();
    if (!query) return grpcMethods;
    return grpcMethods.filter(option => `${option.fullName} ${option.service} ${option.name}`.toLowerCase().includes(query));
  });
  let grpcSelectedLabel = $derived(grpcMethodLabel(grpcMethod) || 'Select a method');

  $effect(() => {
    vm.activeRequestId;
    grpcMethodMenuOpen = false;
    grpcMethodFilter = '';
  });

  $effect(() => {
    if (!grpcMethodMenuOpen) grpcMethodFilter = '';
  });

  onMount(() => {
    const closeMenusOnOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (target instanceof Node && requestComposerRef?.contains(target)) return;
      methodMenuOpen = false;
      grpcMethodMenuOpen = false;
      sendMenuOpen = false;
    };
    document.addEventListener('pointerdown', closeMenusOnOutsidePointerDown, true);
    return () => document.removeEventListener('pointerdown', closeMenusOnOutsidePointerDown, true);
  });

  function onDocumentKeydown(event: KeyboardEvent) {
    if (event.defaultPrevented || event.key !== 'Escape' || (!methodMenuOpen && !sendMenuOpen)) return;
    event.preventDefault();
    event.stopPropagation();
    if (methodMenuOpen) {
      closeMethodMenu();
    } else {
      sendMenuOpen = false;
      sendOptionsButton?.focus();
    }
  }

  function keepHostVisible() {
    setTimeout(() => {
      if (!urlInputRef) return;
      urlInputRef.scrollLeft = 0;
      urlInputRef.setSelectionRange(0, 0);
    }, 0);
  }

  function closeMethodMenuOnFocusOut(event: FocusEvent) {
    const current = event.currentTarget;
    const next = event.relatedTarget;
    if (!(current instanceof HTMLElement) || !(next instanceof Node)) return;
    if (!current.contains(next)) methodMenuOpen = false;
  }

  function closeGrpcMethodMenuOnFocusOut(event: FocusEvent) {
    const current = event.currentTarget;
    const next = event.relatedTarget;
    if (!(current instanceof HTMLElement) || !(next instanceof Node)) return;
    if (!current.contains(next)) grpcMethodMenuOpen = false;
  }

  function closeSendMenuOnFocusOut(event: FocusEvent) {
    const current = event.currentTarget;
    const next = event.relatedTarget;
    if (!(current instanceof HTMLElement) || !(next instanceof Node)) return;
    if (!current.contains(next)) sendMenuOpen = false;
  }

  const PROTOCOL_NAMES: Partial<Record<RequestType, string>> = {
    graphql: 'GraphQL',
    ws: 'WebSocket',
    socketio: 'Socket.IO',
    kafka: 'Kafka',
    mqtt: 'MQTT',
    nats: 'NATS',
    amqp: 'RabbitMQ',
    grpc: 'gRPC',
    mcp: 'MCP',
    ai: 'AI',
  };
  let protocolGroups = $derived(PROTOCOL_GROUPS.map(group => ({ ...group, types: group.types.filter(type => requestTypes.includes(type)) })).filter(group => group.types.length));
  let isHTTP = $derived(requestType === 'http');
  let aiEndpoint = $derived(aiEndpointParts(url, aiProvider));
  let pickerLabel = $derived(isHTTP ? method : requestTypeLabel(requestType));

  function resetMethodDraft() {
    methodDraft = isHTTP && !methods.includes(method) ? method : '';
  }

  function closeMethodMenu() {
    methodMenuOpen = false;
    methodButton?.focus();
  }

  function openMethodMenuOnArrow(event: KeyboardEvent) {
    if (event.key !== 'ArrowDown' || methodMenuOpen) return;
    event.preventDefault();
    event.stopPropagation();
    resetMethodDraft();
    methodMenuOpen = true;
  }

  function selectRequestType(type: RequestType) {
    if (!requestTypeEditable) return;
    onRequestTypeChange(type);
    closeMethodMenu();
  }

  function selectMethod(nextMethod: string) {
    if (!isHTTP) {
      if (!requestTypeEditable) return;
      onRequestTypeChange('http', nextMethod);
    } else method = nextMethod;
    closeMethodMenu();
  }

  async function toggleGrpcMethodMenu() {
    grpcMethodMenuOpen = !grpcMethodMenuOpen;
    if (grpcMethodMenuOpen && !grpcMethods.length && !grpcServiceLoading) {
      await onGrpcDiscover();
    }
  }

  function selectGrpcMethod(fullName: string) {
    onGrpcMethodChange(fullName);
    grpcMethodMenuOpen = false;
    grpcMethodFilter = '';
  }

  function onGrpcMethodSearchKeydown(event: KeyboardEvent) {
    if (event.key === 'Escape') {
      event.preventDefault();
      grpcMethodMenuOpen = false;
      grpcMethodButtonRef?.focus();
    }
  }

  function onNameKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault();
      onRequestNameCommit();
      if (event.currentTarget instanceof HTMLInputElement) event.currentTarget.blur();
    }
  }
</script>

<svelte:document onkeydown={onDocumentKeydown} />

<div class="request-composer" bind:this={requestComposerRef}>
  <div class="request-meta">
    {#if requestLocation}
      <span class="request-location">{requestLocation}</span>
      <span class="request-location-sep" aria-hidden="true">/</span>
    {/if}
    <input
      class="request-title-input"
      maxlength={NAME_MAX_LENGTH}
      disabled={!!fileDraft && !fileDraft.ready}
      bind:value={() => requestName, onRequestNameInput}
      placeholder="New Request"
      spellcheck="false"
      aria-label="Request name"
      onblur={onRequestNameCommit}
      onkeydown={onNameKeydown}
      autocomplete="off"
      autocorrect="off"
      autocapitalize="none"
    />
    <RequestRunsMenu />
    {#if showSave}
      <SaveActions {saveDirty} {canRevert} {onSave} {onRevert} />
    {/if}
  </div>

  <div class="request-bar" class:request-bar-ws={requestType === 'ws' || requestType === 'socketio' || requestType === 'graphql' || requestType === 'kafka' || requestType === 'mqtt' || requestType === 'nats' || requestType === 'amqp'} class:request-bar-code={codePanelAvailable} class:request-bar-grpc={requestType === 'grpc'} class:request-bar-ai={requestType === 'ai'}>
    <div class="url-field" inert={!!fileDraft && !fileDraft.ready}>
      <div class="method-wrap" onfocusout={closeMethodMenuOnFocusOut}>
        <button
          bind:this={methodButton}
          class="method-trigger {isHTTP ? methodColor(method) : 'method-trigger--protocol'}"
          class:open={methodMenuOpen}
          type="button"
          aria-label="Method and protocol"
          aria-haspopup="listbox"
          aria-expanded={methodMenuOpen}
          onclick={() => { resetMethodDraft(); methodMenuOpen = !methodMenuOpen; }}
          onkeydown={openMethodMenuOnArrow}
        >
          {#if !isHTTP}<RequestTypeIcon kind={requestKindFor({ requestType })} />{/if}
          <span>{pickerLabel}</span>
          <Chevron />
        </button>
        {#if methodMenuOpen}
          <div class="menu method-menu" role="listbox" aria-label="Method and protocol" use:pickerMenu>
            <div class="method-menu-group" role="group" aria-label="HTTP">
              <span class="method-menu-label" aria-hidden="true">HTTP</span>
              <div class="method-menu-methods" role="presentation">
                {#each methods as option (option)}
                  <button
                    class={`menu-item ${methodColor(option)}`}
                    class:active={isHTTP && method === option}
                    role="option"
                    disabled={!isHTTP && !requestTypeEditable}
                    aria-selected={isHTTP && method === option}
                    type="button"
                    onclick={() => selectMethod(option)}
                  >{option}</button>
                {/each}
              </div>
              {#if isHTTP || requestTypeEditable}
                <form class="method-menu-custom" role="presentation" onsubmit={(event) => { event.preventDefault(); if (customMethod) selectMethod(customMethod); }}>
                  <input
                    class="field field-input field-mono"
                    bind:value={methodDraft}
                    onkeydown={(event) => { if (event.key !== 'Escape') event.stopPropagation(); }}
                    placeholder="Other method, such as PURGE"
                    aria-label="Other method"
                    aria-invalid={methodDraft.trim() !== '' && !customMethod}
                    maxlength="32"
                    spellcheck="false"
                    autocomplete="off"
                    autocorrect="off"
                    autocapitalize="none"
                  />
                  <button class="btn btn-secondary" type="submit" disabled={!customMethod}>Use</button>
                </form>
              {/if}
            </div>
            <div class="method-menu-protocols" role="presentation">
              {#if requestTypeEditable}
                {#each protocolGroups as group (group.label)}
                  <div class="method-menu-group" role="group" aria-label={group.label}>
                    <span class="method-menu-label" aria-hidden="true">{group.label}</span>
                    {#each group.types as option (option)}
                      <button
                        class="menu-item method-menu-protocol"
                        class:active={requestType === option}
                        role="option"
                        aria-selected={requestType === option}
                        type="button"
                        onclick={() => selectRequestType(option)}
                      ><RequestTypeIcon kind={requestKindFor({ requestType: option })} />{PROTOCOL_NAMES[option] ?? requestTypeLabel(option)}</button>
                    {/each}
                  </div>
                {/each}
              {:else if running}
                <p class="method-menu-note">Stop the running request to change its protocol.</p>
              {:else}
                <p class="method-menu-note">{isAI && aiProvider === 'kurlo' ? 'The protocol is fixed once a request using a Kurlo AI connection is saved.' : 'The protocol is fixed once a saved request has a URL.'} Create a new request to use another protocol.</p>
              {/if}
            </div>
          </div>
        {/if}
      </div>

      {#if requestType === 'mqtt' && !fileDraft}
        <MqttVersion disabled={connectionActive} />
      {/if}
      {#if requestType === 'kafka' && !fileDraft}
        <KafkaMode disabled={loading} />
      {/if}
      {#if requestType === 'nats' && !fileDraft}
        <NatsMode disabled={loading} />
      {/if}
      {#if requestType === 'amqp' && !fileDraft}
        <AmqpMode disabled={loading} />
      {/if}
      {#if requestType === 'mcp'}
        <McpTransport value={mcpTransport} disabled={loading || (!!fileDraft && !fileDraft.ready)} onChange={setMcpTransport} />
      {/if}
      {#if isAI && aiProvider === 'kurlo'}
      <button class="field url-input ai-connection-url" type="button" aria-label={connectionId ? 'AI connection' : 'Default AI connection'} onclick={() => { aiConnectionsStore.reveal = 'models'; vm.openSettings('ai'); }}>
        <span class="ai-connection-url-label" class:missing={connectionId && !chosenAiConnection}>{connectionId ? chosenAiConnection?.label ?? 'Removed connection' : aiConnectionsStore.defaultConnection?.label ?? 'No AI connection yet'}</span>
        <span class="ai-connection-url-hint">Settings → AI</span>
      </button>
      {:else if isMcpStdio}
      <VariableInput
        className="url-input mcp-command-input"
        bind:inputRef={urlInputRef}
        bind:value={() => fileDraft?.barValue('mcpCommand', vm.mcpCommand) ?? vm.mcpCommand, value => { if (fileDraft) fileDraft.editBar({ mcpCommand: value }); else vm.mcpCommand = value; }}
        wheelScroll
        suggestions={variableSuggestions}
        placeholder="Command, e.g. npx -y @modelcontextprotocol/server-everything"
        ariaLabel="MCP server command"
        onenter={sendFromUrl}
      />
      {:else}
      <VariableInput
        className="url-input"
        bind:inputRef={urlInputRef}
        bind:value={url}
        wheelScroll
        suggestions={variableSuggestions}
        ghost={urlGhostFor}
        placeholder={requestType === 'amqp' ? 'Broker URL, e.g. amqp://localhost:5672' : requestType === 'nats' ? 'Server URL, e.g. nats://localhost:4222' : requestType === 'mqtt' ? 'Broker URL, e.g. mqtt://localhost:1883' : requestType === 'kafka' ? 'Bootstrap brokers, e.g. localhost:9092' : requestType === 'graphql' ? 'Enter GraphQL endpoint URL…' : requestType === 'ws' ? 'Enter WebSocket URL…' : requestType === 'socketio' ? 'Enter Socket.IO URL…' : requestType === 'grpc' ? 'Enter gRPC target, e.g. localhost:50051…' : requestType === 'mcp' ? 'Enter the MCP endpoint URL…' : requestType === 'ai' ? 'Base URL' : 'Enter request URL or paste cURL…'}
        ariaLabel={requestType === 'amqp' ? 'RabbitMQ URL' : requestType === 'nats' ? 'NATS server URL' : requestType === 'mqtt' ? 'Broker URL' : requestType === 'kafka' ? 'Bootstrap brokers' : requestType === 'grpc' ? 'gRPC target' : requestType === 'ai' ? 'Provider base URL' : 'Request URL'}
        oninput={onUrlInput}
        onpaste={(event) => { onUrlPaste(event); keepHostVisible(); }}
        onenter={sendFromUrl}
      />
      {/if}
      {#if requestType === 'kafka' && !fileDraft}<KafkaConnection disabled={loading} />{/if}
      {#if requestType === 'nats' && !fileDraft}<NatsConnection disabled={loading} />{/if}
      {#if requestType === 'amqp' && !fileDraft}<AmqpConnection disabled={loading} />{/if}
    </div>

    {#if isAI}
      <AiModelPicker {fileDraft} />
    {/if}

    {#if isGRPC && fileDraft}
      <VariableInput
        className="field field-xl"
        ariaLabel="gRPC method"
        disabled={!fileDraft.ready}
        placeholder="/package.Service/Method"
        bind:value={() => fileDraft?.barValue('grpcMethod', grpcMethod) ?? grpcMethod, value => fileDraft?.editBar({ grpcMethod: value })}
        pickerOptions={url === vm.url ? grpcMethods.map(option => option.fullName) : []}
      />
    {:else if isGRPC}
      <div class="grpc-method-wrap" onfocusout={closeGrpcMethodMenuOnFocusOut}>
        <button
          class="field field-xl select-trigger grpc-method-trigger"
          class:open={grpcMethodMenuOpen}
          type="button"
          bind:this={grpcMethodButtonRef}
          aria-label="gRPC method"
          aria-haspopup="listbox"
          aria-expanded={grpcMethodMenuOpen}
          onclick={toggleGrpcMethodMenu}
        >
          <span class="grpc-method-icon" aria-hidden="true">↕</span>
          <span class="grpc-method-label">{grpcSelectedLabel}</span>
          <Chevron />
        </button>

        {#if grpcMethodMenuOpen}
          <div class="grpc-method-menu" role="listbox" aria-label="gRPC methods">
            <div class="field field-wrap grpc-method-search">
              <svg width="0.8125rem" height="0.8125rem" viewBox="0 0 13 13" fill="none" aria-hidden="true">
                <circle cx="5.8" cy="5.8" r="3.8" stroke="currentColor" stroke-width="1.3"/>
                <path d="M8.7 8.7l2.7 2.7" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
              </svg>
              <input bind:value={grpcMethodFilter} onkeydown={onGrpcMethodSearchKeydown} placeholder="Filter methods…" aria-label="Filter gRPC methods" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck={false} />
            </div>

            <button class="btn btn-secondary grpc-method-refresh" type="button" disabled={grpcServiceLoading} onclick={() => onGrpcDiscover()}>
              {#if grpcServiceLoading}<BirdSpinner tone="current" />{/if}
              <span>{grpcMethods.length ? 'Refresh methods' : 'Load methods'}</span>
            </button>

            {#if grpcFilteredMethods.length}
              <div class="grpc-method-options">
                {#each grpcFilteredMethods as option, eachIndex (eachIndex)}
                  <button class="grpc-method-option"
                    class:active={grpcMethod === option.fullName}
                    role="option"
                    aria-selected={grpcMethod === option.fullName}
                    type="button"
                    onclick={() => selectGrpcMethod(option.fullName)}
                  >
                    <span class="method-check">{#if grpcMethod === option.fullName}<CheckIcon />{/if}</span>
                    <span class="grpc-option-main">
                      <strong>{grpcMethodLabel(option.fullName)}</strong>
                      <small>{option.requestType} -> {option.responseType}</small>
                    </span>
                  </button>
                {/each}
              </div>
            {:else}
              <div class="grpc-method-empty">
                {grpcMethodFilter.trim() ? 'No matching methods' : 'No methods loaded'}
              </div>
            {/if}
          </div>
        {/if}
      </div>
    {/if}

    {#if codePanelAvailable}
      <button class="btn btn-secondary btn-icon btn-xl request-code-btn" class:active={codePanelOpen} type="button" onclick={() => (codePanelOpen = !codePanelOpen)} data-shortcut="toggle-right-sidebar" aria-label="Code snippet" aria-pressed={codePanelOpen}>
        &lt;/&gt;
      </button>
    {/if}

    {#if graphqlSubscribing}
      <button
        class="btn-send"
        class:btn-graphql-query={!connectionActive}
        class:btn-ws-disconnect={connectionActive}
        onclick={onSend}
        type="button"
      >
        {#if connecting}<BirdSpinner tone="current" />
        {:else if connectionActive}<span class="sse-dot-live"></span>{/if}
        {connectionActive ? 'Unsubscribe' : 'Subscribe'}
        <RequestShortcutHint />
      </button>
    {:else if sendType === 'kafka' || sendType === 'nats' || sendType === 'amqp' || sendType === 'graphql' || sendType === 'grpc' || sendType === 'ai' || sendType === 'mcp'}
      <button
        class="btn-send"
        class:btn-graphql-query={sendType === 'graphql' || sendType === 'grpc'}
        class:btn-send-cancel={loading}
        onclick={onSend}
        type="button"
      >
        {#if loading}
          <BirdSpinner tone="current" />{sendType === 'ai' || sendType === 'kafka' || (sendType === 'nats' && vm.nats.mode === 'subscribe') || (sendType === 'amqp' && vm.amqp.mode === 'consume') ? 'Stop' : 'Cancel'}
        {:else}
          {sendType === 'amqp' ? (vm.amqp.mode === 'consume' ? 'Consume' : vm.amqp.mode === 'request' ? 'Send' : 'Publish') : sendType === 'nats' ? (vm.nats.mode === 'subscribe' ? 'Subscribe' : vm.nats.mode === 'publish' ? 'Publish' : 'Send') : sendType === 'kafka' ? (vm.kafka.mode === 'consume' ? 'Consume' : 'Produce') : sendType === 'graphql' ? 'Query' : sendType === 'grpc' ? 'Invoke' : 'Send'}
        {/if}
        <RequestShortcutHint cancel={loading} />
      </button>
    {:else if sendType === 'ws' || sendType === 'socketio' || sendType === 'mqtt' || showSSEControls}
      <button
        class="btn-send"
        class:btn-sse-connect={showSSEControls && !connectionActive}
        class:btn-sse-disconnect={showSSEControls && connectionActive}
        class:btn-ws-connect={!showSSEControls && !connectionActive}
        class:btn-ws-disconnect={!showSSEControls && connectionActive}
        onclick={onSend}
        type="button"
      >
        {#if connecting}<BirdSpinner tone="current" />
        {:else if connectionActive}<span class="sse-dot-live"></span>{/if}
        {connectionActive ? 'Disconnect' : 'Connect'}
        <RequestShortcutHint />
      </button>
    {:else}
      <div class="send-split" class:loading onfocusout={closeSendMenuOnFocusOut}>
        <button
          class="btn-send"
          class:btn-send-cancel={loading}
          onclick={onSend}
          type="button"
        >
          {#if loading}<BirdSpinner tone="current" />Cancel
          {:else}
            Send
          {/if}
          <RequestShortcutHint cancel={loading} />
        </button>
        {#if !loading}
          <button
            bind:this={sendOptionsButton}
            class="btn-send-caret"
            class:open={sendMenuOpen}
            type="button"
            aria-label="Send options"
            aria-haspopup="menu"
            aria-expanded={sendMenuOpen}
            onclick={() => (sendMenuOpen = !sendMenuOpen)}
          >
            <Chevron />
          </button>
          {#if sendMenuOpen}
            <div class="menu send-menu" role="menu" aria-label="Send options">
              <button
                class="menu-item send-menu-item"
                role="menuitem"
                type="button"
                onclick={() => { sendMenuOpen = false; onSendAndDownload(); }}
              >
                <svg width="0.9375rem" height="0.9375rem" viewBox="0 0 15 15" fill="none" aria-hidden="true">
                  <path d="M7.5 2v7m0 0L4.5 6m3 3l3-3M2.5 12h10" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
                Send and download
              </button>
            </div>
          {/if}
        {/if}
      </div>
    {/if}
  </div>
  {#if isAI && aiEndpoint.base}
    <p class="ai-endpoint">
      <span class="ai-endpoint-label">Sends to</span>
      <span class="ai-endpoint-url"><span class="ai-endpoint-method">POST</span> {aiEndpoint.base}{#if aiEndpoint.suffix}<mark class="ai-endpoint-suffix">{aiEndpoint.suffix}</mark>{/if}{aiEndpoint.query}</span>
    </p>
  {/if}
</div>
