<script lang="ts">
  import { requestTypeSupportsAssertions } from '../assertions';
  import { chainWheel } from '../chainWheel';
  import { natsReturnsMessages } from '../nats';
  import { METHODS, RAW_BODY_TYPES, REQUEST_TYPES } from '../constants';
  import { editorVm } from '../stores/editorVm';
  import { REQUEST_PANEL_MIN_HEIGHT, RESPONSE_PANEL_MIN_HEIGHT, responseRightMinWidth } from '../stores/features/uiShell';
  import { appLazyComponents as lazy } from '../stores/lazyComponents.svelte';
  import type { RequestSection } from '../stores/requestFiles.svelte';
  import type { ResponseTab } from '../types/models';
  import { rem, uiScale } from '../uiScale';
  import { activeCount, formatSize, methodColor, numberedTabLabel, scriptLineCount, statusClass } from '../utils';
  import BodyModeSelector from './BodyModeSelector.svelte';
  import RequestBar from './RequestBar.svelte';
  import RequestEditorTabs from './RequestEditorTabs.svelte';

  let {
    requestTabNumbers,
    onlayout,
  }: {
    requestTabNumbers: Map<string, number>;
    onlayout?: (onRight: boolean, tooNarrow: boolean) => void;
  } = $props();

  const vm = editorVm();

  let codePanelAvailable = $derived(vm.codePanelAvailable);
  let sseSessionVisible = $derived(vm.sseSessionIsVisible());
  let graphqlSubscriptionView = $derived(vm.requestType === 'graphql' && (vm.graphqlIsSubscription() || vm.webSocketConnected || vm.webSocketConnecting));
  let amqpMessagesView = $derived(vm.response ? Boolean(vm.response.amqpMessages) : vm.amqp.mode === 'consume');
  let natsMessagesView = $derived(vm.response ? Boolean(vm.response.natsMessages) : natsReturnsMessages(vm.nats));
  let requestSplitWidth = $state(0);
  let requestSplitHeight = $state(0);
  const availableHeight = $derived(requestSplitHeight / $uiScale - RESPONSE_PANEL_MIN_HEIGHT);
  const extraToolbarHeight = $derived(vm.responseTab === 'body' && vm.responseSearchOpen && (vm.responseFilterOpen || vm.responseBodyIsPaged) ? 40 : 0);
  const maxPanelHeight = $derived(Math.max(REQUEST_PANEL_MIN_HEIGHT, availableHeight) - extraToolbarHeight);
  const panelHeight = $derived(rem(Math.min(vm.requestPanelHeight, maxPanelHeight)));
  let requestBarName = $derived(vm.requestNameAuto ? numberedTabLabel(vm.requestHeaderName(), requestTabNumbers.get(vm.activeRequestId)) : vm.requestHeaderName());
  let activeRequestLocation = $derived.by(() => {
    const request = vm.activeRequest;
    if (!request || request.isDraft) return '';
    const collection = vm.collections.find(candidate => candidate.id === request.collectionId);
    return [collection?.name ?? '', ...(request.folderPath ?? [])].filter(Boolean).join(' / ');
  });
  let onRight = $derived(vm.responseLayout === 'right' && requestSplitWidth / $uiScale >= responseRightMinWidth(vm.responseLayoutChosen));
  let tooNarrow = $derived(!onRight && requestSplitWidth > 0 && requestSplitWidth / $uiScale < responseRightMinWidth(true));
  const requestSection = $derived(vm.requestFiles.active ? 'file' : vm.requestTab);
  let tabContentEl = $state<HTMLDivElement | null>(null);

  $effect(() => {
    const el = tabContentEl;
    const reqId = vm.activeRequestId;
    const section = requestSection;
    if (!el || !reqId) return;
    const key = `${reqId}:${section}`;
    el.scrollTop = vm.requestTabScrollTops.get(key) ?? 0;
    const onScroll = () => {
      if (el.scrollTop > 0) vm.requestTabScrollTops.set(key, el.scrollTop);
      else vm.requestTabScrollTops.delete(key);
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  });
  const fileDraft = $derived(vm.activeRequest?.isDraft ? undefined : vm.requestFiles.active);
  const barType = $derived(fileDraft?.barType ?? vm.requestType);
  const barMethod = $derived(fileDraft?.barValue('method', vm.method,
    ['ai', 'grpc', 'graphql', 'mcp'].includes(barType) ? 'POST' : 'GET') ?? vm.method);
  const barUrl = $derived(fileDraft?.barValue('url', vm.url) ?? vm.url);

  function setBarUrl(value: string) {
    if (fileDraft) fileDraft.editBar({ url: value });
    else vm.url = value;
  }

  function setBarMethod(value: string) {
    if (fileDraft) fileDraft.editBar({ method: value });
    else vm.method = value as typeof vm.method;
  }

  function changeBarProtocol(type: typeof vm.requestType, method?: string) {
    if (fileDraft) fileDraft.changeProtocol(type, method);
    else {
      vm.selectRequestType(type);
      if (method) setBarMethod(method);
    }
  }

  function setBarName(value: string) {
    if (fileDraft) fileDraft.editBar(fileDraft.currentBarValues()?.nameAuto === 'true' ? { name: value, nameAuto: false } : { name: value });
    else vm.setRequestHeaderName(value);
  }

  function selectRequestSection(section: RequestSection) {
    void vm.requestFiles.select(section);
  }

  function reserveEditorSendShortcut(event: KeyboardEvent) {
    if (event.target instanceof Element && event.target.closest('.cm-content') && vm.shortcutForEvent(event) === 'send-request') {
      event.preventDefault();
    }
  }

  $effect(() => {
    onlayout?.(onRight, tooNarrow);
  });

  $effect(() => {
    lazy.preloadForAppShell({
      requestTab: requestSection,
      requestType: vm.requestType,
      method: vm.method,
      topView: 'request',
      codePanelOpen: false,
      codePanelAvailable,
      globalSearchOpen: false,
      settingsOpen: false,
      sseSessionVisible,
      graphqlSubscriptionView,
    });
  });
</script>

<div class="request-pane" class:scrollable={!onRight && availableHeight < REQUEST_PANEL_MIN_HEIGHT}>
  <RequestBar
    bind:codePanelOpen={vm.codePanelOpen}
    {codePanelAvailable}
    requestName={fileDraft?.barValue('name', vm.requestHeaderName()) ?? requestBarName}
    requestLocation={activeRequestLocation}
    {fileDraft}
    showSave={!vm.requestFiles.active && !vm.workspaceBlocked && !vm.autosave && vm.activeRequestId !== ''}
    saveDirty={!vm.workspaceBlocked && vm.activeRequestIsDirty}
    canRevert={!vm.workspaceBlocked && vm.activeRequestCanRevert}
    onSave={vm.saveActiveRequest}
    onRevert={vm.revertActiveRequestChanges}
    requestType={barType}
    bind:method={() => barMethod, setBarMethod}
    bind:url={() => barUrl, setBarUrl}
    bind:urlInputRef={vm._urlInputRef}
    requestTypes={REQUEST_TYPES}
    methods={METHODS}
    loading={vm.loading}
    {methodColor}
    requestTypeLabel={vm.requestTypeLabel}
    requestTypeEditable={vm.requestTypeEditable}
    variableSuggestions={vm.variableSuggestions}
    onRequestNameInput={setBarName}
    onRequestNameCommit={() => { if (!fileDraft) vm.commitRequestHeaderName(); }}
    onRequestTypeChange={changeBarProtocol}
    onUrlPaste={vm.onUrlPaste}
    onUrlInput={() => { if (!fileDraft) vm.syncParamsFromUrl(); }}
    onSend={vm.runActiveRequest}
    onSendAndDownload={() => vm.runActiveRequestAndDownload()}
    sseStatus={vm.requestType === 'http' && (vm.method === 'SSE' || sseSessionVisible) ? (vm.currentSSESession?.status ?? 'idle') : undefined}
    wsStatus={vm.requestType === 'ws' || graphqlSubscriptionView ? (vm.currentWebSocketSession?.status ?? 'idle') : undefined}
    graphqlSubscription={graphqlSubscriptionView}
    sioStatus={vm.requestType === 'socketio' ? (vm.currentSocketIOSession?.status ?? 'idle') : undefined}
    grpcMethod={vm.grpcMethod}
    grpcMethods={vm.grpcSelectableMethods()}
    grpcServiceLoading={vm.grpcServiceLoading}
    grpcMethodLabel={vm.grpcMethodLabel}
    onGrpcMethodChange={vm.selectGrpcMethod}
    onGrpcDiscover={vm.discoverGrpcServices}
  />

  <div
    class="request-split"
    class:split-right={onRight}
    bind:clientWidth={requestSplitWidth}
    bind:clientHeight={requestSplitHeight}
    style="--request-split: {vm.requestSplitRatio}; --response-min-height: {rem(RESPONSE_PANEL_MIN_HEIGHT + extraToolbarHeight)}"
    use:chainWheel={'.scrollable .tab-content, .scrollable .response-body-viewer'}
  >
  <div class="request-editor" role="presentation" onkeydowncapture={reserveEditorSendShortcut} style:height={onRight ? null : panelHeight}>
    <RequestEditorTabs
      requestTab={requestSection}
      onselect={selectRequestSection}
      requestType={barType}
      method={barMethod}
      paramsCount={activeCount(vm.params) + vm.pathParams.filter(r => r.value).length}
      authConfigured={vm.authHasConfig()}
      headerCount={vm.requestHeaderCount}
      scriptLineCount={scriptLineCount(vm.preRequestScriptJs) + scriptLineCount(vm.testScriptJs)}
      assertionCount={vm.assertions.filter(row => row.target.trim()).length}
      varCount={activeCount(vm.requestVars) + (requestTypeSupportsAssertions(vm.requestType) ? activeCount(vm.postResponseVars) : 0)}
      exampleCount={vm.requestExamplesLoaded ? vm.requestExamples.length : (vm.requestsById.get(vm.activeRequestId)?.exampleCount ?? 0)}
    />

    {#if requestSection === 'body' && vm.requestType !== 'ws' && vm.requestType !== 'socketio' && vm.requestType !== 'graphql' && vm.requestType !== 'grpc' && vm.requestType !== 'mcp' && vm.requestType !== 'ai' && vm.requestType !== 'kafka' && vm.requestType !== 'mqtt' && vm.requestType !== 'nats' && vm.requestType !== 'amqp'}
      <BodyModeSelector
        showVariants={vm.method !== 'SSE'}
        rawBodyType={vm.rawBodyType}
        rawBodyTypes={RAW_BODY_TYPES}
        bodyModeIs={vm.bodyModeIs}
        setBodyMode={vm.setBodyMode}
        rawTypeLabel={vm.rawTypeLabel}
        setRawBodyType={vm.setRawBodyType}
        showBeautify={vm.bodyModeIs('raw')}
        beautified={vm.beautifiedBody}
        beautifyDisabled={vm.bodyLang !== 'json'}
        onBeautify={() => vm.beautifyBody()}
      />
    {/if}

    <div class="tab-content" bind:this={tabContentEl} class:file-editor-mode={requestSection === 'file'} class:script-editor-mode={requestSection === 'scripts' && (vm.scriptTab !== 'assertions' || !requestTypeSupportsAssertions(vm.requestType))} class:body-editor-mode={(requestSection === 'body' && (vm.requestType === 'ws' || vm.requestType === 'socketio' || vm.requestType === 'grpc' || vm.requestType === 'mcp' || vm.requestType === 'ai' || !['none', 'form', 'urlencoded', 'binary'].includes(vm.bodyType))) || (vm.requestType === 'graphql' && (requestSection === 'query' || requestSection === 'schema'))}>
      {#if vm.requestFiles.active}
        {#if vm.activeRequest?.isDraft}
          <div class="file-tab-empty">
            <p>Save this request to a collection to edit its YAML file.</p>
            <button type="button" class="btn btn-secondary btn-sm" onclick={vm.saveActiveRequest}>Save request</button>
          </div>
        {:else if lazy.FileTabComponent}
          <lazy.FileTabComponent draft={vm.requestFiles.active} />
        {/if}
      {:else if vm.requestType === 'mqtt' && ['body', 'events', 'properties', 'will', 'settings'].includes(vm.requestTab)}
        {#if lazy.MqttEditorComponent}<lazy.MqttEditorComponent />{/if}
      {:else if vm.requestType === 'kafka' && (vm.requestTab === 'body' || vm.requestTab === 'settings')}
        {#if lazy.KafkaEditorComponent}<lazy.KafkaEditorComponent />{/if}
      {:else if vm.requestType === 'nats' && (vm.requestTab === 'body' || vm.requestTab === 'settings')}
        {#if lazy.NatsEditorComponent}<lazy.NatsEditorComponent />{/if}
      {:else if vm.requestType === 'amqp' && ['body', 'properties', 'settings'].includes(vm.requestTab)}
        {#if lazy.AmqpEditorComponent}<lazy.AmqpEditorComponent />{/if}
      {:else if vm.requestTab === 'docs'}
        {#if lazy.DocsTabComponent}<lazy.DocsTabComponent />{/if}
      {:else if vm.requestTab === 'query'}
        {#if lazy.GraphQLQueryTabComponent}<lazy.GraphQLQueryTabComponent />{/if}
      {:else if vm.requestTab === 'params'}
        {#if lazy.ParamsTabComponent}<lazy.ParamsTabComponent />{/if}
      {:else if vm.requestTab === 'auth'}
        {#if lazy.AuthTabComponent}<lazy.AuthTabComponent />{/if}
      {:else if vm.requestTab === 'headers' && (vm.requestType === 'kafka' || vm.requestType === 'nats' || vm.requestType === 'amqp')}
        {#if lazy.GrpcMetadataTabComponent}<lazy.GrpcMetadataTabComponent kafka />{/if}
      {:else if vm.requestTab === 'headers'}
        {#if lazy.HeadersTabComponent}<lazy.HeadersTabComponent />{/if}
      {:else if vm.requestTab === 'vars'}
        {#if lazy.VarsTabComponent}<lazy.VarsTabComponent />{/if}
      {:else if vm.requestTab === 'metadata'}
        {#if lazy.GrpcMetadataTabComponent}<lazy.GrpcMetadataTabComponent />{/if}
      {:else if vm.requestTab === 'environment'}
        {#if lazy.McpEnvironmentTabComponent}<lazy.McpEnvironmentTabComponent />{/if}
      {:else if vm.requestTab === 'body'}
        {#if vm.requestType === 'ws'}
          {#if lazy.WebSocketMessageTabComponent}<lazy.WebSocketMessageTabComponent />{/if}
        {:else if vm.requestType === 'socketio'}
          {#if lazy.SocketIOMessageTabComponent}<lazy.SocketIOMessageTabComponent />{/if}
        {:else if vm.requestType === 'grpc'}
          {#if lazy.GrpcMessageTabComponent}<lazy.GrpcMessageTabComponent />{/if}
        {:else if vm.requestType === 'mcp'}
          {#if lazy.McpCallTabComponent}<lazy.McpCallTabComponent />{/if}
        {:else if vm.requestType === 'ai'}
          {#if lazy.AiPromptTabComponent}<lazy.AiPromptTabComponent />{/if}
        {:else if lazy.BodyTabComponent}
          {#key vm.activeBodyVariant}<lazy.BodyTabComponent />{/key}
        {/if}
      {:else if vm.requestTab === 'tools'}
        {#if lazy.AiToolsTabComponent}<lazy.AiToolsTabComponent />{/if}
      {:else if vm.requestTab === 'events'}
        {#if lazy.SocketIOEventsTabComponent}<lazy.SocketIOEventsTabComponent />{/if}
      {:else if vm.requestTab === 'schema'}
        {#if lazy.GraphQLSchemaTabComponent}<lazy.GraphQLSchemaTabComponent />{/if}
      {:else if vm.requestTab === 'service'}
        {#if lazy.GrpcServiceDefinitionTabComponent}<lazy.GrpcServiceDefinitionTabComponent />{/if}
      {:else if vm.requestTab === 'scripts'}
        {#if lazy.ScriptsTabComponent}<lazy.ScriptsTabComponent />{/if}
      {:else if vm.requestTab === 'examples'}
        {#if lazy.ExamplesTabComponent}<lazy.ExamplesTabComponent />{/if}
      {:else if vm.requestTab === 'settings'}
        {#if vm.requestType === 'ws'}
          {#if lazy.WebSocketSettingsTabComponent}<lazy.WebSocketSettingsTabComponent />{/if}
        {:else if vm.requestType === 'socketio'}
          {#if lazy.SocketIOSettingsTabComponent}<lazy.SocketIOSettingsTabComponent />{/if}
        {:else if vm.requestType === 'grpc'}
          {#if lazy.GrpcSettingsTabComponent}<lazy.GrpcSettingsTabComponent />{/if}
        {:else if vm.requestType === 'ai'}
          {#if lazy.AiSettingsTabComponent}<lazy.AiSettingsTabComponent />{/if}
        {:else if lazy.RequestSettingsTabComponent}
          <lazy.RequestSettingsTabComponent />
        {/if}
      {/if}
    </div>
  </div>

  {#if onRight}
    <button
      class="panel-divider panel-divider-vertical"
      type="button"
      onmousedown={vm.startSplitResize}
      onkeydown={vm.onSplitDividerKeydown}
      aria-label="Resize panels"
    ></button>
  {:else}
    <button
      class="panel-divider"
      type="button"
      onmousedown={event => vm.startPanelResize(event, maxPanelHeight)}
      onkeydown={event => vm.onPanelDividerKeydown(event, maxPanelHeight)}
      aria-label="Resize panels"
    ></button>
  {/if}

  {#if vm.requestType === 'mqtt'}
    {#if lazy.MqttPanelComponent}<lazy.MqttPanelComponent />{/if}
  {:else if vm.requestType === 'kafka'}
    {#if lazy.KafkaResponsePanelComponent}{#key vm.activeRequestId}<lazy.KafkaResponsePanelComponent />{/key}{/if}
  {:else if vm.requestType === 'nats' && natsMessagesView}
    {#if lazy.NatsResponsePanelComponent}{#key vm.activeRequestId}<lazy.NatsResponsePanelComponent />{/key}{/if}
  {:else if vm.requestType === 'amqp' && amqpMessagesView}
    {#if lazy.AmqpResponsePanelComponent}{#key vm.activeRequestId}<lazy.AmqpResponsePanelComponent />{/key}{/if}
  {:else if vm.requestType === 'ws' || graphqlSubscriptionView}
    {#if lazy.WebSocketPanelComponent}
    <lazy.WebSocketPanelComponent
      status={vm.currentWebSocketSession?.status ?? 'idle'}
      connectedAt={vm.currentWebSocketSession?.connectedAt ?? 0}
      messages={vm.currentWebSocketSession?.messages ?? []}
      received={vm.currentWebSocketSession?.received ?? 0}
      headers={vm.currentWebSocketSession?.headers ?? []}
      error={vm.currentWebSocketSession?.error ?? ''}
      bind:responseTab={vm.wsResponseTab}
      idleKind={graphqlSubscriptionView ? 'graphql-subscription' : 'ws'}
      canRestore={(vm.currentWebSocketSession?.clearedMessages?.length ?? 0) > 0}
      onClear={vm.webSocketClearMessages}
      onRestore={vm.webSocketRestoreMessages}
    />
    {/if}
  {:else if vm.requestType === 'socketio'}
    {#if lazy.SocketIOPanelComponent}
    <lazy.SocketIOPanelComponent
      status={vm.currentSocketIOSession?.status ?? 'idle'}
      connectedAt={vm.currentSocketIOSession?.connectedAt ?? 0}
      namespace={vm.currentSocketIOSession?.namespace ?? '/'}
      messages={vm.currentSocketIOSession?.messages ?? []}
      received={vm.currentSocketIOSession?.received ?? 0}
      headers={vm.currentSocketIOSession?.headers ?? []}
      error={vm.currentSocketIOSession?.error ?? ''}
      canRestore={(vm.currentSocketIOSession?.clearedMessages?.length ?? 0) > 0}
      listenEventCount={vm.sioEvents.filter(r => r.enabled && r.key.trim()).length}
      onClear={vm.socketIOClearMessages}
      onRestore={vm.socketIORestoreMessages}
      onGoToEvents={() => void vm.requestFiles.select('events')}
    />
    {/if}
  {:else if vm.requestType === 'http' && (vm.method === 'SSE' || sseSessionVisible)}
    {#if lazy.SSEPanelComponent}
    <lazy.SSEPanelComponent
      status={vm.currentSSESession?.status ?? 'idle'}
      connectedUrl={vm.currentSSESession?.connectedUrl ?? ''}
      statusText={vm.currentSSESession?.statusText ?? ''}
      statusCode={vm.currentSSESession?.statusCode ?? 0}
      connectedAt={vm.currentSSESession?.connectedAt ?? 0}
      duration={vm.currentSSESession?.duration ?? 0}
      timings={vm.currentSSESession?.timings ?? null}
      events={vm.currentSSESession?.events ?? []}
      received={vm.currentSSESession?.received ?? 0}
      headers={vm.currentSSESession?.headers ?? []}
      error={vm.currentSSESession?.error ?? ''}
      canRestore={(vm.currentSSESession?.clearedEvents?.length ?? 0) > 0}
      onClear={vm.sseClearEvents}
      onRestore={vm.sseRestoreEvents}
    />
    {/if}
  {:else if vm.requestType === 'grpc'}
    {#if lazy.GrpcResponsePanelComponent}
      <lazy.GrpcResponsePanelComponent />
    {/if}
  {:else if vm.requestType === 'mcp'}
    {#if lazy.McpResponsePanelComponent}
      <lazy.McpResponsePanelComponent />
    {/if}
  {:else if vm.requestType === 'ai'}
    {#if lazy.AiConversationPanelComponent}
      <lazy.AiConversationPanelComponent />
    {/if}
  {:else if lazy.ResponsePanelComponent}
    <lazy.ResponsePanelComponent
      loading={vm.loading}
      requestError={vm.requestError}
      response={vm.response}
      responseTab={vm.responseTab}
      bind:responseSearchOpen={vm.responseSearchOpen}
      bind:responseSearch={vm.responseSearch}
      bind:responseSearchIndex={vm.responseSearchIndex}
      responseDiffSummary={vm.responseDiff()}
      diffBaseline={vm.diffBaselineResponse()}
      diffBaselineLabel={vm.diffBaselineLabel()}
      diffBaselineOptions={vm.diffBaselineOptions()}
      diffBaselineExampleId={vm.diffBaselineExampleId()}
      onSelectDiffBaseline={(id: string) => vm.setDiffBaselineExample(id)}
      responseSearchTotal={vm.responseSearchTotal}
      responseDisplayBody={vm.responseDisplayBody}
      responseRenderMode={vm.responseRenderMode}
      responseBodyIsPaged={vm.responseBodyIsPaged}
      responseBodyVirtualized={vm.responseBodyVirtualized}
      responseBodyPage={vm.responseBodyPage}
      responseBodyPageCount={vm.responseBodyPageCount}
      responseBodyPageLabel={vm.responseBodyPageLabel}
      copiedBody={vm.copiedBody}
      savedResponse={vm.savedResponse}
      {statusClass}
      {formatSize}
      onResponseSearchKeydown={vm.onResponseSearchKeydown}
      prevResponseMatch={vm.prevResponseMatch}
      nextResponseMatch={vm.nextResponseMatch}
      previousResponseBodyPage={vm.previousResponseBodyPage}
      nextResponseBodyPage={vm.nextResponseBodyPage}
      toggleResponseSearch={vm.toggleResponseSearch}
      copyResponseBody={vm.copyResponseBody}
      saveResponseFile={vm.saveResponseFile}
      loadResponseFromFile={vm.loadResponseFromFile}
      saveResponseAsExample={vm.requestType === 'http' || vm.requestType === 'graphql' ? () => vm.saveResponseAsExample() : null}
      setResponseTab={(tab: ResponseTab) => vm.setActiveResponseTab(tab)}
      clearResponseDiffBaseline={() => vm.clearResponseDiffBaseline()}
    />
  {/if}
  </div>
</div>
