<script lang="ts">
  import { amqpPropertyCount } from '../amqp';
  import { editorVm } from '../stores/editorVm';
  import Chevron from './Chevron.svelte';
  import CheckIcon from './CheckIcon.svelte';
  import { tick } from 'svelte';
  import { tabListKeyboard } from '../a11y';
  import { activeCount } from '../utils';
  import { appLazyComponents } from '../stores/lazyComponents.svelte';
  import { buildRequestTabs, requestConsumes, payloadFormatLabel, type RequestTabItem as TabItem } from '../requestEditorTabs';
  import type { RequestSection as RequestTab } from '../stores/requestFiles.svelte';
  import type { RequestType } from '../types/models';

  const vm = editorVm();

  let {
    requestTab,
    onselect,
    requestType = 'http',
    method = 'GET',
    paramsCount,
    authConfigured,
    headerCount,
    scriptLineCount,
    assertionCount = 0,
    exampleCount = 0,
    varCount = 0,
  }: {
    requestTab: RequestTab;
    onselect: (tab: RequestTab) => void;
    requestType?: RequestType;
    method?: string;
    paramsCount: number;
    authConfigured: boolean;
    headerCount: number;
    scriptLineCount: number;
    assertionCount?: number;
    exampleCount?: number;
    varCount?: number;
  } = $props();

  let compactMenuOpen = $state(false);
  let compact = $state(false);
  let tabsShellEl = $state<HTMLDivElement>();
  let tabsEl = $state<HTMLDivElement>();

  function payloadFormat(): string {
    switch (requestType) {
      case 'ws': return payloadFormatLabel(vm.bodyType === 'binary' ? 'binary' : vm.rawBodyType);
      case 'grpc': return 'JSON';
      case 'mqtt': return payloadFormatLabel(vm.mqtt.format);
      case 'kafka': return payloadFormatLabel(vm.kafka.format);
      case 'nats': return payloadFormatLabel(vm.nats.format);
      case 'amqp': return payloadFormatLabel(vm.amqp.format);
      case 'http': {
        const mode = vm.bodyMode();
        return payloadFormatLabel(mode === 'raw' ? vm.rawBodyType : mode);
      }
      default: return '';
    }
  }

  function payloadHasContent(): boolean {
    switch (requestType) {
      case 'mcp': return Boolean(vm.mcpArguments.trim());
      case 'ai': return Boolean(vm.aiPrompt.trim());
      case 'kafka': return vm.kafka.format === 'tombstone' || Boolean(vm.bodyContent.trim());
      case 'mqtt':
      case 'nats':
      case 'amqp': return Boolean(vm.bodyContent.trim());
      default: return vm.bodyHasContent();
    }
  }

  let tabItems: TabItem[] = $derived(buildRequestTabs({
    requestType,
    method,
    payloadHasContent: payloadHasContent(),
    payloadFormat: payloadFormat(),
    paramsCount,
    authConfigured: requestType === 'mqtt' ? vm.authType === 'basic' : authConfigured,
    headerCount: requestType === 'kafka' || requestType === 'nats' || requestType === 'amqp' ? activeCount(vm.reqHeaders) : headerCount,
    metadataCount: activeCount(vm.grpcMetadata),
    varCount,
    scriptLineCount,
    assertionCount,
    exampleCount,
    eventCount: activeCount(vm.sioEvents),
    topicCount: vm.mqtt.topics.filter(topic => topic.enabled && topic.name.trim()).length,
    toolCount: vm.aiToolRequestIds.length + (vm.aiKurloTools ? 1 : 0),
    grpcMethodSelected: Boolean(vm.grpcMethod),
    willEnabled: vm.mqtt.will.enabled,
    propertyCount: amqpPropertyCount(vm.amqp),
    consuming: requestConsumes(vm),
    mcpStdio: requestType === 'mcp' && vm.mcpTransport === 'stdio',
    environmentCount: activeCount(vm.mcpEnv),
  }));
  let activeTabItem = $derived(tabItems.find((item) => item.id === requestTab) ?? tabItems[0]);

  function updateCompactMode() {
    if (!tabsShellEl || !tabsEl) return;

    const availableWidth = tabsShellEl.clientWidth;
    const requiredWidth = tabsEl.scrollWidth;
    if (availableWidth <= 0 || requiredWidth <= 0) return;

    const nextCompact = requiredWidth > availableWidth + 1;

    if (nextCompact === compact) return;
    compact = nextCompact;
    if (!compact) compactMenuOpen = false;
  }

  function observeTabsWidth(node: HTMLDivElement) {
    const observer = new ResizeObserver(updateCompactMode);
    observer.observe(node);
    queueMicrotask(updateCompactMode);

    return {
      destroy() {
        observer.disconnect();
      },
    };
  }

  $effect(() => {
    const tabSignature = tabItems.map((item) => `${item.id}:${item.label}:${item.badge ?? ''}`).join('|');
    void tabSignature;
    void tick().then(updateCompactMode);
  });

  function selectTab(tab: RequestTab) {
    onselect(tab);
    compactMenuOpen = false;
  }

  function closeCompactMenuOnFocusOut(event: FocusEvent) {
    const current = event.currentTarget;
    const next = event.relatedTarget;

    if (!(current instanceof HTMLElement)) return;
    if (!(next instanceof Node) || !current.contains(next)) compactMenuOpen = false;
  }
</script>

<div
  class="request-editor-tabs-shell"
  class:compact
  bind:this={tabsShellEl}
  use:observeTabsWidth
>
  <div class="tab-bar tabs" role="tablist" use:tabListKeyboard bind:this={tabsEl}>
    {#each tabItems as item (item.id)}
      <button class="tab"
        role="tab"
        class:active={requestTab === item.id}
        aria-selected={requestTab === item.id}
        tabindex={requestTab === item.id ? 0 : -1}
        onclick={() => selectTab(item.id)}
        onpointerenter={() => void appLazyComponents.warmRequestTabs()}
        onfocus={() => void appLazyComponents.warmRequestTabs()}
        type="button"
        aria-label={item.short ? `${item.label}${item.badge ? ` ${item.badge}` : ''}` : undefined}
      >
        {item.short ?? item.label}
        {#if item.badge}
          <span class="badge" class:badge-on={item.badgeKind === 'on'}>{item.badge}</span>
        {/if}
      </button>
    {/each}
  </div>

  <div class="request-tab-compact-menu" onfocusout={closeCompactMenuOnFocusOut}>
    <button
      class="field select-trigger request-tab-compact-trigger"
      class:open={compactMenuOpen}
      type="button"
      aria-label="Request section"
      aria-haspopup="listbox"
      aria-expanded={compactMenuOpen}
      onclick={() => (compactMenuOpen = !compactMenuOpen)}
    >
      <span class="request-tab-compact-label">{activeTabItem.label}</span>
      {#if activeTabItem.badge}
        <span class="badge" class:badge-on={activeTabItem.badgeKind === 'on'}>{activeTabItem.badge}</span>
      {/if}
      <Chevron />
    </button>

    {#if compactMenuOpen}
      <div class="menu request-tab-compact-list" role="listbox" aria-label="Request sections">
        {#each tabItems as item (item.id)}
          <button class="menu-item"
            class:active={requestTab === item.id}
            role="option"
            aria-selected={requestTab === item.id}
            type="button"
            onclick={() => selectTab(item.id)}
          >
            <span class="request-tab-compact-check">{#if requestTab === item.id}<CheckIcon />{/if}</span>
            <span>{item.label}</span>
            {#if item.badge}
              <span class="badge" class:badge-on={item.badgeKind === 'on'}>{item.badge}</span>
            {/if}
          </button>
        {/each}
      </div>
    {/if}
  </div>
</div>
