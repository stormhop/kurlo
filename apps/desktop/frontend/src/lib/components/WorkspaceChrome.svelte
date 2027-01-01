<script lang="ts">
  import { pinnedTabLayout } from '../pinnedTabs';
  import PinIcon from './PinIcon.svelte';
  import { floatingMenu } from '../floatingMenu';
  import Chevron from './Chevron.svelte';
  import AddCloseIcon from './AddCloseIcon.svelte';
  import KurloBird from './KurloBird.svelte';
  import MenuIcon from './MenuIcon.svelte';
  import { vm as apiSpecVm } from '../stores/app.svelte';
  import ProxyIcon from './ProxyIcon.svelte';
  import { tabListKeyboard } from '../a11y';
  import { middleClick } from '../middleClick';
  import RequestTypeBadge from './RequestTypeBadge.svelte';
  import RequestTabMenu from './RequestTabMenu.svelte';
  import WindowControls from './WindowControls.svelte';
  import { MAX_WORKSPACES } from '../constants';
  import type { Collection, Environment, SavedRequest, SidebarView, Workspace } from '../types/models';
  import type { TopView } from '../stores/ui';
  import type { EnvironmentMenuGroups } from '../collectionEnvironments';
  import { environmentColorVar } from '../environmentColors';
  import CollectionIcon from './CollectionIcon.svelte';
  import { collectionIcons } from '../collectionIcons.svelte';

  let {
    workspaceSearch = $bindable(''),
    workspaceMenuOpen = $bindable(false),
    topView = $bindable<TopView>('request'),
    environmentMenuOpen = $bindable(false),
    // eslint-disable-next-line no-useless-assignment
    sidebarView = $bindable<SidebarView>('collections'),
    switcherDocked = false,
    defaultWorkspace,
    overviewLabel = 'Overview',
    activeWorkspace,
    workspaces,
    activeWorkspaceId,
    openRequests,
    pinnedTabIds,
    toggleTabPin,
    previewRequestId,
    keepRequestTab,
    moveRequestTab = () => false,
    activeRequestId,
    activeWorkspaceEnvironments,
    environmentMenu = undefined,
    environmentScopeName = '',
    activeEnvironmentId,
    dirtyRequestIds,
    editedDraftIds = [],
    collectionRunnerOpen = false,
    collectionRunnerRunning = false,
    activeCollectionSettings,
    activeFolderSettingsPath = [],
    historyDetailOpen = false,
    agentTabOpen = false,
    openAgentTab,
    closeAgentTab,
    gitTabOpen = false,
    proxyTabOpen = false,
    openProxyTab,
    closeProxyTab,
    mockTabOpen = false,
    cookiesTabOpen = false,
    loadTestTabTitle = '',
    loadTestTabUnsaved = '',
    openLoadTestTab = () => {},
    closeLoadTestTab = () => {},
    mockRunning = false,
    proxyRecording = false,
    gitChangeCount = 0,
    workspaceBlocked = false,
    toggleWorkspaceMenu,
    createWorkspace,
    switchWorkspace,
    workspaceCollectionCountFor,
    workspaceRequestCountFor,
    deleteWorkspace,
    closeCollectionRunner,
    closeCollectionSettings,
    closeHistoryDetail,
    openGitTab,
    closeGitTab,
    openMockTab,
    closeMockTab,
    openCookiesTab,
    closeCookiesTab,
    requestTabLabel,
    switchRequest,
    closeRequestTab,
    createDraftRequest,
    toggleEnvironmentMenu,
    environmentLabel,
    useEnvironment,
    environmentHasValues,
    environmentValueCount,
  }: {
    workspaceSearch: string;
    workspaceMenuOpen: boolean;
    topView: TopView;
    environmentMenuOpen: boolean;
    sidebarView: SidebarView;
    switcherDocked?: boolean;
    defaultWorkspace: string;
    overviewLabel?: string;
    activeWorkspace: Workspace | undefined;
    workspaces: Workspace[];
    activeWorkspaceId: string;
    openRequests: SavedRequest[];
    pinnedTabIds: string[];
    toggleTabPin: (id: string) => void;
    previewRequestId: string;
    keepRequestTab: (id: string) => void;
    moveRequestTab?: (id: string, targetId: string, placement: 'before' | 'after') => boolean;
    activeRequestId: string;
    activeWorkspaceEnvironments: Environment[];
    environmentMenu?: EnvironmentMenuGroups;
    environmentScopeName?: string;
    activeEnvironmentId: string;
    dirtyRequestIds: string[];
    editedDraftIds?: string[];
    collectionRunnerOpen?: boolean;
    collectionRunnerRunning?: boolean;
    activeCollectionSettings?: Collection;
    activeFolderSettingsPath?: string[];
    historyDetailOpen?: boolean;
    agentTabOpen?: boolean;
    openAgentTab: () => void;
    closeAgentTab: () => void;
    gitTabOpen?: boolean;
    proxyTabOpen?: boolean;
    openProxyTab: () => void;
    closeProxyTab: () => void;
    mockTabOpen?: boolean;
    cookiesTabOpen?: boolean;
    loadTestTabTitle?: string;
    loadTestTabUnsaved?: string;
    openLoadTestTab?: () => void;
    closeLoadTestTab?: () => void;
    mockRunning?: boolean;
    proxyRecording?: boolean;
    gitChangeCount?: number;
    workspaceBlocked?: boolean;
    toggleWorkspaceMenu: (event: MouseEvent) => void;
    createWorkspace: () => void;
    switchWorkspace: (workspaceId: string) => void;
    workspaceCollectionCountFor: (workspaceId: string) => number;
    workspaceRequestCountFor: (workspaceId: string) => number;
    deleteWorkspace: (workspaceId: string) => void;
    closeCollectionRunner: () => void;
    closeCollectionSettings: () => void;
    closeHistoryDetail: () => void;
    openGitTab: () => void;
    closeGitTab: () => void;
    openMockTab: () => void;
    closeMockTab: () => void;
    openCookiesTab: () => void;
    closeCookiesTab: () => void;
    requestTabLabel: (request: SavedRequest) => string;
    switchRequest: (id: string) => void;
    closeRequestTab: (id: string) => void;
    createDraftRequest: () => void;
    toggleEnvironmentMenu: (event: MouseEvent) => void;
    environmentLabel: () => string;
    useEnvironment: (environmentId: string) => void;
    environmentHasValues: (environment: Environment) => boolean;
    environmentValueCount: (environment: Environment) => number;
  } = $props();

  let dirtyRequestIdSet = $derived(new Set(dirtyRequestIds));
  let editedDraftIdSet = $derived(new Set(editedDraftIds));

  let workspaceLimitReached = $derived(workspaces.length >= MAX_WORKSPACES);
  let filteredWorkspaces = $derived(workspaces.filter(workspace => !workspaceSearch.trim() || workspace.name.toLowerCase().includes(workspaceSearch.trim().toLowerCase())));

  let tabListEl = $state<HTMLDivElement>();
  let collectionTabEl = $state<HTMLDivElement>();
  let tabsOverflowing = $state(false);
  let tabsHiddenBefore = $state(false);
  let tabsHiddenAfter = $state(false);
  let tabArrowsFit = $state(false);
  let tabMenuOpen = $state<'all' | 'pins' | ''>('');
  let stripWidth = $state(0);
  const pinnedIds = $derived(new Set(pinnedTabIds));
  const pinnedRequests = $derived(pinnedIds.size ? openRequests.filter(request => pinnedIds.has(request.id)) : []);
  const regularRequests = $derived(pinnedIds.size ? openRequests.filter(request => !pinnedIds.has(request.id)) : openRequests);
  const compactPins = $derived(pinnedRequests.length > 0 && stripWidth < 10);
  const pinLayout = $derived(pinnedTabLayout(stripWidth, pinnedRequests.length));
  const visiblePins = $derived.by(() => {
    const capacity = pinLayout.visible;
    if (capacity === pinnedRequests.length) return pinnedRequests;
    const visible = pinnedRequests.slice(0, capacity);
    if (capacity && topView === 'request' && !visible.some(request => request.id === activeRequestId)) {
      const current = pinnedRequests.find(request => request.id === activeRequestId);
      if (current) visible[capacity - 1] = current;
    }
    return visible;
  });
  const hiddenPinCount = $derived(pinnedRequests.length - visiblePins.length);
  const showTabMenu = $derived(tabsOverflowing || hiddenPinCount > 0);

  function tabArrowSpace(list: HTMLElement) {
    const arrows = list.parentElement?.querySelectorAll<HTMLElement>('.tab-scroll-btn') ?? [];
    if (!arrows.length) return parseFloat(getComputedStyle(document.documentElement).fontSize) * 4;
    let space = 0;
    for (const arrow of arrows) {
      const style = getComputedStyle(arrow);
      space += arrow.getBoundingClientRect().width + parseFloat(style.marginLeft) + parseFloat(style.marginRight);
    }
    return space;
  }

  $effect(() => {
    const list = tabListEl;
    if (!list) return;
    const strip = list.parentElement!;
    const grab = strip.parentElement?.querySelector('.titlebar-grab');
    const measure = () => {
      tabsOverflowing = list.scrollWidth > list.clientWidth + 1;
      tabsHiddenBefore = list.scrollLeft > 1;
      tabsHiddenAfter = list.scrollLeft + list.clientWidth < list.scrollWidth - 1;
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
      const free = Math.max(0, (grab?.getBoundingClientRect().width ?? 0) - rem * 1.5);
      stripWidth = Math.floor((strip.getBoundingClientRect().width + free) / rem);
      const shown = Boolean(strip.querySelector('.tab-scroll-btn'));
      const roomWithout = list.clientWidth + (shown ? tabArrowSpace(list) : 0);
      tabArrowsFit = roomWithout - tabArrowSpace(list) >= rem * 8.5;
    };
    const observer = new ResizeObserver(measure);
    observer.observe(list);
    observer.observe(strip);
    if (grab) observer.observe(grab);
    if (collectionTabEl) observer.observe(collectionTabEl);
    const mutations = new MutationObserver(measure);
    mutations.observe(list, { childList: true });
    list.addEventListener('scroll', measure, { passive: true });
    measure();
    return () => { observer.disconnect(); mutations.disconnect(); list.removeEventListener('scroll', measure); };
  });

  $effect(() => {
    if (!showTabMenu || (tabMenuOpen === 'pins' && (!hiddenPinCount || compactPins))) tabMenuOpen = '';
  });

  $effect(() => {
    if (!tabMenuOpen) return;
    const outside = (event: PointerEvent) => {
      if (!(event.target instanceof Element) || !event.target.closest('.tab-overflow')) tabMenuOpen = '';
    };
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  });

  function toggleTabMenu(button: HTMLButtonElement, menu: 'pins' | 'all') {
    button.focus({ preventScroll: true });
    tabMenuOpen = tabMenuOpen === menu ? '' : menu;
  }

  function closeTabMenuOnFocusOut(event: FocusEvent) {
    const current = event.currentTarget;
    const next = event.relatedTarget;
    if (current instanceof HTMLElement && next instanceof Node && !current.contains(next)) tabMenuOpen = '';
  }

  function onTabMenuKeydown(event: KeyboardEvent) {
    const group = event.currentTarget as HTMLElement;
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.stopPropagation();
      return;
    }
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      tabMenuOpen = '';
      group.querySelector('button')?.focus();
    } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) {
      const options = [...group.querySelectorAll<HTMLButtonElement>('[role="option"]:not(:disabled)')];
      if (!options.length) return;
      event.preventDefault();
      event.stopPropagation();
      const current = options.indexOf(document.activeElement as HTMLButtonElement);
      const next = event.key === 'Home' ? 0 : event.key === 'End' ? options.length - 1
        : event.key === 'ArrowDown' ? (current + 1) % options.length : (Math.max(0, current) + options.length - 1) % options.length;
      options[next].focus();
    }
  }

  function scrollTabs(direction: -1 | 1) {
    const list = tabListEl;
    if (!list || !(direction < 0 ? tabsHiddenBefore : tabsHiddenAfter)) return;
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    list.scrollBy({ left: direction * Math.max(list.clientWidth * 0.8, 80), behavior: reduced ? 'auto' : 'smooth' });
  }

  function pickTab(select: () => void) {
    select();
    tabMenuOpen = '';
  }
  $effect(() => {
    topView;
    activeRequestId;
    openRequests.length;
    pinnedTabIds;
    const list = tabListEl;
    if (!list) return;
    queueMicrotask(() => {
      list.querySelector<HTMLElement>('.saved-request-tab.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    });
  });

  let otherEnvironmentsOpen = $state(false);
  const othersHoldActive = $derived(Boolean(activeEnvironmentId && environmentMenu?.others.some(environment => environment.id === activeEnvironmentId)));
  const showOtherEnvironments = $derived(otherEnvironmentsOpen || othersHoldActive);

  const ENVIRONMENT_SEARCH_MIN = 8;
  let environmentQuery = $state('');
  const activeEnvironmentColor = $derived(environmentColorVar(activeWorkspaceEnvironments.find(environment => environment.id === activeEnvironmentId)));
  const environmentSearchVisible = $derived(activeWorkspaceEnvironments.length > ENVIRONMENT_SEARCH_MIN);
  const environmentMatches = $derived.by(() => {
    const terms = environmentQuery.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return null;
    return activeWorkspaceEnvironments.filter(environment => terms.every(term => environment.name.toLowerCase().includes(term)));
  });

  $effect(() => {
    if (environmentMenuOpen) return;
    otherEnvironmentsOpen = false;
    environmentQuery = '';
  });

  function revealActiveEnvironment(node: HTMLElement) {
    requestAnimationFrame(() => node.querySelector<HTMLElement>('.menu-item.active')?.scrollIntoView({ block: 'nearest' }));
  }

  function onEnvironmentSearchKeydown(event: KeyboardEvent) {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const first = environmentMatches?.[0];
    if (first) useEnvironment(first.id);
  }

  function dockToShell(node: HTMLElement, docked: boolean) {
    const home = node.parentElement!;
    const place = (dock: boolean) => {
      const shell = home.closest('.shell');
      if (dock && shell) {
        if (node.parentElement !== shell) {
          node.classList.remove('undocked');
          node.style.clipPath = 'inset(-1rem calc(var(--sidebar-slide-w, 17.5rem) - var(--space-2)) -100vh -100vw)';
          shell.appendChild(node);
          node.classList.add('docked');
          void node.offsetWidth;
          node.style.clipPath = '';
        }
      } else if (node.parentElement !== home) {
        const wasDocked = node.classList.contains('docked');
        home.appendChild(node);
        node.classList.toggle('undocked', wasDocked);
      }
      node.classList.toggle('docked', dock && Boolean(shell));
    };
    place(docked);
    return {
      update: place,
      destroy: () => place(false),
    };
  }

  const TAB_DRAG_THRESHOLD = 4;
  const TAB_SETTLE_MS = 150;
  type TabDrag = {
    id: string;
    pointerId: number;
    startX: number;
    node: HTMLElement;
    ids: string[];
    lefts: number[];
    rights: number[];
    from: number;
    active: boolean;
  };
  let tabDrag: TabDrag | null = null;
  let draggedTabId = $state('');
  let draggedTabOffset = $state(0);
  let tabDropIndex = $state(-1);
  let tabsSettling = $state(false);
  let tabsInstant = $state(false);
  let suppressTabClick = false;

  function tabShift(id: string) {
    if (!tabDrag || !draggedTabId || id === draggedTabId || tabDropIndex < 0) return 0;
    const index = tabDrag.ids.indexOf(id);
    if (index < 0) return 0;
    const { from } = tabDrag;
    const width = tabDrag.rights[from] - tabDrag.lefts[from];
    if (from < index && index <= tabDropIndex) return -width;
    if (tabDropIndex <= index && index < from) return width;
    return 0;
  }

  function tabTransform(id: string) {
    const offset = id === draggedTabId ? draggedTabOffset : tabShift(id);
    return offset ? `translateX(${offset}px)` : undefined;
  }

  function onRequestTabPointerDown(event: PointerEvent, id: string) {
    if (event.button !== 0 || workspaceBlocked || tabsSettling || !tabListEl) return;
    if ((event.target as HTMLElement).closest('.tab-close, .tab-unpin')) return;
    const group = (event.currentTarget as HTMLElement).parentElement!;
    const nodes = [...group.querySelectorAll<HTMLElement>(':scope > .saved-request-tab[data-request-tab-id]')];
    const ids = nodes.map(node => node.dataset.requestTabId ?? '');
    const from = ids.indexOf(id);
    if (from < 0 || ids.length < 2) return;
    const rects = nodes.map(node => node.getBoundingClientRect());
    tabDrag = {
      id,
      pointerId: event.pointerId,
      startX: event.clientX,
      node: nodes[from],
      ids,
      lefts: rects.map(rect => rect.left),
      rights: rects.map(rect => rect.right),
      from,
      active: false,
    };
  }

  function onRequestTabPointerMove(event: PointerEvent) {
    const drag = tabDrag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dx = event.clientX - drag.startX;
    if (!drag.active) {
      if (Math.abs(dx) < TAB_DRAG_THRESHOLD) return;
      drag.active = true;
      drag.node.setPointerCapture(event.pointerId);
      draggedTabId = drag.id;
      requestTabMenu = null;
    }
    event.preventDefault();
    const { from, lefts, rights } = drag;
    const offset = Math.min(rights[rights.length - 1] - rights[from], Math.max(lefts[0] - lefts[from], dx));
    draggedTabOffset = offset;
    const center = (lefts[from] + rights[from]) / 2 + offset;
    let index = 0;
    for (let i = 0; i < drag.ids.length; i++) {
      const middle = (lefts[i] + rights[i]) / 2;
      if (i < from ? middle < center : i > from && middle <= center) index++;
    }
    tabDropIndex = index;
  }

  function onRequestTabPointerUp(event: PointerEvent) {
    const drag = tabDrag;
    if (!drag || event.pointerId !== drag.pointerId) return;
    tabDrag = drag.active ? drag : null;
    if (!drag.active) return;
    suppressTabClick = true;
    setTimeout(() => { suppressTabClick = false; }, 0);
    const { from, ids, lefts, rights } = drag;
    const to = tabDropIndex < 0 ? from : tabDropIndex;
    draggedTabOffset = to > from ? rights[to] - rights[from] : to < from ? lefts[to] - lefts[from] : 0;
    tabsSettling = true;
    setTimeout(() => {
      const rest = ids.filter(id => id !== drag.id);
      if (to !== from) {
        if (to < rest.length) moveRequestTab(drag.id, rest[to], 'before');
        else moveRequestTab(drag.id, rest[rest.length - 1], 'after');
      }
      tabsInstant = true;
      endRequestTabDrag();
      requestAnimationFrame(() => requestAnimationFrame(() => { tabsInstant = false; }));
    }, TAB_SETTLE_MS);
  }

  function endRequestTabDrag() {
    tabDrag = null;
    draggedTabId = '';
    draggedTabOffset = 0;
    tabDropIndex = -1;
    tabsSettling = false;
  }

  function onRequestTabPointerCancel(event: PointerEvent) {
    if (!tabDrag || event.pointerId !== tabDrag.pointerId || tabsSettling) return;
    endRequestTabDrag();
  }

  function onRequestTabClickCapture(event: MouseEvent) {
    if (!suppressTabClick) return;
    event.preventDefault();
    event.stopPropagation();
  }

  let requestTabMenu = $state<{ id: string; x: number; y: number } | null>(null);

  function openRequestTabMenu(event: MouseEvent, id: string) {
    event.preventDefault();
    event.stopPropagation();
    if (workspaceBlocked) return;
    const trigger = event.currentTarget as HTMLElement;
    const bounds = trigger.getBoundingClientRect();
    requestTabMenu = trigger.classList.contains('saved-request-tab')
      ? { id, x: bounds.left, y: bounds.bottom + 4 }
      : { id, x: event.clientX, y: event.clientY };
  }

  function apiSpecTabTitle() {
    const view = apiSpecVm.apiSpecView;
    if (!view) return '';
    if (view.kind === 'source') return apiSpecVm.apiSpecSourceById(view.sourceId)?.name ?? 'Specs';
    if (view.kind === 'review') return `${apiSpecVm.apiSpecById(view.specId)?.name ?? 'Spec'} · Review`;
    const name = view.specId ? apiSpecVm.apiSpecById(view.specId)?.name : apiSpecVm.collections.find(collection => collection.id === view.collectionId)?.name;
    return `${name ?? 'API'} · Reference`;
  }
</script>

{#snippet overviewTab()}
  <div class="saved-request-tab overview-request-tab" class:active={topView === 'overview'}>
    <button class="saved-request-tab-btn" role="tab" type="button" aria-label={overviewLabel} aria-selected={topView === 'overview'} tabindex={topView === 'overview' ? 0 : -1} onclick={() => (topView = 'overview')}>
      {@render overviewIcon()}
      <span class="tab-title">{overviewLabel}</span>
    </button>
  </div>
{/snippet}

{#snippet requestTab(req: SavedRequest, pinned: boolean)}
  {@const unsaved = req.isDraft ? (editedDraftIdSet.has(req.id) ? 'Unsaved draft' : '') : dirtyRequestIdSet.has(req.id) ? 'Unsaved changes' : ''}
  <div
    class="saved-request-tab"
    class:pinned
    class:active={req.id === activeRequestId && topView === 'request'}
    class:preview={req.id === previewRequestId}
    class:draft={req.isDraft}
    class:dirty={!req.isDraft && dirtyRequestIdSet.has(req.id)}
    class:unsaved={Boolean(unsaved)}
    class:dragging={draggedTabId === req.id}
    class:settling={draggedTabId === req.id && tabsSettling}
    data-request-tab-id={req.id}
    style:transform={tabTransform(req.id)}
    onpointerdown={(event) => onRequestTabPointerDown(event, req.id)}
    onpointermove={onRequestTabPointerMove}
    onpointerup={onRequestTabPointerUp}
    onpointercancel={onRequestTabPointerCancel}
    onclickcapture={onRequestTabClickCapture}
    ondragstart={(event) => event.preventDefault()}
    use:middleClick={workspaceBlocked || pinned ? undefined : () => closeRequestTab(req.id)}
    oncontextmenu={(event) => openRequestTabMenu(event, req.id)}
    role="presentation"
  >
    <button class="saved-request-tab-btn" role="tab" type="button" aria-selected={req.id === activeRequestId && topView === 'request'} tabindex={req.id === activeRequestId && topView === 'request' ? 0 : -1} onclick={() => switchRequest(req.id)} ondblclick={() => keepRequestTab(req.id)} disabled={workspaceBlocked}>
      <RequestTypeBadge request={req} variant="tab" />
      <span class="tab-title">{requestTabLabel(req)}</span>
      {#if pinned && unsaved}<span class="pinned-dirty" aria-hidden="true"></span>{/if}
      {#if unsaved}<span class="sr-only">({unsaved})</span>{/if}
      {#if req.id === previewRequestId}<span class="sr-only">(Preview)</span>{/if}
    </button>
    {#if pinned}
      <button class="btn btn-ghost btn-icon btn-xs tab-unpin" type="button" aria-label="Unpin tab" onclick={() => toggleTabPin(req.id)} disabled={workspaceBlocked}><PinIcon /></button>
    {:else}
      <button class="tab-close" type="button" onclick={() => closeRequestTab(req.id)} aria-label="Close tab" disabled={workspaceBlocked}><AddCloseIcon /></button>
    {/if}
  </div>
{/snippet}

{#snippet requestOptions(requests: SavedRequest[])}
  {#each requests as req (req.id)}
    <button class="menu-item" role="option" class:active={req.id === activeRequestId && topView === 'request'} aria-selected={req.id === activeRequestId && topView === 'request'} type="button" onclick={() => pickTab(() => switchRequest(req.id))} oncontextmenu={(event) => { tabMenuOpen = ''; openRequestTabMenu(event, req.id); }} disabled={workspaceBlocked}>
      <RequestTypeBadge request={req} variant="tab" />
      <span class="tab-overflow-name">{requestTabLabel(req)}</span>
      {#if dirtyRequestIdSet.has(req.id) || editedDraftIdSet.has(req.id)}<span class="pinned-dirty" aria-label="Unsaved changes"></span>{/if}
    </button>
  {/each}
{/snippet}

{#snippet overviewIcon()}
  <svg width="0.9375rem" height="0.9375rem" viewBox="0 0 15 15" fill="none" aria-hidden="true"><path d="M2 8.2h4.5M2 4.2h11M2 12.2h8" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>
{/snippet}

{#snippet runnerIcon()}
  <svg width="0.875rem" height="0.875rem" viewBox="0 0 24 24" fill="none" aria-hidden="true">
    <circle cx="14.5" cy="4.5" r="2" stroke="currentColor" stroke-width="1.8"/>
    <path d="M9.5 9.5l3.4-1.8 2.4 3.1 3.2.6M12.2 10.6l-2 4.2-4 1.4M14.7 13.2l-1 3.7 2.5 3" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>
{/snippet}

{#snippet gitIcon()}
  <svg width="0.875rem" height="0.875rem" viewBox="0 0 15 15" fill="none" aria-hidden="true">
    <path d="M4 12.2V4.8a2 2 0 114 0v5.4a2 2 0 104 0V3" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/>
  </svg>
{/snippet}

{#snippet mockIcon()}
  <svg width="0.875rem" height="0.875rem" viewBox="0 0 15 15" fill="none" aria-hidden="true">
    <rect x="2" y="3" width="11" height="9" rx="1.6" stroke="currentColor" stroke-width="1.35"/>
    <path d="M2 6.2h11" stroke="currentColor" stroke-width="1.35"/>
  </svg>
{/snippet}

{#snippet cookiesIcon()}
  <svg width="0.875rem" height="0.875rem" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M20.6 13.1A8.5 8.5 0 1 1 10.9 3.4a3 3 0 0 0 3.9 3.9 3 3 0 0 0 3.9 3.9 3 3 0 0 0 1.9 1.9z"/><path d="M8.2 9h.01M11.5 14.2h.01M7.4 16.2h.01M14.8 11.7h.01" stroke-width="2.8"/>
  </svg>
{/snippet}

{#snippet loadtestIcon()}
  <svg width="0.875rem" height="0.875rem" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M3 17l5-6 4 3 4-7 5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>
{/snippet}

{#snippet collectionIcon(collection: Collection)}
  {@const target = { id: collection.id, workspaceId: collection.workspaceId, folderPath: activeFolderSettingsPath }}
  {#if collectionIcons.has(target)}
    <CollectionIcon collection={target} size="0.875rem" />
  {:else}
    <svg width="0.875rem" height="0.875rem" viewBox="0 0 15 15" fill="none" aria-hidden="true">
      <path d="M2.2 4h3.3l1.2 1.2h6.1v6.1a1.2 1.2 0 01-1.2 1.2H3.4a1.2 1.2 0 01-1.2-1.2V4z" stroke="currentColor" stroke-width="1.2" stroke-linejoin="round"/>
      <path d="M5 8.2h5" stroke="currentColor" stroke-width="1.2" stroke-linecap="round"/>
    </svg>
  {/if}
{/snippet}

{#snippet agentIcon()}
  <svg width="0.875rem" height="0.875rem" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 3.5 13.6 8a2 2 0 0 0 1.4 1.4l4.5 1.6-4.5 1.6a2 2 0 0 0-1.4 1.4L12 18.5 10.4 14A2 2 0 0 0 9 12.6L4.5 11 9 9.4A2 2 0 0 0 10.4 8z"/><path d="M18.5 3v3M17 4.5h3"/>
  </svg>
{/snippet}

{#snippet historyIcon()}
  <svg width="0.875rem" height="0.875rem" viewBox="0 0 15 15" fill="none" aria-hidden="true">
    <circle cx="7.5" cy="7.5" r="5.5" stroke="currentColor" stroke-width="1.35"/>
    <path d="M7.5 4.6v3.1l2 1.3" stroke="currentColor" stroke-width="1.35" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>
{/snippet}

{#snippet environmentItem(environment: Environment, isDefault: boolean)}
  <button class="menu-item" class:active={environment.id === activeEnvironmentId} type="button" onclick={() => useEnvironment(environment.id)} disabled={workspaceBlocked}>
    <span class="environment-menu-dot" class:in-use={environment.id === activeEnvironmentId} class:env-colored={Boolean(environment.color)} style:--env-color={environmentColorVar(environment)} aria-hidden="true"></span>
    <span class="environment-menu-name">{environment.name}</span>
    {#if isDefault}<small class="environment-menu-default">default</small>{:else if environmentHasValues(environment)}<small>{environmentValueCount(environment)}</small>{/if}
  </button>
{/snippet}

<div class="workspace-searchbar titlebar-drag-region">
  <div class="workspace-searchbar-left">
    <div class="workspace-switcher" use:dockToShell={switcherDocked}>
      {#if switcherDocked}
        <div class="workspace-mark"><KurloBird mode="still" branch size="2.75rem" /></div>
      {/if}
      <button class="btn btn-ghost workspace-switcher-trigger" type="button" onclick={toggleWorkspaceMenu} aria-label="Workspace switcher" aria-expanded={workspaceMenuOpen}>
        <svg width="0.9375rem" height="0.9375rem" viewBox="0 0 15 15" fill="none" aria-hidden="true">
          <path d="M4.5 6V4.2a3 3 0 016 0V6M3.2 6h8.6v6.2H3.2V6z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>
        </svg>
        <span>{activeWorkspace?.name ?? defaultWorkspace}</span>
        <Chevron />
      </button>
      {#if workspaceMenuOpen}
        <div class="workspace-menu">
          <div class="workspace-menu-top">
            <input class="field field-md" bind:value={workspaceSearch} placeholder="Filter workspaces…" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="none" />
            <button class="btn btn-secondary"
              type="button"
              onclick={createWorkspace}
              disabled={workspaceLimitReached}
            >Create</button>
          </div>
          <div class="workspace-menu-limit" class:limit-reached={workspaceLimitReached}>
            {workspaces.length}/{MAX_WORKSPACES} workspaces
          </div>
          <div class="workspace-menu-list">
            {#each filteredWorkspaces as workspace, eachIndex (eachIndex)}
              <div class="workspace-menu-item" class:active={workspace.id === activeWorkspaceId} class:invalid={workspace.isInvalid}>
                <button class="workspace-menu-select" type="button" onclick={() => switchWorkspace(workspace.id)}>
                  <span class="workspace-lock">
                    {#if workspace.isInvalid}
                      <span class="workspace-menu-badge" aria-hidden="true">!</span>
                    {:else}
                      <svg width="0.875rem" height="0.875rem" viewBox="0 0 15 15" fill="none" aria-hidden="true">
                        <path d="M4.5 6V4.3a3 3 0 016 0V6M3.2 6h8.6v6.2H3.2V6z" stroke="currentColor" stroke-width="1.3" stroke-linejoin="round"/>
                      </svg>
                    {/if}
                  </span>
                  <span>{workspace.name}</span>
                  <small>{workspace.isInvalid ? 'Fix workspace.yml first' : `${workspaceCollectionCountFor(workspace.id)} collections · ${workspaceRequestCountFor(workspace.id)} requests${workspace.apiSpecs?.specs.length ? ` · ${workspace.apiSpecs.specs.length} spec${workspace.apiSpecs.specs.length === 1 ? '' : 's'}` : ''}`}</small>
                </button>
                {#if workspaces.length >= 2}
                  <button class="btn btn-ghost btn-danger btn-icon workspace-delete-btn" type="button" onclick={(event) => { event.stopPropagation(); deleteWorkspace(workspace.id); }} aria-label="Delete workspace" disabled={workspaceBlocked || workspace.isInvalid}>
                    <svg width="0.8125rem" height="0.8125rem" viewBox="0 0 13 13" fill="none" aria-hidden="true">
                      <path d="M2 3.5h9M5 3.5V2.5h3v1M3.5 3.5l.5 7h5l.5-7" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" stroke-linejoin="round"/>
                    </svg>
                  </button>
                {/if}
              </div>
            {/each}
          </div>
          <button class="workspace-menu-footer" type="button" onclick={() => { workspaceMenuOpen = false; topView = 'overview'; }}>
            <svg width="0.875rem" height="0.875rem" viewBox="0 0 14 14" fill="none" aria-hidden="true">
              <path d="M2 2h4v4H2V2zM8 2h4v4H8V2zM2 8h4v4H2V8zM8 8h4v4H8V8z" stroke="currentColor" stroke-width="1.2"/>
            </svg>
            Workspace overview
          </button>
        </div>
      {/if}
    </div>
  </div>
  <div class="request-tab-strip" class:compact-pins={compactPins} role="tablist" use:tabListKeyboard>
    {#if pinnedRequests.length && !compactPins}
      {#if stripWidth >= 13}{@render overviewTab()}{/if}
      <div class="pinned-tabs" style:--pin-width={`${pinLayout.width}rem`} class:reordering={Boolean(draggedTabId)} class:instant={tabsInstant}>
        {#each visiblePins as req (req.id)}
          {@render requestTab(req, true)}
        {/each}
        {#if hiddenPinCount}
          <div class="tab-overflow" onfocusout={closeTabMenuOnFocusOut} onkeydowncapture={onTabMenuKeydown} role="presentation">
            <button class="btn btn-ghost btn-sm pinned-more" type="button" aria-label="More pinned tabs" aria-haspopup="listbox" aria-expanded={tabMenuOpen === 'pins'} onclick={event => toggleTabMenu(event.currentTarget, 'pins')}>
              {#if !visiblePins.length}<PinIcon />{/if}+{hiddenPinCount}
            </button>
            {#if tabMenuOpen === 'pins'}
              <div class="menu tab-overflow-menu" role="listbox" aria-label="Pinned tabs" use:floatingMenu={'end'}>
                <div class="menu-label">Pinned</div>
                {@render requestOptions(pinnedRequests)}
              </div>
            {/if}
          </div>
        {/if}
      </div>
    {/if}
    {#if tabsOverflowing && tabArrowsFit}
      <button class="btn btn-ghost btn-icon tabbar-icon tab-scroll-btn tab-scroll-prev" type="button" onclick={() => scrollTabs(-1)} aria-label="Scroll tabs left" aria-disabled={!tabsHiddenBefore}><Chevron direction="left" /></button>
    {/if}
    <div class="saved-request-tabs" class:reordering={Boolean(draggedTabId)} class:instant={tabsInstant} class:fade-start={tabsHiddenBefore} class:fade-end={tabsHiddenAfter} bind:this={tabListEl}>
      {#if !pinnedRequests.length}{@render overviewTab()}{/if}
      {#if collectionRunnerOpen}
        <div class="saved-request-tab runner-tab" class:active={topView === 'runner'} class:dirty={collectionRunnerRunning} use:middleClick={workspaceBlocked ? undefined : closeCollectionRunner}>
          <button class="saved-request-tab-btn" role="tab" type="button" aria-selected={topView === 'runner'} tabindex={topView === 'runner' ? 0 : -1} onclick={() => (topView = 'runner')} disabled={workspaceBlocked}>
            {@render runnerIcon()}
            <span class="tab-title">Runner</span>
          </button>
          <button class="tab-close" type="button" onclick={closeCollectionRunner} aria-label="Close runner tab" disabled={workspaceBlocked}><AddCloseIcon /></button>
        </div>
      {/if}
      {#if gitTabOpen}
        <div class="saved-request-tab runner-tab git-workspace-tab" class:active={topView === 'git'} class:dirty={gitChangeCount > 0} use:middleClick={closeGitTab}>
          <button class="saved-request-tab-btn" role="tab" type="button" aria-selected={topView === 'git'} tabindex={topView === 'git' ? 0 : -1} onclick={openGitTab}>
            {@render gitIcon()}
            <span class="tab-title">Git</span>
            {#if gitChangeCount > 0}
              <span class="git-tab-count">{gitChangeCount > 99 ? '99+' : gitChangeCount}</span>
            {/if}
          </button>
          <button class="tab-close" type="button" onclick={closeGitTab} aria-label="Close Git tab"><AddCloseIcon /></button>
        </div>
      {/if}
      {#if mockTabOpen}
        <div class="saved-request-tab runner-tab" class:active={topView === 'mock'} use:middleClick={closeMockTab}>
          <button class="saved-request-tab-btn" role="tab" type="button" aria-selected={topView === 'mock'} tabindex={topView === 'mock' ? 0 : -1} onclick={openMockTab}>
            {@render mockIcon()}
            <span class="tab-title">Mock</span>
            {#if mockRunning}
              <span class="mock-tab-dot" aria-label="Mock server is running"></span>
            {/if}
          </button>
          <button class="tab-close" type="button" onclick={closeMockTab} aria-label="Close Mock tab"><AddCloseIcon /></button>
        </div>
      {/if}
      {#if proxyTabOpen}
        <div class="saved-request-tab runner-tab" class:active={topView === 'proxy'} use:middleClick={closeProxyTab}>
          <button class="saved-request-tab-btn" role="tab" type="button" aria-selected={topView === 'proxy'} tabindex={topView === 'proxy' ? 0 : -1} onclick={openProxyTab}><ProxyIcon size="0.875rem" strokeWidth={2} /><span class="tab-title">Capture</span>{#if proxyRecording}<span class="mock-tab-dot" aria-label="Capture proxy is recording"></span>{/if}</button>
          <button class="tab-close" type="button" onclick={closeProxyTab} aria-label="Close Capture tab"><AddCloseIcon /></button>
        </div>
      {/if}
      {#if cookiesTabOpen}
        <div class="saved-request-tab runner-tab cookies-tab" class:active={topView === 'cookies'} use:middleClick={workspaceBlocked ? undefined : closeCookiesTab}>
          <button class="saved-request-tab-btn" role="tab" type="button" aria-selected={topView === 'cookies'} tabindex={topView === 'cookies' ? 0 : -1} onclick={openCookiesTab} disabled={workspaceBlocked}>
            {@render cookiesIcon()}
            <span class="tab-title">Cookies</span>
          </button>
          <button class="tab-close" type="button" onclick={closeCookiesTab} aria-label="Close Cookies tab" disabled={workspaceBlocked}><AddCloseIcon /></button>
        </div>
      {/if}
      {#if loadTestTabTitle}
        <div class="saved-request-tab runner-tab loadtest-tab" class:active={topView === 'loadtest'} class:unsaved={Boolean(loadTestTabUnsaved)} use:middleClick={workspaceBlocked ? undefined : closeLoadTestTab}>
          <button class="saved-request-tab-btn" role="tab" type="button" aria-selected={topView === 'loadtest'} tabindex={topView === 'loadtest' ? 0 : -1} onclick={openLoadTestTab}>
            {@render loadtestIcon()}
            <span class="tab-title">{loadTestTabTitle}</span>
          </button>
          <button class="tab-close" type="button" onclick={closeLoadTestTab} aria-label="Close load test tab" disabled={workspaceBlocked}><AddCloseIcon /></button>
        </div>
      {/if}
      {#if activeCollectionSettings}
        <div class="saved-request-tab runner-tab collection-settings-tab" bind:this={collectionTabEl} class:active={topView === 'collection'} use:middleClick={workspaceBlocked ? undefined : closeCollectionSettings}>
          <button class="saved-request-tab-btn" role="tab" type="button" aria-selected={topView === 'collection'} tabindex={topView === 'collection' ? 0 : -1} onclick={() => (topView = 'collection')} disabled={workspaceBlocked}>
            {@render collectionIcon(activeCollectionSettings)}
            <span class="tab-title">{activeFolderSettingsPath.at(-1) ?? activeCollectionSettings.name}</span>
          </button>
          <button class="tab-close" type="button" onclick={closeCollectionSettings} aria-label="Close collection settings" disabled={workspaceBlocked}><AddCloseIcon /></button>
        </div>
      {/if}
      {#if apiSpecVm.apiSpecView}
        <div class="saved-request-tab runner-tab apispec-tab" class:active={topView === 'apispec'} use:middleClick={() => apiSpecVm.closeApiSpecView()}>
          <button class="saved-request-tab-btn" role="tab" type="button" aria-selected={topView === 'apispec'} tabindex={topView === 'apispec' ? 0 : -1} onclick={() => (topView = 'apispec')}>
            <MenuIcon name="docs" />
            <span class="tab-title">{apiSpecTabTitle()}</span>
          </button>
          <button class="tab-close" type="button" onclick={() => apiSpecVm.closeApiSpecView()} aria-label="Close spec tab"><AddCloseIcon /></button>
        </div>
      {/if}
      {#if agentTabOpen}
        <div class="saved-request-tab runner-tab" class:active={topView === 'agent'} use:middleClick={closeAgentTab}>
          <button class="saved-request-tab-btn" role="tab" type="button" aria-selected={topView === 'agent'} tabindex={topView === 'agent' ? 0 : -1} onclick={openAgentTab}>
            {@render agentIcon()}
            <span class="tab-title">Agent</span>
          </button>
          <button class="tab-close" type="button" onclick={closeAgentTab} aria-label="Close agent"><AddCloseIcon /></button>
        </div>
      {/if}
      {#if historyDetailOpen}
        <div class="saved-request-tab runner-tab" class:active={topView === 'history'} use:middleClick={closeHistoryDetail}>
          <button class="saved-request-tab-btn" role="tab" type="button" aria-selected={topView === 'history'} tabindex={topView === 'history' ? 0 : -1} onclick={() => (topView = 'history')}>
            {@render historyIcon()}
            <span class="tab-title">History</span>
          </button>
          <button class="tab-close" type="button" onclick={closeHistoryDetail} aria-label="Close history entry"><AddCloseIcon /></button>
        </div>
      {/if}
      {#each regularRequests as req (req.id)}
        {@render requestTab(req, false)}
      {/each}
    </div>
    {#if tabsOverflowing && tabArrowsFit}
      <button class="btn btn-ghost btn-icon tabbar-icon tab-scroll-btn tab-scroll-next" type="button" onclick={() => scrollTabs(1)} aria-label="Scroll tabs right" aria-disabled={!tabsHiddenAfter}><Chevron direction="right" /></button>
    {/if}
    <button class="btn btn-ghost btn-icon tabbar-icon new-request-tab-btn" type="button" onclick={() => createDraftRequest()} data-shortcut="new-request" aria-label="New unsaved request" disabled={workspaceBlocked}><AddCloseIcon add /></button>
    {#if showTabMenu}
      <div class="tab-overflow" onfocusout={closeTabMenuOnFocusOut} onkeydowncapture={onTabMenuKeydown} role="presentation">
        <button class="btn btn-ghost btn-icon tabbar-icon tab-overflow-btn" class:active={tabMenuOpen === 'all'} type="button" onclick={event => toggleTabMenu(event.currentTarget, 'all')} aria-label="All open tabs" aria-haspopup="listbox" aria-expanded={tabMenuOpen === 'all'}>
          {#if compactPins}<PinIcon />{:else}<Chevron />{/if}
        </button>
        {#if tabMenuOpen === 'all'}
          <div class="menu tab-overflow-menu" role="listbox" aria-label="Open tabs" use:floatingMenu={'end'}>
            {#if pinnedRequests.length}
              <div class="menu-label">Pinned</div>
              {@render requestOptions(pinnedRequests)}
              <div class="menu-separator" role="separator"></div>
              <div class="menu-label">Open tabs</div>
            {/if}
            <button class="menu-item" role="option" class:active={topView === 'overview'} aria-selected={topView === 'overview'} type="button" onclick={() => pickTab(() => (topView = 'overview'))}>
              {@render overviewIcon()}
              <span class="tab-overflow-name">Overview</span>
            </button>
            {#if collectionRunnerOpen}
              <button class="menu-item" role="option" class:active={topView === 'runner'} aria-selected={topView === 'runner'} type="button" onclick={() => pickTab(() => (topView = 'runner'))} disabled={workspaceBlocked}>
                {@render runnerIcon()}
                <span class="tab-overflow-name">Runner</span>
              </button>
            {/if}
            {#if gitTabOpen}
              <button class="menu-item" role="option" class:active={topView === 'git'} aria-selected={topView === 'git'} type="button" onclick={() => pickTab(openGitTab)}>
                {@render gitIcon()}
                <span class="tab-overflow-name">Git</span>
              </button>
            {/if}
            {#if proxyTabOpen}
              <button class="menu-item" role="option" aria-selected={topView === 'proxy'} type="button" onclick={() => pickTab(openProxyTab)}>
                <ProxyIcon size="0.875rem" strokeWidth={2} />
                <span class="tab-overflow-name">Capture</span>
              </button>
            {/if}
            {#if mockTabOpen}
              <button class="menu-item" role="option" class:active={topView === 'mock'} aria-selected={topView === 'mock'} type="button" onclick={() => pickTab(openMockTab)}>
                {@render mockIcon()}
                <span class="tab-overflow-name">Mock</span>
              </button>
            {/if}
            {#if cookiesTabOpen}
              <button class="menu-item" role="option" class:active={topView === 'cookies'} aria-selected={topView === 'cookies'} type="button" onclick={() => pickTab(openCookiesTab)} disabled={workspaceBlocked}>
                {@render cookiesIcon()}
                <span class="tab-overflow-name">Cookies</span>
              </button>
            {/if}
            {#if loadTestTabTitle}
              <button class="menu-item" role="option" class:active={topView === 'loadtest'} aria-selected={topView === 'loadtest'} type="button" onclick={() => pickTab(openLoadTestTab)}>
                {@render loadtestIcon()}
                <span class="tab-overflow-name">{loadTestTabTitle}</span>
              </button>
            {/if}
            {#if activeCollectionSettings}
              <button class="menu-item" role="option" class:active={topView === 'collection'} aria-selected={topView === 'collection'} type="button" onclick={() => pickTab(() => (topView = 'collection'))} disabled={workspaceBlocked}>
                {@render collectionIcon(activeCollectionSettings)}
                <span class="tab-overflow-name">{activeFolderSettingsPath.at(-1) ?? activeCollectionSettings.name}</span>
              </button>
            {/if}
            {#if apiSpecVm.apiSpecView}
              <button class="menu-item" role="option" aria-selected={topView === 'apispec'} type="button" onclick={() => pickTab(() => (topView = 'apispec'))}>
                <MenuIcon name="docs" />
                <span class="tab-overflow-name">{apiSpecTabTitle()}</span>
              </button>
            {/if}
            {#if agentTabOpen}
              <button class="menu-item" role="option" class:active={topView === 'agent'} aria-selected={topView === 'agent'} type="button" onclick={() => pickTab(openAgentTab)}>
                {@render agentIcon()}
                <span class="tab-overflow-name">Agent</span>
              </button>
            {/if}
            {#if historyDetailOpen}
              <button class="menu-item" role="option" class:active={topView === 'history'} aria-selected={topView === 'history'} type="button" onclick={() => pickTab(() => (topView = 'history'))}>
                {@render historyIcon()}
                <span class="tab-overflow-name">History</span>
              </button>
            {/if}
            {@render requestOptions(regularRequests)}
          </div>
        {/if}
      </div>
    {/if}
  </div>
  <div class="titlebar-grab" aria-hidden="true"></div>
  <div class="searchbar-right">
    <div class="environment-switcher">
      <button class="btn btn-ghost select-trigger environment-select" class:env-none={!activeEnvironmentId} class:env-colored={Boolean(activeEnvironmentColor)} style:--env-color={activeEnvironmentColor} type="button" onclick={toggleEnvironmentMenu} data-shortcut="choose-environment" aria-label={activeEnvironmentId ? environmentLabel() : 'Select environment'} aria-expanded={environmentMenuOpen} disabled={workspaceBlocked}>
        <svg class="environment-select-icon" width="0.875rem" height="0.875rem" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true">
          <path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>
        </svg>
        <span>{environmentLabel()}</span>
        <Chevron />
      </button>
      {#if environmentMenuOpen}
        <div class="menu environment-menu">
          {#if environmentSearchVisible}
            <input class="field field-sm environment-menu-search" type="search" bind:value={environmentQuery} onkeydown={onEnvironmentSearchKeydown} placeholder="Filter environments…" aria-label="Filter environments" autocomplete="off" spellcheck="false" autocorrect="off" autocapitalize="none" />
          {/if}
          <div class="environment-menu-list" use:revealActiveEnvironment>
            {#if environmentMatches}
              {#each environmentMatches as environment (environment.id)}
                {@render environmentItem(environment, environmentMenu?.scoped === true && environment.id === environmentMenu.defaultId)}
              {:else}
                <div class="environment-menu-empty">No environment matches</div>
              {/each}
            {:else}
              <button class="menu-item" class:active={!activeEnvironmentId} type="button" onclick={() => useEnvironment('')} disabled={workspaceBlocked}>
                <span class="environment-menu-dot none" aria-hidden="true"></span>
                <span class="environment-menu-name">No environment</span>
              </button>
              {#if environmentMenu?.scoped}
                <div class="menu-label environment-menu-scope">Pinned to {environmentScopeName}</div>
                {#each environmentMenu.pinned as environment (environment.id)}
                  {@render environmentItem(environment, environment.id === environmentMenu.defaultId)}
                {/each}
                {#if environmentMenu.others.length}
                  <button class="menu-item environment-menu-others" type="button" aria-expanded={showOtherEnvironments} onclick={() => (otherEnvironmentsOpen = !otherEnvironmentsOpen)} disabled={workspaceBlocked || othersHoldActive}>
                    <Chevron direction="right" class="environment-menu-chevron" open={showOtherEnvironments} />
                    <span class="environment-menu-name">Other environments</span>
                    <small>{environmentMenu.others.length}</small>
                  </button>
                  {#if showOtherEnvironments}
                    {#each environmentMenu.others as environment (environment.id)}
                      {@render environmentItem(environment, false)}
                    {/each}
                  {/if}
                {/if}
              {:else}
                {#each activeWorkspaceEnvironments as environment, eachIndex (eachIndex)}
                  {@render environmentItem(environment, false)}
                {/each}
              {/if}
            {/if}
          </div>
          <div class="menu-separator" role="separator"></div>
          <button class="menu-item" type="button" onclick={() => { environmentMenuOpen = false; sidebarView = 'environments'; topView = 'environment'; }} disabled={workspaceBlocked}>
            <MenuIcon name="settings" />
            <span class="environment-menu-name">Manage environments</span>
          </button>
        </div>
      {/if}
    </div>
    <WindowControls />
  </div>
</div>

{#if requestTabMenu}
  <RequestTabMenu requestId={requestTabMenu.id} x={requestTabMenu.x} y={requestTabMenu.y} onclose={() => (requestTabMenu = null)} />
{/if}
