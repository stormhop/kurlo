<script lang="ts">
  import { selectName } from '../selectName';
  import EmptyState from './EmptyState.svelte';
  import Chevron from './Chevron.svelte';
  import CollectionIcon from './CollectionIcon.svelte';
  import CollectionIconPicker from './CollectionIconPicker.svelte';
  import { collectionIcons, type CollectionRef } from '../collectionIcons.svelte';
  import CollectionTreeMenu from './CollectionTreeMenu.svelte';
  import SpecsTree from './SpecsTree.svelte';
  import SpecsTreeMenu from './SpecsTreeMenu.svelte';
  import MatchText from './MatchText.svelte';
  import { apiSpecAttention, apiSpecGroupAttention, filterApiSpecs } from '../apiSpecs';
  import { addFileDropZone } from '../fileDrop';
  import { sidebarSections } from '../sidebarSections.svelte';
  import { vm as appVm } from '../stores/app.svelte';
  import { loadRunKey } from '../loadTests';
  import AddCloseIcon from './AddCloseIcon.svelte';
  import { tick, untrack } from 'svelte';
  import { SvelteMap, SvelteSet } from 'svelte/reactivity';
  import RequestTypeBadge from './RequestTypeBadge.svelte';
  import SidebarRequestRow from './SidebarRequestRow.svelte';
  import MenuIcon from './MenuIcon.svelte';
  import { floatingMenu } from '../floatingMenu';
  import AgentSidebar from './AgentSidebar.svelte';
  import { canGrowWindow, anchorOffset, createRowMeasurer, virtualOverscan, virtualizeRows, windowScrollTop, type VirtualRow, type VirtualWindow } from '../sidebarVirtual';
  import { WindowGrowth } from '../windowGrowth.svelte';
  import { uiScale } from '../uiScale';
  import { MAX_FOLDER_DEPTH, MAX_FOLDER_REQUESTS, NAME_MAX_LENGTH } from '../constants';
  import type {
    Collection,
    CollectionGroup,
    Environment,
    FolderGroup,
    HistoryDayGroup,
    RequestHistoryEntry,
    RequestSortMode,
    SavedRequest,
    SidebarView,
    WorkspaceDiagnostic,
  } from '../types/models';
  import type { TopView } from '../stores/ui';
  import { environmentColorVar } from '../environmentColors';
  import { fileManagerLabel } from '../utils';
  import RecentlyDeleted from './RecentlyDeleted.svelte';
  import SecretProvidersSidebar from './SecretProvidersSidebar.svelte';
  import type { LoadRunResult, LoadTest } from '../wire';

  import { movableRequest, type DropPlacement, type RequestDropTarget } from '../collections';
  import { EMPTY_SELECTION, applySelectionClick, pruneSelection, selectAllRequests, selectionModifiers, type RequestBatchActions, type RequestSelection } from '../sidebarSelection';
  type CollectionSidebarRow =
    | { type: 'onboarding'; key: string; height: number }
    | { type: 'starred-group'; key: string; height: number }
    | { type: 'collections-head'; key: string; height: number }
    | { type: 'starred'; key: string; height: number; req: SavedRequest }
    | { type: 'request'; key: string; height: number; req: SavedRequest; depth: number; menuKey: string }
    | { type: 'collection'; key: string; height: number; group: CollectionGroup }
    | { type: 'collection-empty'; key: string; height: number; collectionId: string; depth: number }
    | { type: 'loadtest'; key: string; height: number; collectionId: string; loadTest: LoadTest; depth: number }
    | { type: 'loadtest-group'; key: string; height: number; collectionId: string; count: number; collapsed: boolean; depth: number }
    | { type: 'folder'; key: string; height: number; folder: FolderGroup; collectionId: string; depth: number }
    | { type: 'folder-empty'; key: string; height: number; folder: FolderGroup; collectionId: string; depth: number };
  type HistorySidebarRow =
    | { type: 'day'; key: string; height: number; group: HistoryDayGroup }
    | { type: 'entry'; key: string; height: number; entry: RequestHistoryEntry };
  type EnvironmentSidebarRow =
    | { type: 'none'; key: string; height: number }
    | { type: 'environment'; key: string; height: number; environment: Environment };

  const ROW_HEIGHT = 30;
  const REQUEST_ROW_HEIGHT = 28;
  const COLLECTION_ROW_HEIGHT = 28;
  const LOADTEST_ROW_HEIGHT = 28;
  const FOLDER_ROW_HEIGHT = 30;
  const EMPTY_ROW_HEIGHT = 58;
  const FOLDER_EMPTY_ROW_HEIGHT = 124;
  const ONBOARDING_ROW_HEIGHT = 210;
  const HISTORY_DAY_ROW_HEIGHT = 36;
  const ENVIRONMENT_ROW_HEIGHT = 46;
  const ENVIRONMENT_NONE_ROW_HEIGHT = 46;
  const SECTION_HEAD_HEIGHT = 28;
  const COLLECTIONS_HEAD_KEY = 'collections-head';
  const STARRED_COLLAPSED_KEY = 'kurlo.sidebar.starredCollapsed.v1';
  const COLLECTION_CHILD_DEPTH = 0;
  const VIRTUAL_OVERSCAN = 8 * ROW_HEIGHT;

  let {
    sidebarView = $bindable<SidebarView>('collections'),
    sidebarSearch = $bindable(''),
    sidebarSearchInput = $bindable<HTMLInputElement | undefined>(),
    requestSortMode,
    setRequestSortMode,
    topView,
    activeRequestId,
    reveal = { id: '' },
    activeEnvironmentId,
    collectionGroups,
    historyGroups,
    pinnedRequests,
    starredRequestIds,
    activeWorkspaceEnvironments,
    openCollectionMenuId,
    openRequestMenuId,
    historyHeaderMenuOpen,
    openHistoryMenuId,
    openPostmanImport,
    openPostmanReport,
    createCollection,
    toggleCollectionCollapsed,
    toggleCollectionMenu,
    createNewRequest,
    renameCollection,
    openCollectionSettings,
    openFolderSettings = () => {},
    openOpenApiSettings,
    openApiUpdates = () => '',
    buildCollectionDocs,
    exportCollection,
    deleteCollection,
    duplicateCollection = () => {},
    moveCollection,
    moveRequests,
    requestSelection = EMPTY_SELECTION,
    setRequestSelection = () => {},
    deleteRequests = () => {},
    duplicateRequests = () => {},
    setRequestsStarred = () => {},
    switchRequest,
    requestTabLabel,
    toggleRequestMenu,
    renameRequest,
    duplicateRequest,
    duplicateRequestAs = () => {},
    copyRequestCurl,
    openRequestToSide,
    revealInFileManager,
    toggleRequestPinned,
    deleteRequest,
    toggleFolderCollapsed,
    openFolderMenuKey,
    toggleFolderMenu,
    createRequestInFolder,
    createSubfolder,
    renameFolder,
    openFindReplace,
    deleteFolder,
    duplicateFolder = () => {},
    createFolderInCollection,
    runFolder,
    toggleHistoryHeaderMenu,
    clearRequestHistory,
    toggleHistoryDay,
    openHistoryEntry,
    openHistoryDetail,
    activeHistoryId = '',
    saveHistoryEntryAsExample,
    historyTitle,
    statusClass,
    toggleHistoryEntryMenu,
    activeWorkspaceCollections,
    saveHistoryEntryToCollection,
    saveHistoryEntryToNewCollection,
    deleteHistoryEntry,
    createEnvironment,
    openGlobals,
    globalVariableCount,
    selectEnvironment,
    openEnvironment,
    renameEnvironment,
    environmentValueCount,
    openWorkspaceDiagnostic,
    activeLoadTestKey = '',
    openLoadTestMenuId = '',
    createLoadTest,
    createLoadTestFromRequest,
    openLoadTest,
    toggleLoadTestMenu,
    duplicateLoadTest,
    renameLoadTest,
    deleteLoadTest,
    runningLoadTestKey = '',
    loadRunResults = {},
    runLoadTest = () => {},
    exportLoadTest = () => {},
    loadLoadTestResult = () => {},
    workspaceBlocked = false,
    gone = false,
  }: {
    sidebarView: SidebarView;
    sidebarSearch: string;
    sidebarSearchInput?: HTMLInputElement;
    requestSortMode: RequestSortMode;
    setRequestSortMode: (mode: RequestSortMode) => void;
    topView: TopView;
    activeRequestId: string;
    reveal?: { id: string };
    activeEnvironmentId: string;
    collectionGroups: CollectionGroup[];
    historyGroups: HistoryDayGroup[];
    pinnedRequests: SavedRequest[];
    starredRequestIds: Set<string>;
    activeWorkspaceEnvironments: Environment[];
    openCollectionMenuId: string;
    openRequestMenuId: string;
    historyHeaderMenuOpen: boolean;
    openHistoryMenuId: string;
    openPostmanImport: () => void;
    openPostmanReport?: () => void;
    createCollection: () => void;
    toggleCollectionCollapsed: (id: string) => void;
    toggleCollectionMenu: (id: string, event: MouseEvent) => void;
    createNewRequest: (collectionId?: string) => void;
    renameCollection: (id: string, name?: string) => void | Promise<void>;
    openCollectionSettings: (id: string) => void | Promise<void>;
    openFolderSettings?: (collectionId: string, folderPath: string[]) => void | Promise<void>;
    openOpenApiSettings: (collectionId: string) => void | Promise<void>;
    openApiUpdates?: (collectionId: string) => string;
    buildCollectionDocs: (id: string) => void;
    exportCollection: (id: string) => void;
    deleteCollection: (id: string) => void;
    duplicateCollection?: (id: string) => void;
    moveCollection: (sourceId: string, targetId: string, placement: DropPlacement) => void;
    moveRequests: (ids: string[], collectionId: string, folderPath: string[], target?: RequestDropTarget) => unknown;
    requestSelection?: RequestSelection;
    setRequestSelection?: (selection: RequestSelection) => void;
    deleteRequests?: (ids: string[]) => void;
    duplicateRequests?: (ids: string[]) => void;
    setRequestsStarred?: (ids: string[], starred: boolean) => void;
    switchRequest: (id: string) => void;
    requestTabLabel: (request: SavedRequest) => string;
    toggleRequestMenu: (id: string, event: MouseEvent) => void;
    renameRequest: (id: string, name?: string) => void | Promise<void>;
    duplicateRequest: (id: string) => void;
    duplicateRequestAs?: (id: string) => void;
    copyRequestCurl: (id: string) => void;
    openRequestToSide: (id: string) => void;
    revealInFileManager?: (kind: 'request' | 'collection', id: string) => void;
    toggleRequestPinned: (id: string) => void;
    deleteRequest: (id: string) => void;
    toggleFolderCollapsed: (collectionId: string, path: string[]) => void;
    openFolderMenuKey: string;
    toggleFolderMenu: (key: string, event: MouseEvent) => void;
    createRequestInFolder: (collectionId: string, folderPath: string[]) => void;
    createSubfolder: (collectionId: string, parentPath: string[]) => void;
    renameFolder: (collectionId: string, folderPath: string[], name?: string) => void | Promise<void>;
    openFindReplace: (collectionId: string, folderPath?: string[]) => void;
    deleteFolder: (collectionId: string, folderPath: string[]) => void;
    duplicateFolder?: (collectionId: string, folderPath: string[]) => void;
    createFolderInCollection: (collectionId: string) => void;
    runFolder: (collectionId: string, folderPath: string[]) => void;
    toggleHistoryHeaderMenu: (event: MouseEvent) => void;
    clearRequestHistory: () => void;
    toggleHistoryDay: (key: string) => void;
    openHistoryEntry: (id: string) => void;
    openHistoryDetail: (id: string) => void;
    activeHistoryId?: string;
    saveHistoryEntryAsExample: (id: string) => void;
    historyTitle: (entry: RequestHistoryEntry) => string;
    statusClass: (statusCode: number) => string;
    toggleHistoryEntryMenu: (id: string, event: MouseEvent) => void;
    activeWorkspaceCollections: () => Collection[];
    saveHistoryEntryToCollection: (entryId: string, collectionId: string) => void;
    saveHistoryEntryToNewCollection: (entryId: string) => void;
    deleteHistoryEntry: (entryId: string) => void;
    createEnvironment: () => void;
    openGlobals: () => void;
    globalVariableCount: number;
    selectEnvironment: (environmentId: string) => void;
    openEnvironment: (environmentId: string) => void;
    renameEnvironment: (environmentId: string, name: string) => void | Promise<void>;
    environmentValueCount: (environment: Environment) => number;
    openWorkspaceDiagnostic: (diagnostics: WorkspaceDiagnostic[]) => void;
    activeLoadTestKey?: string;
    openLoadTestMenuId?: string;
    createLoadTest: (collectionId: string, requestIds?: string[]) => void;
    createLoadTestFromRequest: (requestId: string) => void;
    openLoadTest: (collectionId: string, loadTestId: string) => void;
    toggleLoadTestMenu: (id: string, event: MouseEvent) => void;
    duplicateLoadTest: (collectionId: string, loadTestId: string) => void;
    renameLoadTest: (collectionId: string, loadTestId: string, name?: string) => void | Promise<void>;
    deleteLoadTest: (collectionId: string, loadTestId: string) => void;
    runningLoadTestKey?: string;
    loadRunResults?: Record<string, LoadRunResult>;
    runLoadTest?: (collectionId: string, loadTestId: string) => void;
    exportLoadTest?: (collectionId: string, loadTestId: string) => void;
    loadLoadTestResult?: (collectionId: string, loadTestId: string) => void;
    workspaceBlocked?: boolean;
    gone?: boolean;
  } = $props();

  let hoveredRowKey = $state('');
  let draggingRequests = $state<SavedRequest[]>([]);
  let draggingRequestIds = $derived(new Set(draggingRequests.map(request => request.id)));
  let dragOverRequestId = $state('');
  let dragOverFolderKey = $state('');
  let requestDropPlacement = $state<DropPlacement>('before');
  let draggingCollectionId = $state('');
  let dragOverCollectionId = $state('');
  let dragOverPlacement = $state<DropPlacement>('before');
  let editingLoadTestId = $state('');
  let editingLoadTestCollectionId = $state('');
  let editingLoadTestName = $state('');
  let editingLoadTestInput = $state<HTMLInputElement>();

  $effect(() => {
    if (!editingLoadTestId || !editingLoadTestInput) return;
    editingLoadTestInput.focus();
    selectName(editingLoadTestInput);
  });

  function startLoadTestRename(collectionId: string, test: LoadTest, event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    editingLoadTestId = test.id;
    editingLoadTestCollectionId = collectionId;
    editingLoadTestName = test.name;
  }

  function cancelLoadTestRename() {
    editingLoadTestId = '';
    editingLoadTestCollectionId = '';
    editingLoadTestName = '';
    editingLoadTestInput = undefined;
  }

  async function commitLoadTestRename() {
    const collectionId = editingLoadTestCollectionId;
    const id = editingLoadTestId;
    const name = editingLoadTestName.trim();
    cancelLoadTestRename();
    if (id && name) await renameLoadTest(collectionId, id, name);
  }

  let editingCollectionId = $state('');
  let editingCollectionName = $state('');
  let editingCollectionInput = $state<HTMLInputElement | undefined>();
  let collectionListEl = $state<HTMLElement | undefined>();
  let historyListEl = $state<HTMLElement | undefined>();
  let environmentListEl = $state<HTMLElement | undefined>();
  let collectionScrollTop = $state(0);
  let collectionRestoreTop = 0;
  let historyScrollTop = $state(0);
  let environmentScrollTop = $state(0);
  let collectionViewportHeight = $state(0);
  let historyViewportHeight = $state(0);
  let environmentViewportHeight = $state(0);
  let pinnedCollapsed = $state(readStarredCollapsed());
  let starredExpanded = $derived(!pinnedCollapsed || Boolean(sidebarSearch.trim()));
  function readStarredCollapsed(): boolean {
    try {
      return localStorage.getItem(STARRED_COLLAPSED_KEY) === '1';
    } catch {
      return false;
    }
  }

  function toggleStarredCollapsed() {
    pinnedCollapsed = !pinnedCollapsed;
    try {
      if (pinnedCollapsed) localStorage.setItem(STARRED_COLLAPSED_KEY, '1');
      else localStorage.removeItem(STARRED_COLLAPSED_KEY);
    } catch {
      return;
    }
  }

  const collectionRowHeights = new SvelteMap<string, number>();
  const allSpecs = $derived(appVm.workspaceApiSpecs());
  const filtering = $derived(Boolean(sidebarSearch.trim()));
  const hasSpecs = $derived(Boolean(allSpecs?.sources.length));
  const matchedSpecs = $derived(filterApiSpecs(allSpecs, sidebarSearch)?.specs.length ?? 0);
  const treeFilterLabel = $derived(hasSpecs ? 'Filter requests and specs' : 'Filter requests');
  const specsAttention = $derived(apiSpecGroupAttention((allSpecs?.specs ?? []).map(spec => apiSpecAttention(appVm.apiSpecStatusOf(spec.id)))));
  const anyCollectionOpen = $derived(collectionGroups.some(group => !group.collection.collapsed));
  const collectionsCollapsed = $derived(!filtering && sidebarSections.isCollapsed('collections'));
  const specsCollapsed = $derived(!filtering && sidebarSections.isCollapsed('specs'));

  let specsTree = $state<SpecsTree>();
  let specsStartEl = $state<HTMLElement>();
  let specsHeadEl = $state<HTMLElement>();
  let specsBelow = $state(false);
  let treeMenuButton = $state<HTMLButtonElement>();
  let recentlyDeletedOpen = $state(false);
  const recentlyDeleted = $derived(appVm.trashForWorkspace(appVm.activeWorkspaceId, ['request', 'folder', 'collection']).length);

  function linkedSpec(collection: Collection) {
    const specId = collection.openapi?.spec || collection.specs?.[0] || '';
    return allSpecs?.specs.some(spec => spec.id === specId) ? specId : '';
  }

  function specsStart() {
    if (!collectionListEl || !specsStartEl) return 0;
    return specsStartEl.getBoundingClientRect().bottom - collectionListEl.getBoundingClientRect().top + collectionListEl.scrollTop;
  }

  function specsHeadPinned() {
    const list = collectionListEl;
    if (!list || !specsHeadEl) return false;
    return specsStart() + specsHeadEl.offsetHeight > list.scrollTop + list.clientHeight + 1;
  }

  function scrollListTo(top: number) {
    if (!collectionListEl) return;
    collectionListEl.scrollTop = Math.max(0, top);
    syncCollectionViewport();
  }

  async function toggleSpecs() {
    const wasCollapsed = specsCollapsed;
    const pinned = specsHeadPinned();
    if (!wasCollapsed && !pinned) {
      sidebarSections.setCollapsed('specs', true);
      return;
    }
    sidebarSections.open('specs');
    await tick();
    const list = collectionListEl;
    if (!list) return;
    const start = specsStart();
    scrollListTo(pinned ? start : Math.max(list.scrollTop, Math.min(start, list.scrollHeight - list.clientHeight)));
  }

  async function showLinkedSpec(specId: string) {
    sidebarSearch = '';
    appVm.openApiReference({ specId });
    sidebarSections.open('specs');
    await tick();
    const row = specsTree?.specOffset(specId);
    await tick();
    const list = collectionListEl;
    if (!row || !list || !specsHeadEl) return;
    const head = specsHeadEl.offsetHeight;
    const top = specsStart() + head + row.top;
    if (top >= list.scrollTop + head && top + row.height <= list.scrollTop + list.clientHeight && !specsHeadPinned()) return;
    scrollListTo(top - (list.clientHeight - row.height) / 2);
  }

  async function showLinkedCollection(collectionId: string) {
    sidebarSearch = '';
    sidebarSections.open('collections');
    await openCollectionSettings(collectionId);
    const collection = collectionsById.get(collectionId);
    if (collection?.collapsed) toggleCollectionCollapsed(collectionId);
    await tick();
    requestAnimationFrame(() => {
      syncCollectionViewport();
      const row = collectionRows.find(candidate => candidate.key === `collection:${collectionId}`);
      if (row) scrollToCollectionRow(row);
    });
  }

  $effect(() => {
    const target = sidebarSections.target;
    if (!target || !collectionListEl || !collectionViewportHeight) return;
    untrack(() => {
      sidebarSections.target = null;
      void tick().then(() => {
        if (target === 'specs') scrollListTo(specsStart());
        else if (collectionListEl && collectionListEl.scrollTop >= collectionRowsHeight) scrollListTo(collectionsHeadTop);
      });
    });
  });

  $effect(() => {
    const head = specsHeadEl;
    if (!head || workspaceBlocked) return;
    return addFileDropZone(head, paths => { void appVm.dropFilesOnApiSpecs(paths); });
  });

  $effect(() => {
    const root = collectionListEl;
    const start = specsStartEl;
    if (!root || !start) return;
    const observer = new IntersectionObserver(entries => {
      const entry = entries[entries.length - 1];
      specsBelow = !entry.isIntersecting && entry.boundingClientRect.top > root.getBoundingClientRect().top;
    }, { root });
    observer.observe(start);
    return () => observer.disconnect();
  });

  const showCollectionIcons = $derived(activeWorkspaceCollections().some(collection => collectionIcons.has(collection)));

  function editCollectionIcon(collection: CollectionRef) {
    appVm.closeFloatingMenus();
    if (collectionIcons.isEditing(collection)) collectionIcons.draft = null;
    else collectionIcons.edit(collection);
  }

  function folderCollectionRef(row: Extract<CollectionSidebarRow, { type: 'folder' }>): CollectionRef & { name: string } {
    return { id: row.collectionId, workspaceId: appVm.activeWorkspaceId, folderPath: row.folder.path, name: row.folder.name };
  }

  let collectionsById = $derived(new Map(collectionGroups.map(group => [group.collection.id, group.collection])));
  let collectionRows = $derived(buildCollectionRows());
  let collectionOverscan = $derived(virtualOverscan(collectionViewportHeight, VIRTUAL_OVERSCAN * $uiScale));
  const collectionGrowth = new WindowGrowth((): boolean => canGrowWindow(visibleCollectionRows));
  let visibleCollectionRows = $derived(virtualizeRows(collectionRows, collectionScrollTop, collectionViewportHeight, collectionOverscan, ROW_HEIGHT * $uiScale, collectionRowHeights, $uiScale, collectionGrowth.extra));
  let collectionRowsHeight = $derived(visibleCollectionRows.totalHeight);
  let collectionsHeadTop = $derived(anchorOffset(collectionRows, { key: COLLECTIONS_HEAD_KEY, delta: 0 }, collectionRowHeights, $uiScale) ?? 0);
  let collectionsHeadShown = $derived(collectionRows.some(row => row.type === 'collections-head'));
  let historyRows = $derived(buildHistoryRows());
  let treeRequests = $derived(collectionRows.flatMap(row => row.type === 'request' && !row.req.isInvalid ? [row.req] : []));
  let treeRequestOrder = $derived(treeRequests.map(request => request.id));
  let treeRequestsById = $derived(new Map(treeRequests.map(request => [request.id, request])));
  let selectedRequestIds = $derived(new Set(requestSelection.ids));
  let selectedRequests = $derived(requestSelection.ids.flatMap(id => treeRequestsById.get(id) ?? []));
  let selectionBatch = $derived(selectedRequests.length > 1 ? batchFor(selectedRequests) : undefined);

  $effect(() => {
    const pruned = pruneSelection(requestSelection, treeRequestOrder);
    if (pruned !== requestSelection) untrack(() => setRequestSelection(pruned));
  });

  const LOAD_RUN_STATUS: Record<string, string> = { passed: 'passed', failed: 'failed', stopped: 'stopped', error: 'did not finish' };

  $effect(() => {
    for (const row of visibleCollectionRows.rows) {
      if (row.type === 'loadtest' && !loadRunResults[loadRunKey(row.collectionId, row.loadTest.id)]) loadLoadTestResult(row.collectionId, row.loadTest.id);
    }
  });
  let historyOverscan = $derived(virtualOverscan(historyViewportHeight, VIRTUAL_OVERSCAN * $uiScale));
  const historyGrowth = new WindowGrowth((): boolean => canGrowWindow(visibleHistoryRows));
  let visibleHistoryRows = $derived(virtualizeRows(historyRows, historyScrollTop, historyViewportHeight, historyOverscan, ROW_HEIGHT * $uiScale, undefined, $uiScale, historyGrowth.extra));
  let environmentRows = $derived(buildEnvironmentRows());
  let environmentOverscan = $derived(virtualOverscan(environmentViewportHeight, VIRTUAL_OVERSCAN * $uiScale));
  const environmentGrowth = new WindowGrowth((): boolean => canGrowWindow(visibleEnvironmentRows));
  let visibleEnvironmentRows = $derived(virtualizeRows(environmentRows, environmentScrollTop, environmentViewportHeight, environmentOverscan, ROW_HEIGHT * $uiScale, undefined, $uiScale, environmentGrowth.extra));

  const windowGrowths: Array<[WindowGrowth, () => VirtualRow[], () => VirtualWindow<VirtualRow>]> = [
    [collectionGrowth, () => collectionRows, () => visibleCollectionRows],
    [historyGrowth, () => historyRows, () => visibleHistoryRows],
    [environmentGrowth, () => environmentRows, () => visibleEnvironmentRows],
  ];

  for (const [growth, rows, visible] of windowGrowths) {
    $effect.pre(() => {
      const next = rows();
      untrack(() => growth.rowsChanged(next.map(row => row.key)));
    });
    $effect(() => {
      growth.rendered(visible().rows.map(row => row.key));
    });
  }

  $effect(() => () => {
    for (const [growth] of windowGrowths) growth.destroy();
  });

  $effect.pre(() => {
    const suspended = gone;
    untrack(() => {
      for (const [growth] of windowGrowths) {
        if (suspended) growth.suspend();
        else growth.resume();
      }
    });
  });

  $effect(() => {
    if (!editingCollectionId || !editingCollectionInput) return;
    editingCollectionInput.focus();
    selectName(editingCollectionInput);
  });

  $effect(() => {
    const el = collectionListEl;
    if (el && collectionRestoreTop > 0 && el.scrollTop === 0) el.scrollTop = collectionRestoreTop;
  });

  $effect(() => {
    const el = historyListEl;
    if (el && historyScrollTop > 0 && el.scrollTop === 0) el.scrollTop = historyScrollTop;
  });

  $effect(() => {
    sidebarView;
    collectionRows.length;
    historyRows.length;
    environmentRows.length;
    requestAnimationFrame(() => {
      syncCollectionViewport();
      syncHistoryViewport();
      syncEnvironmentViewport();
    });
  });

  const measureRow = createRowMeasurer(collectionRowHeights);

  function trackViewport(node: HTMLElement, sync: () => void) {
    const observer = new ResizeObserver(() => sync());
    observer.observe(node);
    return { destroy() { observer.disconnect(); } };
  }

  function syncCollectionViewport(force = true) {
    if (!collectionListEl) return;
    collectionViewportHeight = collectionListEl.clientHeight;
    collectionScrollTop = windowScrollTop(collectionScrollTop, collectionListEl.scrollTop, collectionOverscan, force);
  }

  function syncHistoryViewport(force = true) {
    if (!historyListEl) return;
    historyViewportHeight = historyListEl.clientHeight;
    historyScrollTop = windowScrollTop(historyScrollTop, historyListEl.scrollTop, historyOverscan, force);
  }

  function syncEnvironmentViewport(force = true) {
    if (!environmentListEl) return;
    environmentViewportHeight = environmentListEl.clientHeight;
    environmentScrollTop = windowScrollTop(environmentScrollTop, environmentListEl.scrollTop, environmentOverscan, force);
  }

  let revealed = untrack(() => reveal);

  $effect(() => {
    if (reveal === revealed || !collectionListEl || !collectionViewportHeight) return;
    if (reveal.id !== activeRequestId) return;
    const key = `request:${reveal.id}`;
    const row = collectionRows.find(candidate => candidate.key === key);
    if (!row) return;
    revealed = reveal;
    untrack(() => scrollToCollectionRow(row));
  });

  $effect(() => {
    const target = appVm.sidebarRenameTarget;
    if (target) untrack(() => sidebarSections.open('collections'));
    if (!target || !collectionListEl) return;
    const row = collectionRows.find(candidate => target.folderPath.length
      ? candidate.type === 'folder' && candidate.collectionId === target.collectionId && candidate.folder.path.join('\u0000') === target.folderPath.join('\u0000')
      : candidate.type === 'collection' && candidate.group.collection.id === target.collectionId);
    if (!row) return;
    untrack(() => {
      appVm.sidebarRenameTarget = null;
      if (workspaceBlocked) return;
      scrollToCollectionRow(row);
      if (row.type === 'folder') {
        editingFolderKey = row.folder.key;
        editingFolderCollectionId = row.collectionId;
        editingFolderPath = [...row.folder.path];
        editingFolderName = row.folder.name;
      } else if (row.type === 'collection') {
        editingCollectionId = row.group.collection.id;
        editingCollectionName = row.group.collection.name;
      }
    });
  });

  function scrollToCollectionRow(row: CollectionSidebarRow) {
    const list = collectionListEl;
    const top = anchorOffset(collectionRows, { key: row.key, delta: 0 }, collectionRowHeights, $uiScale);
    if (!list || top === null) return;
    const height = collectionRowHeights.get(row.key) ?? row.height * $uiScale;
    const coveredTop = row.type === 'starred' || row.type === 'starred-group' ? 0 : SECTION_HEAD_HEIGHT * $uiScale;
    const coveredBottom = specsHeadEl?.offsetHeight ?? 0;
    if (top >= list.scrollTop + coveredTop && top + height <= list.scrollTop + list.clientHeight - coveredBottom) return;
    list.scrollTop = Math.max(0, top - (list.clientHeight - height) / 2);
    syncCollectionViewport();
  }

  function onCollectionScroll() {
    if (collectionListEl) collectionRestoreTop = collectionListEl.scrollTop;
    if (collectionListEl) {
      const top = Math.min(collectionListEl.scrollTop, collectionRowsHeight);
      const height = Math.min(collectionListEl.clientHeight, collectionRowsHeight - top);
      collectionGrowth.scrolled(top, height, visibleCollectionRows.before, visibleCollectionRows.totalHeight - visibleCollectionRows.after);
    }
    clearRequestHover();
    syncCollectionViewport(false);
  }

  function onHistoryScroll() {
    if (historyListEl) historyGrowth.scrolled(historyListEl.scrollTop, historyListEl.clientHeight, visibleHistoryRows.before, visibleHistoryRows.totalHeight - visibleHistoryRows.after);
    syncHistoryViewport(false);
  }

  function onEnvironmentScroll() {
    if (environmentListEl) environmentGrowth.scrolled(environmentListEl.scrollTop, environmentListEl.clientHeight, visibleEnvironmentRows.before, visibleEnvironmentRows.totalHeight - visibleEnvironmentRows.after);
    syncEnvironmentViewport(false);
  }

  function folderCanAcceptRequest(value: FolderGroup) {
    return (value.requests?.length ?? 0) < MAX_FOLDER_REQUESTS;
  }

  function folderCanAcceptSubfolder(value: FolderGroup) {
    return (value.path?.length ?? 0) < MAX_FOLDER_DEPTH;
  }

  function addFolderRows(rows: CollectionSidebarRow[], collectionId: string, folder: FolderGroup, depth: number, forceExpanded: boolean) {
    rows.push({ type: 'folder', key: `folder:${folder.key}`, height: FOLDER_ROW_HEIGHT, folder, collectionId, depth });
    if (folder.collapsed && !forceExpanded) return;
    if (!folder.children.length && !folder.requests.length && !sidebarSearch.trim()) {
      rows.push({ type: 'folder-empty', key: `folder-empty:${folder.key}`, height: FOLDER_EMPTY_ROW_HEIGHT, folder, collectionId, depth: depth + 1 });
    }
    for (const child of folder.children) addFolderRows(rows, collectionId, child, depth + 1, forceExpanded);
    for (const req of folder.requests) rows.push({ type: 'request', key: `request:${req.id}`, height: REQUEST_ROW_HEIGHT, req, depth: depth + 1, menuKey: `request:${req.id}` });
  }

  const LOAD_TEST_GROUPS_KEY = 'kurlo.sidebar.collapsedLoadTests.v1';
  const collapsedLoadTestGroups = new SvelteSet<string>(readCollapsedLoadTestGroups());

  function readCollapsedLoadTestGroups(): string[] {
    try {
      const stored = JSON.parse(localStorage.getItem(LOAD_TEST_GROUPS_KEY) ?? '[]');
      return Array.isArray(stored) ? stored.filter(value => typeof value === 'string') : [];
    } catch {
      return [];
    }
  }

  function folderLoadTestRequestIds(folder: FolderGroup): string[] {
    const own = folder.requests.filter(request => !request.isDraft && !request.isInvalid && ['', 'http', 'graphql'].includes(request.requestType ?? '')).map(request => request.id);
    return [...own, ...folder.children.flatMap(folderLoadTestRequestIds)];
  }

  function toggleLoadTestGroup(collectionId: string) {
    if (collapsedLoadTestGroups.has(collectionId)) collapsedLoadTestGroups.delete(collectionId);
    else collapsedLoadTestGroups.add(collectionId);
    try {
      localStorage.setItem(LOAD_TEST_GROUPS_KEY, JSON.stringify([...collapsedLoadTestGroups]));
    } catch {
      return;
    }
  }

  function buildCollectionRows(): CollectionSidebarRow[] {
    const rows: CollectionSidebarRow[] = [];
    const hasSearch = Boolean(sidebarSearch.trim());
    if (pinnedRequests.length) {
      rows.push({ type: 'starred-group', key: 'starred', height: COLLECTION_ROW_HEIGHT });
      if (starredExpanded) for (const req of pinnedRequests) rows.push({ type: 'starred', key: `pinned:${req.id}`, height: REQUEST_ROW_HEIGHT, req });
    }
    if (hasSearch && !collectionGroups.length) return rows;
    rows.push({ type: 'collections-head', key: COLLECTIONS_HEAD_KEY, height: SECTION_HEAD_HEIGHT });
    if (collectionsCollapsed) return rows;
    if (!collectionGroups.length && !pinnedRequests.length) {
      rows.push({ type: 'onboarding', key: 'onboarding', height: ONBOARDING_ROW_HEIGHT });
    }
    for (const group of collectionGroups) {
      rows.push({ type: 'collection', key: `collection:${group.collection.id}`, height: COLLECTION_ROW_HEIGHT, group });
      if (group.collection.collapsed && !hasSearch) continue;
      if (!group.folders.length && !group.rootRequests.length && !hasSearch) {
        rows.push({ type: 'collection-empty', key: `collection-empty:${group.collection.id}`, height: EMPTY_ROW_HEIGHT, collectionId: group.collection.id, depth: COLLECTION_CHILD_DEPTH });
      }
      for (const folder of group.folders) addFolderRows(rows, group.collection.id, folder, COLLECTION_CHILD_DEPTH, hasSearch);
      for (const req of group.rootRequests) rows.push({ type: 'request', key: `request:${req.id}`, height: REQUEST_ROW_HEIGHT, req, depth: COLLECTION_CHILD_DEPTH, menuKey: `request:${req.id}` });
      const query = sidebarSearch.trim().toLowerCase();
      const loadTests = (group.collection.loadTests ?? []).filter(loadTest => !query || loadTest.name.toLowerCase().includes(query));
      if (loadTests.length) {
        const collapsed = collapsedLoadTestGroups.has(group.collection.id) && !hasSearch;
        rows.push({ type: 'loadtest-group', key: `loadtest-group:${group.collection.id}`, height: FOLDER_ROW_HEIGHT, collectionId: group.collection.id, count: loadTests.length, collapsed, depth: COLLECTION_CHILD_DEPTH });
        if (!collapsed) {
          for (const loadTest of loadTests) rows.push({ type: 'loadtest', key: `loadtest:${loadRunKey(group.collection.id, loadTest.id)}`, height: LOADTEST_ROW_HEIGHT, collectionId: group.collection.id, loadTest, depth: COLLECTION_CHILD_DEPTH + 1 });
        }
      }
    }
    return rows;
  }

  type HistoryStatusFilter = 'all' | '2xx' | '3xx' | '4xx' | '5xx';
  const HISTORY_STATUS_FILTERS: HistoryStatusFilter[] = ['all', '2xx', '3xx', '4xx', '5xx'];
  let historyQuery = $state('');
  let historyStatusFilter = $state<HistoryStatusFilter>('all');

  function historyEntryMatches(entry: RequestHistoryEntry): boolean {
    if (historyStatusFilter !== 'all') {
      const code = entry.statusCode;
      if (historyStatusFilter === '2xx' && !(code >= 100 && code < 300)) return false;
      if (historyStatusFilter === '3xx' && !(code >= 300 && code < 400)) return false;
      if (historyStatusFilter === '4xx' && !(code >= 400 && code < 500)) return false;
      if (historyStatusFilter === '5xx' && !(code >= 500)) return false;
    }
    const query = historyQuery.trim().toLowerCase();
    if (!query) return true;
    return `${entry.request.method} ${entry.request.url} ${entry.request.name}`.toLowerCase().includes(query);
  }

  function historyPath(entry: RequestHistoryEntry): string {
    const url = entry.request.url.trim();
    const withoutVariableHost = url.replace(/^\{\{[^}]+\}\}/, '');
    if (withoutVariableHost !== url) return withoutVariableHost || url;
    try {
      const parsed = new URL(url);
      return `${parsed.pathname}${parsed.search}` || url;
    } catch {
      return url || historyTitle(entry);
    }
  }

  function historyTime(entry: RequestHistoryEntry): string {
    return new Date(entry.createdAt).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false });
  }

  function buildHistoryRows(): HistorySidebarRow[] {
    const rows: HistorySidebarRow[] = [];
    for (const group of historyGroups) {
      const entries = group.entries.filter(historyEntryMatches);
      if (!entries.length) continue;
      rows.push({ type: 'day', key: `day:${group.key}`, height: HISTORY_DAY_ROW_HEIGHT, group });
      if (!group.collapsed) {
        for (const entry of entries) rows.push({ type: 'entry', key: `history:${entry.id}`, height: ROW_HEIGHT, entry });
      }
    }
    return rows;
  }

  let editingEnvironmentId = $state('');
  let editingEnvironmentName = $state('');
  let editingEnvironmentInput = $state<HTMLInputElement>();

  $effect(() => {
    if (!editingEnvironmentId || !editingEnvironmentInput) return;
    editingEnvironmentInput.focus();
    selectName(editingEnvironmentInput);
  });

  $effect(() => {
    if (editingEnvironmentId && !activeWorkspaceEnvironments.some(environment => environment.id === editingEnvironmentId)) cancelEnvironmentRename();
  });

  function startEnvironmentRename(environment: Environment) {
    if (workspaceBlocked) return;
    editingEnvironmentId = environment.id;
    editingEnvironmentName = environment.name;
  }

  function cancelEnvironmentRename() {
    editingEnvironmentId = '';
    editingEnvironmentName = '';
    editingEnvironmentInput = undefined;
  }

  function commitEnvironmentRename() {
    const id = editingEnvironmentId;
    const name = editingEnvironmentName.trim();
    cancelEnvironmentRename();
    if (id && name) void renameEnvironment(id, name);
  }

  function onEnvironmentNameKeydown(event: KeyboardEvent) {
    if (event.key !== 'Enter' && event.key !== 'Escape') return;
    event.preventDefault();
    event.stopPropagation();
    if (event.key === 'Enter') commitEnvironmentRename();
    else cancelEnvironmentRename();
  }

  function buildEnvironmentRows(): EnvironmentSidebarRow[] {
    return [
      { type: 'none', key: 'environment:none', height: ENVIRONMENT_NONE_ROW_HEIGHT },
      ...activeWorkspaceEnvironments.map(environment => ({
        type: 'environment' as const,
        key: `environment:${environment.id}`,
        height: ENVIRONMENT_ROW_HEIGHT,
        environment,
      })),
    ];
  }

  function collectionDragDisabled() {
    return Boolean(workspaceBlocked || sidebarSearch.trim());
  }

  function clearCollectionDragState() {
    draggingCollectionId = '';
    dragOverCollectionId = '';
    dragOverPlacement = 'before';
  }

  function updateRequestHover(event: PointerEvent) {
    const row = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-sidebar-hover-key]') : null;
    hoveredRowKey = draggingRequests.length || draggingCollectionId ? '' : row?.dataset.sidebarHoverKey ?? '';
  }

  function clearRequestHover() {
    hoveredRowKey = '';
  }

  function batchFor(requests: SavedRequest[]): RequestBatchActions {
    const ids = requests.map(request => request.id);
    const starrable = requests.filter(request => !request.isDraft);
    const allStarred = starrable.length > 0 && starrable.every(request => starredRequestIds.has(request.id));
    const loadTestIds = requests.filter(request => !request.isDraft && ['', 'http', 'graphql'].includes(request.requestType ?? '')).map(request => request.id);
    const collectionIds = new Set(requests.map(request => request.collectionId));
    const loadTestCollectionId = collectionIds.size === 1 && loadTestIds.length ? requests[0].collectionId : '';
    return {
      count: requests.length,
      allStarred,
      canStar: starrable.length > 0,
      canLoadTest: Boolean(loadTestCollectionId),
      duplicate: () => duplicateRequests(ids),
      star: () => setRequestsStarred(ids, !allStarred),
      loadTest: () => { if (loadTestCollectionId) createLoadTest(loadTestCollectionId, loadTestIds); },
      remove: () => deleteRequests(ids),
    };
  }

  function onRequestRowClick(request: SavedRequest, event: MouseEvent): boolean {
    if (collectionListEl && !collectionListEl.contains(document.activeElement)) collectionListEl.focus({ preventScroll: true });
    const modifiers = selectionModifiers(event);
    const next = applySelectionClick(requestSelection, request.id, treeRequestOrder, activeRequestId, modifiers);
    if (next !== requestSelection) setRequestSelection(next);
    if (!modifiers.toggle && !modifiers.range) return false;
    event.preventDefault();
    return true;
  }

  function onRequestRowMenu(request: SavedRequest, menuKey: string, event: MouseEvent) {
    if (requestSelection.ids.length && !selectedRequestIds.has(request.id)) setRequestSelection({ ids: [], anchor: request.id });
    toggleRequestMenu(menuKey, event);
  }

  function clearRequestSelection() {
    setRequestSelection({ ids: [], anchor: requestSelection.anchor });
  }

  function onCollectionListKeydown(event: KeyboardEvent) {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.key.toLowerCase() !== 'a') return;
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement) return;
    if (!treeRequestOrder.length) return;
    event.preventDefault();
    event.stopPropagation();
    setRequestSelection(selectAllRequests(treeRequestOrder));
  }

  function clearRequestDragState() {
    clearRequestHover();
    draggingRequests = [];
    dragOverFolderKey = '';
    dragOverRequestId = '';
    requestDropPlacement = 'before';
  }

  function finishGroupDrop(moved: unknown) {
    if (draggingRequests.length > 1) {
      void Promise.resolve(moved).then(done => { if (done) clearRequestSelection(); });
    }
    clearRequestDragState();
  }

  function dragGhost(label: string) {
    const ghost = document.createElement('div');
    ghost.className = 'sidebar-drag-ghost';
    ghost.textContent = label;
    document.body.appendChild(ghost);
    setTimeout(() => ghost.remove(), 0);
    return ghost;
  }

  function onRequestDragStart(request: SavedRequest, event: DragEvent) {
    event.stopPropagation();
    if (collectionDragDisabled() || !movableRequest(request)) {
      event.preventDefault();
      return;
    }
    clearCollectionDragState();
    clearRequestHover();
    let group = [request];
    if (selectedRequestIds.has(request.id) && selectedRequests.length > 1) group = selectedRequests.filter(movableRequest);
    draggingRequests = group;
    event.dataTransfer?.setData('application/x-kurlo-request-id', request.id);
    event.dataTransfer?.setData('text/plain', group.map(candidate => candidate.id).join('\n'));
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      if (group.length > 1) event.dataTransfer.setDragImage(dragGhost(`${group.length} requests`), 12, 12);
    }
  }

  function sameFolder(left: SavedRequest, collectionId: string, path: string[]) {
    return left.collectionId === collectionId && JSON.stringify(left.folderPath ?? []) === JSON.stringify(path);
  }

  function canDropOnRequest(request: SavedRequest) {
    if (collectionDragDisabled() || !draggingRequests.length || !movableRequest(request) || draggingRequestIds.has(request.id)) return false;
    if (collectionById(request.collectionId)?.isInvalid) return false;
    if (requestSortMode !== 'name') return true;
    return draggingRequests.some(source => !sameFolder(source, request.collectionId, request.folderPath ?? []));
  }

  function refuseRequestDrop(event: DragEvent) {
    if (!draggingRequests.length) return;
    event.preventDefault();
    event.stopPropagation();
    dragOverRequestId = '';
    dragOverFolderKey = '';
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'none';
  }

  function onRequestDragOver(request: SavedRequest, event: DragEvent) {
    if (!canDropOnRequest(request)) { refuseRequestDrop(event); return; }
    event.preventDefault();
    event.stopPropagation();
    if (requestSortMode === 'name') {
      dragOverRequestId = '';
      dragOverFolderKey = folderDropKey(request.collectionId, request.folderPath ?? []);
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
      return;
    }
    dragOverFolderKey = '';
    const target = currentElement(event);
    if (!target) return;
    const rect = target.getBoundingClientRect();
    dragOverRequestId = request.id;
    requestDropPlacement = event.clientY > rect.top + rect.height / 2 ? 'after' : 'before';
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  }

  function onRequestDragLeave(event: DragEvent) {
    const target = currentElement(event);
    if (target && event.relatedTarget instanceof Node && target.contains(event.relatedTarget)) return;
    dragOverRequestId = '';
  }

  function onRequestDrop(request: SavedRequest, event: DragEvent) {
    if (!canDropOnRequest(request)) return;
    event.preventDefault();
    event.stopPropagation();
    const ids = draggingRequests.map(source => source.id);
    finishGroupDrop(requestSortMode === 'name'
      ? moveRequests(ids, request.collectionId, request.folderPath ?? [])
      : moveRequests(ids, request.collectionId, request.folderPath ?? [], { id: request.id, placement: requestDropPlacement }));
  }

  function folderDropKey(collectionId: string, path: string[]) {
    return JSON.stringify([collectionId, path]);
  }

  function canDropRequestInFolder(collectionId: string, path: string[]) {
    if (collectionDragDisabled() || !draggingRequests.length || collectionById(collectionId)?.isInvalid) return false;
    return draggingRequests.some(source => !sameFolder(source, collectionId, path));
  }

  function onFolderDragOver(collectionId: string, path: string[], event: DragEvent) {
    if (!canDropRequestInFolder(collectionId, path)) { refuseRequestDrop(event); return; }
    event.preventDefault();
    event.stopPropagation();
    dragOverRequestId = '';
    dragOverFolderKey = folderDropKey(collectionId, path);
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  }

  function onFolderDragLeave(event: DragEvent) {
    const target = currentElement(event);
    if (target && event.relatedTarget instanceof Node && target.contains(event.relatedTarget)) return;
    dragOverFolderKey = '';
  }

  function onFolderDrop(collectionId: string, path: string[], event: DragEvent) {
    if (!canDropRequestInFolder(collectionId, path)) return;
    event.preventDefault();
    event.stopPropagation();
    finishGroupDrop(moveRequests(draggingRequests.map(source => source.id), collectionId, path));
  }

  function collectionById(collectionId: string) {
    return collectionsById.get(collectionId);
  }

  function startCollectionInlineRename(collection: Collection, event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    editingCollectionId = collection.id;
    editingCollectionName = collection.name;
  }

  function cancelCollectionInlineRename() {
    editingCollectionId = '';
    editingCollectionName = '';
    editingCollectionInput = undefined;
  }

  async function commitCollectionInlineRename() {
    const collectionId = editingCollectionId;
    const name = editingCollectionName.trim();
    const collection = collectionById(collectionId);
    cancelCollectionInlineRename();
    if (!collection || !name || name === collection.name) return;
    await renameCollection(collectionId, name);
  }

  function onCollectionNameKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault();
      void commitCollectionInlineRename();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      cancelCollectionInlineRename();
    }
  }

  let editingFolderKey = $state('');
  let editingFolderCollectionId = $state('');
  let editingFolderPath = $state<string[]>([]);
  let editingFolderName = $state('');
  let editingFolderInput = $state<HTMLInputElement | undefined>();

  $effect(() => {
    if (!editingFolderKey || !editingFolderInput) return;
    editingFolderInput.focus();
    selectName(editingFolderInput);
  });

  function startFolderInlineRename(collectionId: string, folder: FolderGroup, event: MouseEvent) {
    if (workspaceBlocked) return;
    event.preventDefault();
    event.stopPropagation();
    editingFolderKey = folder.key;
    editingFolderCollectionId = collectionId;
    editingFolderPath = [...folder.path];
    editingFolderName = folder.name;
  }

  function cancelFolderInlineRename() {
    editingFolderKey = '';
    editingFolderCollectionId = '';
    editingFolderPath = [];
    editingFolderName = '';
    editingFolderInput = undefined;
  }

  async function commitFolderInlineRename() {
    const collectionId = editingFolderCollectionId;
    const path = editingFolderPath;
    const name = editingFolderName.trim();
    const editing = Boolean(editingFolderKey);
    cancelFolderInlineRename();
    if (!editing || !name || name === path.at(-1)) return;
    await renameFolder(collectionId, path, name);
  }

  function onFolderNameKeydown(event: KeyboardEvent) {
    if (event.key === 'Enter') {
      event.preventDefault();
      void commitFolderInlineRename();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      cancelFolderInlineRename();
    }
  }

  function currentElement(event: Event) {
    return event.currentTarget instanceof HTMLElement ? event.currentTarget : null;
  }

  function onCollectionDragStart(collectionId: string, event: DragEvent) {
    if (collectionDragDisabled()) {
      event.preventDefault();
      return;
    }
    clearRequestDragState();
    draggingCollectionId = collectionId;
    event.dataTransfer?.setData('application/x-kurlo-collection-id', collectionId);
    event.dataTransfer?.setData('text/plain', collectionId);
    if (event.dataTransfer) event.dataTransfer.effectAllowed = 'move';
  }

  function onCollectionDragOver(collectionId: string, event: DragEvent) {
    if (draggingRequests.length) { onFolderDragOver(collectionId, [], event); return; }
    if (collectionDragDisabled() || !draggingCollectionId || draggingCollectionId === collectionId) return;
    event.preventDefault();
    const target = currentElement(event);
    if (!target) return;
    const rect = target.getBoundingClientRect();
    dragOverCollectionId = collectionId;
    dragOverPlacement = event.clientY > rect.top + rect.height / 2 ? 'after' : 'before';
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'move';
  }

  function onCollectionDragLeave(event: DragEvent) {
    onFolderDragLeave(event);
    const target = currentElement(event);
    const nextTarget = event.relatedTarget;
    if (target && nextTarget instanceof Node && target.contains(nextTarget)) return;
    dragOverCollectionId = '';
  }

  function onCollectionDrop(collectionId: string, event: DragEvent) {
    if (draggingRequests.length) { onFolderDrop(collectionId, [], event); return; }
    if (collectionDragDisabled()) return;
    event.preventDefault();
    const sourceId = event.dataTransfer?.getData('application/x-kurlo-collection-id') || draggingCollectionId;
    if (sourceId && sourceId !== collectionId) {
      moveCollection(sourceId, collectionId, dragOverPlacement);
    }
    clearCollectionDragState();
  }

</script>

<aside class="sidebar" class:workspace-blocked={workspaceBlocked} onpointermove={updateRequestHover} onpointerover={updateRequestHover} onpointerleave={clearRequestHover}>
  <div class="sidebar-titlebar titlebar-drag-region"></div>

  {#if sidebarView === 'collections'}
    <div class="collections-panel">
      <div class="field field-md field-wrap sidebar-search">
        <svg width="0.75rem" height="0.75rem" viewBox="0 0 13 13" fill="none" aria-hidden="true">
          <circle cx="5.8" cy="5.8" r="3.8" stroke="currentColor" stroke-width="1.3"/>
          <path d="M8.7 8.7l2.7 2.7" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
        </svg>
        <input bind:this={sidebarSearchInput} bind:value={sidebarSearch} placeholder={`${treeFilterLabel}…`} aria-label={treeFilterLabel} spellcheck="false" disabled={workspaceBlocked} autocomplete="off" autocorrect="off" autocapitalize="none" />
      </div>
      <!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
      <div class="collection-list" role="list" tabindex="-1" bind:this={collectionListEl} use:trackViewport={syncCollectionViewport} onscroll={onCollectionScroll} onkeydown={onCollectionListKeydown}>
        {#if collectionsHeadShown}
          <div class="sidebar-section-track" style={`top: ${collectionsHeadTop}px; height: ${collectionRowsHeight - collectionsHeadTop}px`}>
            {#if selectionBatch}
              <div class="collections-head sidebar-section-head sidebar-selection-bar" role="status" aria-label="Request selection">
                <span class="sidebar-selection-count">{selectionBatch.count} selected</span>
                <div class="collections-head-actions">
                  <button class="btn btn-ghost btn-icon btn-sm" type="button" onclick={selectionBatch.remove} aria-label={`Delete ${selectionBatch.count} requests`} disabled={workspaceBlocked}><MenuIcon name="trash" /></button>
                  <button class="btn btn-ghost btn-icon btn-sm" type="button" onclick={clearRequestSelection} aria-label="Clear selection"><AddCloseIcon /></button>
                </div>
              </div>
            {:else}
              <div class="collections-head sidebar-section-head">
                <button class="sidebar-section-toggle" type="button" aria-label="Collection list" aria-expanded={!collectionsCollapsed} disabled={filtering} onclick={() => sidebarSections.setCollapsed('collections', !collectionsCollapsed)}>
                  <Chevron collapsed={collectionsCollapsed} />
                  <span>Collections</span>
                  {#if collectionsCollapsed}<span class="sidebar-section-count">{collectionGroups.length}</span>{/if}
                </button>
                <div class="collections-head-actions">
                  <CollectionTreeMenu {requestSortMode} {setRequestSortMode} {openPostmanImport} {openPostmanReport} {workspaceBlocked} anyOpen={anyCollectionOpen} canFold={collectionGroups.length > 0 && !filtering} toggleAll={() => void (anyCollectionOpen ? appVm.collapseAllCollections() : appVm.expandAllCollections())} deletedCount={recentlyDeleted} openRecentlyDeleted={() => (recentlyDeletedOpen = true)} bind:trigger={treeMenuButton} />
                  <RecentlyDeleted kinds={['request', 'folder', 'collection']} disabled={workspaceBlocked} anchor={treeMenuButton} bind:open={recentlyDeletedOpen} />
                  <button class="btn btn-ghost btn-icon btn-sm collection-add" type="button" onclick={createCollection} data-shortcut="new-collection" aria-label="New collection" disabled={workspaceBlocked}><AddCloseIcon add /></button>
                </div>
              </div>
            {/if}
          </div>
        {/if}
        {#if filtering && !collectionRows.length && !matchedSpecs}
          <EmptyState size="sidebar" title={hasSpecs ? 'Nothing matches this filter' : 'No requests match this filter'} className="history-empty" />
        {/if}
        <div role="presentation" style={`min-height: ${collectionRowsHeight}px`}>
        <div class="sidebar-virtual-spacer" style={`height: ${visibleCollectionRows.before}px`}></div>
        {#each visibleCollectionRows.rows as row (row.key)}
          <div class="sidebar-vrow" use:measureRow={row.key}>
          {#if row.type === 'onboarding'}
            <div class="sidebar-onboarding" role="status">
              <svg width="2.125rem" height="2.125rem" viewBox="0 0 32 32" fill="none" aria-hidden="true" opacity="0.4">
                <path d="M5 9h6l2 2h14v15a2 2 0 01-2 2H5a2 2 0 01-2-2V11a2 2 0 012-2z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>
              </svg>
              <p class="sidebar-onboarding-title">No collections yet</p>
              <p class="sidebar-onboarding-hint">Organize requests into collections — or import from Bruno/OpenCollection, Postman, Insomnia, OpenAPI, or HAR.</p>
              <div class="sidebar-onboarding-actions">
                <button class="btn btn-primary" type="button" onclick={createCollection} disabled={workspaceBlocked}>New collection</button>
                <button class="btn btn-secondary" type="button" onclick={openPostmanImport} disabled={workspaceBlocked}>Import collection</button>
              </div>
            </div>
          {:else if row.type === 'collections-head'}
            <div class="sidebar-section-space"></div>
          {:else if row.type === 'starred-group'}
            <button class="starred-head" type="button" onclick={toggleStarredCollapsed} aria-expanded={starredExpanded} disabled={filtering}>
              <Chevron collapsed={!starredExpanded} />
              <MenuIcon name="star" />
              <span>Starred</span>
              <span class="collection-count">{pinnedRequests.length}</span>
            </button>
          {:else if row.type === 'starred'}
            <div class="starred-row" role="listitem">
              <SidebarRequestRow
                filter={sidebarSearch}
                req={row.req}
                depth={COLLECTION_CHILD_DEPTH}
                menuKey={row.key}
                hovered={hoveredRowKey === row.key}
                {activeRequestId}
                {topView}
                {openRequestMenuId}
                {requestTabLabel}
                {switchRequest}
                {toggleRequestMenu}
                {renameRequest}
                {duplicateRequest}
                {duplicateRequestAs}
                {copyRequestCurl}
                {openRequestToSide}
                {revealInFileManager}
                {createLoadTestFromRequest}
                {toggleRequestPinned}
                {deleteRequest}
                {openWorkspaceDiagnostic}
                starred
                disabled={workspaceBlocked}
              />
            </div>
          {:else if row.type === 'request'}
            <SidebarRequestRow
              filter={sidebarSearch}
              req={row.req}
              depth={row.depth}
              menuKey={row.menuKey}
              hovered={hoveredRowKey === row.menuKey}
              dragEnabled={!collectionDragDisabled() && !collectionById(row.req.collectionId)?.isInvalid}
              dragging={draggingRequestIds.has(row.req.id)}
              selected={selectedRequestIds.has(row.req.id)}
              batch={selectedRequestIds.has(row.req.id) ? selectionBatch : undefined}
              onrowclick={(event) => onRequestRowClick(row.req, event)}
              onrowmenu={(event) => onRequestRowMenu(row.req, row.menuKey, event)}
              dropPlacement={dragOverRequestId === row.req.id ? requestDropPlacement : undefined}
              ondragstart={(event) => onRequestDragStart(row.req, event)}
              ondragover={(event) => onRequestDragOver(row.req, event)}
              ondragleave={onRequestDragLeave}
              ondrop={(event) => onRequestDrop(row.req, event)}
              ondragend={clearRequestDragState}
              {activeRequestId}
              {topView}
              {openRequestMenuId}
              {requestTabLabel}
              {switchRequest}
              {toggleRequestMenu}
              {renameRequest}
              {duplicateRequest}
              {duplicateRequestAs}
              {copyRequestCurl}
              {openRequestToSide}
              {revealInFileManager}
              {createLoadTestFromRequest}
              {toggleRequestPinned}
              {deleteRequest}
              {openWorkspaceDiagnostic}
              starred={starredRequestIds.has(row.req.id)}
              disabled={workspaceBlocked}
            />
          {:else if row.type === 'collection'}
            <div
              class="collection-group"
              class:has-diagnostic={Boolean(row.group.collection.workspaceDiagnostics?.length)}
              class:dragging={draggingCollectionId === row.group.collection.id}
              class:drop-before={dragOverCollectionId === row.group.collection.id && dragOverPlacement === 'before'}
              class:drop-after={dragOverCollectionId === row.group.collection.id && dragOverPlacement === 'after'}
              role="listitem"
              draggable={!row.group.collection.isInvalid && !collectionDragDisabled() && editingCollectionId !== row.group.collection.id}
              ondragstart={(event) => onCollectionDragStart(row.group.collection.id, event)}
              ondragover={(event) => onCollectionDragOver(row.group.collection.id, event)}
              ondragleave={onCollectionDragLeave}
              ondrop={(event) => onCollectionDrop(row.group.collection.id, event)}
              ondragend={clearCollectionDragState}
            >
              <div class="collection-folder hover-managed" class:customizing={collectionIcons.isEditing(row.group.collection)} class:request-drop-target={dragOverFolderKey === folderDropKey(row.group.collection.id, [])} class:hovered={hoveredRowKey === row.key} data-sidebar-hover-key={row.key} role="presentation" oncontextmenu={(event) => { if (workspaceBlocked || row.group.collection.isInvalid || event.target instanceof HTMLInputElement) return; event.preventDefault(); toggleCollectionMenu(row.group.collection.id, event); }}>
                <span class="collection-drag-handle" aria-hidden="true">
                  <svg width="0.625rem" height="0.875rem" viewBox="0 0 10 14" fill="none">
                    <circle cx="3" cy="3" r="1" fill="currentColor"/>
                    <circle cx="7" cy="3" r="1" fill="currentColor"/>
                    <circle cx="3" cy="7" r="1" fill="currentColor"/>
                    <circle cx="7" cy="7" r="1" fill="currentColor"/>
                    <circle cx="3" cy="11" r="1" fill="currentColor"/>
                    <circle cx="7" cy="11" r="1" fill="currentColor"/>
                  </svg>
                </span>
                <button class="collection-collapse" type="button" onclick={() => toggleCollectionCollapsed(row.group.collection.id)} aria-label={row.group.collection.collapsed ? 'Expand collection' : 'Collapse collection'} disabled={workspaceBlocked}>
                  <Chevron collapsed={row.group.collection.collapsed} />
                </button>
                {#if showCollectionIcons}
                  <button class="btn btn-ghost btn-icon collection-glyph" type="button" aria-label={`Change icon and color for ${row.group.collection.name}`} aria-haspopup="dialog" onclick={() => editCollectionIcon(row.group.collection)} disabled={workspaceBlocked || row.group.collection.isInvalid}>
                    <CollectionIcon collection={row.group.collection} />
                  </button>
                {/if}
                {#if collectionIcons.draft && collectionIcons.isEditing(row.group.collection) && !workspaceBlocked && !row.group.collection.isInvalid && !appVm.sidebarHidden}
                  <CollectionIconPicker collection={row.group.collection} draft={collectionIcons.draft} />
                {/if}
                {#if editingCollectionId === row.group.collection.id}
                  <input
                    class="collection-name-input"
                    maxlength={NAME_MAX_LENGTH}
                    bind:this={editingCollectionInput}
                    bind:value={editingCollectionName}
                    aria-label="Collection name"
                    spellcheck="false"
                    onblur={commitCollectionInlineRename}
                    onkeydown={onCollectionNameKeydown}
                    onclick={(event) => event.stopPropagation()}
                    ondblclick={(event) => event.stopPropagation()}
                    autocomplete="off"
                    autocorrect="off"
                    autocapitalize="none"
                  />
                {:else}
                  <button
                    class="collection-name"
                    type="button"
                    onclick={(event) => { event.stopPropagation(); if (row.group.collection.workspaceDiagnostics?.length) openWorkspaceDiagnostic(row.group.collection.workspaceDiagnostics); else void openCollectionSettings(row.group.collection.id); }}
                    disabled={workspaceBlocked}
                    ondblclick={(event) => { if (!workspaceBlocked) startCollectionInlineRename(row.group.collection, event); }}
                  ><MatchText text={row.group.collection.name} query={sidebarSearch} /></button>
                {/if}
                {#if row.group.collection.workspaceDiagnostics?.length}
                  <button
                    class="workspace-diagnostic-chip"
                    type="button"
                    aria-label="Collection YAML error"
                    onclick={(event) => { event.stopPropagation(); openWorkspaceDiagnostic(row.group.collection.workspaceDiagnostics ?? []); }}
                  >!</button>
                {/if}
                {#if openApiUpdates(row.group.collection.id)}
                  <button
                    class="openapi-update-dot"
                    type="button"
                    aria-label={`OpenAPI spec changed: ${openApiUpdates(row.group.collection.id)}`}
                    onclick={(event) => { event.stopPropagation(); void openOpenApiSettings(row.group.collection.id); }}
                    disabled={workspaceBlocked}
                  ></button>
                {/if}
                {#if linkedSpec(row.group.collection)}
                  <button class="btn btn-ghost btn-icon btn-sm sidebar-link-btn" type="button" aria-label={`Show the spec of ${row.group.collection.name}`} onclick={(event) => { event.stopPropagation(); void showLinkedSpec(linkedSpec(row.group.collection)); }} disabled={workspaceBlocked}><MenuIcon name="docs" /></button>
                {/if}
                <span class="collection-count">{row.group.requests.length}</span>
                {#if !row.group.collection.isInvalid}
                  <button class="btn btn-ghost btn-icon btn-sm collection-menu-btn" type="button" onclick={(event) => toggleCollectionMenu(row.group.collection.id, event)} aria-label="Collection menu" disabled={workspaceBlocked}>•••</button>
                {/if}
                {#if !row.group.collection.isInvalid && openCollectionMenuId === row.group.collection.id}
                  <div class="menu request-menu collection-menu" use:floatingMenu>
                    <button class="menu-item" type="button" onclick={() => createNewRequest(row.group.collection.id)} disabled={workspaceBlocked}><MenuIcon name="request" />Add request</button>
                    <button class="menu-item" type="button" onclick={() => createFolderInCollection(row.group.collection.id)} disabled={workspaceBlocked}><MenuIcon name="folder" />Add folder</button>
                    <button class="menu-item" type="button" onclick={() => createLoadTest(row.group.collection.id)} disabled={workspaceBlocked}><MenuIcon name="load" />New load test</button>
                    <div class="menu-separator" role="separator"></div>
                    <button class="menu-item" type="button" onclick={() => openCollectionSettings(row.group.collection.id)} disabled={workspaceBlocked}><MenuIcon name="settings" />Settings</button>
                    <button class="menu-item" type="button" onclick={() => editCollectionIcon(row.group.collection)} disabled={workspaceBlocked}><MenuIcon name="palette" />Change icon and color…</button>
                    <button class="menu-item" type="button" onclick={() => renameCollection(row.group.collection.id)} disabled={workspaceBlocked}><MenuIcon name="rename" />Rename</button>
                    <button class="menu-item" type="button" onclick={() => duplicateCollection(row.group.collection.id)} disabled={workspaceBlocked}><MenuIcon name="duplicate" />Duplicate</button>
                    <button class="menu-item" type="button" onclick={() => openFindReplace(row.group.collection.id)} disabled={workspaceBlocked}><MenuIcon name="replace" />Find and replace…</button>
                    <button class="menu-item" type="button" onclick={() => openOpenApiSettings(row.group.collection.id)} disabled={workspaceBlocked}><MenuIcon name="import" />OpenAPI sync…</button>
                    {#if linkedSpec(row.group.collection)}<button class="menu-item" type="button" onclick={() => showLinkedSpec(linkedSpec(row.group.collection))}><MenuIcon name="docs" />Show spec</button>{:else if row.group.collection.openapi}<button class="menu-item" type="button" onclick={() => appVm.openApiReference({ collectionId: row.group.collection.id })}><MenuIcon name="docs" />API reference</button>{/if}
                    <button class="menu-item" type="button" onclick={() => buildCollectionDocs(row.group.collection.id)} disabled={workspaceBlocked}><MenuIcon name="docs" />Build documentation</button>
                    <button class="menu-item" type="button" onclick={() => exportCollection(row.group.collection.id)} disabled={workspaceBlocked}><MenuIcon name="export" />Export…</button>
                    {#if revealInFileManager && fileManagerLabel()}<button class="menu-item" type="button" onclick={() => revealInFileManager('collection', row.group.collection.id)}><MenuIcon name="open" />{fileManagerLabel()}</button>{/if}
                    <div class="menu-separator" role="separator"></div>
                    <button class="menu-item danger" type="button" onclick={() => deleteCollection(row.group.collection.id)} disabled={workspaceBlocked}><MenuIcon name="trash" />Delete collection</button>
                  </div>
                {/if}
              </div>
            </div>
          {:else if row.type === 'loadtest-group'}
            <div class="collection-tree-node" style={`--tree-depth: ${row.depth}`}>
              <div class="collection-subfolder sidebar-loadtest-group hover-managed" class:hovered={hoveredRowKey === row.key} data-sidebar-hover-key={row.key} role="presentation">
                <button class="subfolder-collapse" type="button" onclick={() => toggleLoadTestGroup(row.collectionId)} aria-label={row.collapsed ? 'Expand load tests' : 'Collapse load tests'} aria-expanded={!row.collapsed}>
                  <Chevron collapsed={row.collapsed} />
                </button>
                <span class="folder-title sidebar-loadtest-group-title"><span class="sidebar-loadtest-icon" aria-hidden="true"><MenuIcon name="load" /></span>Load tests</span>
                <span class="collection-count">{row.count}</span>
                <button class="btn btn-ghost btn-icon btn-sm folder-menu-btn" type="button" onclick={() => createLoadTest(row.collectionId)} aria-label="New load test" disabled={workspaceBlocked}><AddCloseIcon add /></button>
              </div>
            </div>
          {:else if row.type === 'loadtest'}
            {@const testKey = loadRunKey(row.collectionId, row.loadTest.id)}
            {@const running = runningLoadTestKey === testKey}
            <div
              class="collection-request-wrap hover-managed"
              class:hovered={hoveredRowKey === row.key}
              data-sidebar-hover-key={row.key}
              class:in-folder={true}
              class:active={testKey === activeLoadTestKey && topView === 'loadtest'}
              style={`--tree-depth: ${row.depth}`}
            >
              {#if editingLoadTestId === row.loadTest.id && editingLoadTestCollectionId === row.collectionId}
                <input class="field field-sm sidebar-request-title-input" maxlength={NAME_MAX_LENGTH} bind:this={editingLoadTestInput} bind:value={editingLoadTestName} aria-label="Load test name" spellcheck="false" onblur={commitLoadTestRename} onkeydown={(event) => {
                  if (event.key === 'Enter') { event.preventDefault(); void commitLoadTestRename(); }
                  else if (event.key === 'Escape') { event.preventDefault(); cancelLoadTestRename(); }
                }}
                  autocomplete="off"
                  autocorrect="off"
                  autocapitalize="none"
                />
              {:else}
              <button
                class="collection-request"
                type="button"
                onclick={() => openLoadTest(row.collectionId, row.loadTest.id)}
                ondblclick={(event) => { if (!workspaceBlocked && !running) startLoadTestRename(row.collectionId, row.loadTest, event); }}
                oncontextmenu={(event) => { if (workspaceBlocked) return; event.preventDefault(); toggleLoadTestMenu(testKey, event); }}
                disabled={workspaceBlocked}
              >
                <span class="sidebar-loadtest-icon" aria-hidden="true"><MenuIcon name="load" /></span>
                <span class="collection-title"><MatchText text={row.loadTest.name} query={sidebarSearch} /></span>
                {#if running}
                  <span class="sidebar-loadtest-status running"><span class="sr-only">running</span></span>
                {:else if loadRunResults[testKey]}
                  {@const status = loadRunResults[testKey].status}
                  <span class="sidebar-loadtest-status {status}"><span class="sr-only">last run {LOAD_RUN_STATUS[status] ?? status}</span></span>
                {/if}
              </button>
              {/if}
              <button class="btn btn-ghost btn-icon btn-sm request-menu-btn" type="button" onclick={(event) => toggleLoadTestMenu(testKey, event)} aria-label="Load test menu" disabled={workspaceBlocked}>•••</button>
              {#if openLoadTestMenuId === testKey}
                <div class="menu request-menu" use:floatingMenu>
                  <button class="menu-item" type="button" onclick={() => runLoadTest(row.collectionId, row.loadTest.id)} disabled={workspaceBlocked || Boolean(runningLoadTestKey)}><MenuIcon name="play" />Run with k6</button>
                  <button class="menu-item" type="button" onclick={() => exportLoadTest(row.collectionId, row.loadTest.id)}><MenuIcon name="export" />Export k6 script</button>
                  <div class="menu-separator" role="separator"></div>
                  <button class="menu-item" type="button" onclick={() => renameLoadTest(row.collectionId, row.loadTest.id)} disabled={workspaceBlocked || running}><MenuIcon name="rename" />Rename</button>
                  <button class="menu-item" type="button" onclick={() => duplicateLoadTest(row.collectionId, row.loadTest.id)} disabled={workspaceBlocked}><MenuIcon name="duplicate" />Duplicate</button>
                  <div class="menu-separator" role="separator"></div>
                  <button class="menu-item danger" type="button" onclick={() => deleteLoadTest(row.collectionId, row.loadTest.id)} disabled={workspaceBlocked || running}><MenuIcon name="trash" />Delete</button>
                </div>
              {/if}
            </div>
          {:else if row.type === 'collection-empty'}
            <div class="collection-empty" role="status" style={`--tree-depth: ${row.depth}`}>
              <button type="button" class="collection-empty-row" onclick={() => createNewRequest(row.collectionId)} disabled={workspaceBlocked}>
                <span class="collection-empty-plus" aria-hidden="true"><AddCloseIcon add /></span>
                Add request
              </button>
              <button type="button" class="collection-empty-row" onclick={() => createFolderInCollection(row.collectionId)} disabled={workspaceBlocked}>
                <span class="collection-empty-plus" aria-hidden="true"><AddCloseIcon add /></span>
                Add folder
              </button>
            </div>
          {:else if row.type === 'folder'}
            {@const folderRef = folderCollectionRef(row)}
            <div class="collection-tree-node" style={`--tree-depth: ${row.depth}`}>
              <div ondragover={(event) => onFolderDragOver(row.collectionId, row.folder.path, event)} ondragleave={onFolderDragLeave} ondrop={(event) => onFolderDrop(row.collectionId, row.folder.path, event)} class:request-drop-target={dragOverFolderKey === folderDropKey(row.collectionId, row.folder.path)} class:customizing={collectionIcons.isEditing(folderRef)} class="collection-subfolder hover-managed" class:hovered={hoveredRowKey === row.key} data-sidebar-hover-key={row.key} role="presentation" oncontextmenu={(event) => { if (workspaceBlocked) return; event.preventDefault(); toggleFolderMenu(row.folder.key, event); }}>
                <button class="subfolder-collapse" type="button" onclick={() => toggleFolderCollapsed(row.collectionId, row.folder.path)} aria-label={row.folder.collapsed ? 'Expand folder' : 'Collapse folder'} disabled={workspaceBlocked}>
                  <Chevron collapsed={row.folder.collapsed} />
                </button>
                {#if collectionIcons.showFolderIcons(folderRef)}
                  <button class="btn btn-ghost btn-icon folder-glyph" type="button" aria-label={`Change icon and color for ${row.folder.name}`} aria-haspopup="dialog" onclick={() => editCollectionIcon(folderRef)} disabled={workspaceBlocked}>
                    <CollectionIcon collection={folderRef} size="0.8125rem" />
                  </button>
                {/if}
                {#if collectionIcons.draft && collectionIcons.isEditing(folderRef) && !workspaceBlocked && !appVm.sidebarHidden}
                  <CollectionIconPicker collection={folderRef} draft={collectionIcons.draft} />
                {/if}
                {#if editingFolderKey === row.folder.key}
                  <input
                    class="collection-name-input folder-name-input"
                    maxlength={NAME_MAX_LENGTH}
                    bind:this={editingFolderInput}
                    bind:value={editingFolderName}
                    aria-label="Folder name"
                    spellcheck="false"
                    onblur={commitFolderInlineRename}
                    onkeydown={onFolderNameKeydown}
                    onclick={(event) => event.stopPropagation()}
                    ondblclick={(event) => event.stopPropagation()}
                    autocomplete="off"
                    autocorrect="off"
                    autocapitalize="none"
                  />
                {:else}
                  <button class="folder-title folder-name" type="button" onclick={(event) => { event.stopPropagation(); void openFolderSettings(row.collectionId, row.folder.path); }} ondblclick={(event) => startFolderInlineRename(row.collectionId, row.folder, event)} disabled={workspaceBlocked}><MatchText text={row.folder.name} query={sidebarSearch} /></button>
                {/if}
                <span class="collection-count">{row.folder.requestCount}</span>
                <button class="btn btn-ghost btn-icon btn-sm folder-menu-btn" type="button" onclick={(event) => toggleFolderMenu(row.folder.key, event)} aria-label="Folder menu" disabled={workspaceBlocked}>•••</button>
                {#if openFolderMenuKey === row.folder.key}
                  {@const folderLoadIds = folderLoadTestRequestIds(row.folder)}
                  <div class="menu request-menu folder-menu" use:floatingMenu>
                    <button class="menu-item"
                      type="button"
                      disabled={workspaceBlocked || !folderCanAcceptRequest(row.folder)}
                      onclick={() => createRequestInFolder(row.collectionId, row.folder.path)}
                    ><MenuIcon name="request" />Add request</button>
                    <button class="menu-item"
                      type="button"
                      disabled={workspaceBlocked || !folderCanAcceptSubfolder(row.folder)}
                      onclick={() => createSubfolder(row.collectionId, row.folder.path)}
                    ><MenuIcon name="folder" />Add subfolder</button>
                    <div class="menu-separator" role="separator"></div>
                    <button class="menu-item" type="button" onclick={() => runFolder(row.collectionId, row.folder.path)} disabled={workspaceBlocked}><MenuIcon name="play" />Run folder</button>
                    <button class="menu-item" type="button" onclick={() => createLoadTest(row.collectionId, folderLoadIds)} disabled={workspaceBlocked || !folderLoadIds.length}><MenuIcon name="load" />New load test from folder</button>
                    <button class="menu-item" type="button" onclick={() => openFindReplace(row.collectionId, row.folder.path)} disabled={workspaceBlocked}><MenuIcon name="replace" />Find and replace…</button>
                    <button class="menu-item" type="button" onclick={() => openFolderSettings(row.collectionId, row.folder.path)} disabled={workspaceBlocked}><MenuIcon name="settings" />Settings</button>
                    <button class="menu-item" type="button" onclick={() => editCollectionIcon(folderRef)} disabled={workspaceBlocked}><MenuIcon name="palette" />Change icon and color…</button>
                    <button class="menu-item" type="button" onclick={() => renameFolder(row.collectionId, row.folder.path)} disabled={workspaceBlocked}><MenuIcon name="rename" />Rename</button>
                    <button class="menu-item" type="button" onclick={() => duplicateFolder(row.collectionId, row.folder.path)} disabled={workspaceBlocked}><MenuIcon name="duplicate" />Duplicate</button>
                    <div class="menu-separator" role="separator"></div>
                    <button class="menu-item danger" type="button" onclick={() => deleteFolder(row.collectionId, row.folder.path)} disabled={workspaceBlocked}><MenuIcon name="trash" />Delete folder</button>
                  </div>
                {/if}
              </div>
            </div>
          {:else if row.type === 'folder-empty'}
            <div ondragover={(event) => onFolderDragOver(row.collectionId, row.folder.path, event)} ondragleave={onFolderDragLeave} ondrop={(event) => onFolderDrop(row.collectionId, row.folder.path, event)} class="collection-empty folder-empty" role="status" style={`--tree-depth: ${row.depth}`}>
              <div class="folder-empty-copy">
                <span>Folder is empty</span>
                <small>Add a request, a folder, or drag items here to group them together.</small>
              </div>
              <button type="button" class="collection-empty-row" onclick={() => createRequestInFolder(row.collectionId, row.folder.path)} disabled={workspaceBlocked || !folderCanAcceptRequest(row.folder)}>
                <span class="collection-empty-plus" aria-hidden="true"><AddCloseIcon add /></span>
                Add request
              </button>
              <button type="button" class="collection-empty-row" onclick={() => createSubfolder(row.collectionId, row.folder.path)} disabled={workspaceBlocked || !folderCanAcceptSubfolder(row.folder)}>
                <span class="collection-empty-plus" aria-hidden="true"><AddCloseIcon add /></span>
                Add folder
              </button>
            </div>
          {/if}
          </div>
        {/each}
        <div class="sidebar-virtual-spacer" style={`height: ${visibleCollectionRows.after}px`}></div>
        </div>
        {#if !filtering || matchedSpecs}
          <div class="sidebar-section-gap" bind:this={specsStartEl}></div>
          <div class="collections-head sidebar-section-head sidebar-specs-head" bind:this={specsHeadEl} style="--wails-drop-target: drop">
            {#if hasSpecs}
              <button class="sidebar-section-toggle" type="button" aria-label="Spec list" aria-expanded={!specsCollapsed} disabled={filtering} onclick={toggleSpecs}>
                <Chevron collapsed={specsCollapsed} />
                <span>Specs</span>
                {#if specsCollapsed || specsBelow}
                  {#if specsAttention}<span class="apispec-sidebar-dot" data-kind={specsAttention} role="img" aria-label="Some specs need attention"></span>{/if}
                  <span class="sidebar-section-count">{filtering ? matchedSpecs : allSpecs?.specs.length}</span>
                {/if}
              </button>
            {:else}
              <span class="sidebar-section-label">Specs</span>
            {/if}
            <div class="collections-head-actions">
              {#if hasSpecs}<SpecsTreeMenu {workspaceBlocked} canFold={!filtering} />{/if}
              <button class="btn btn-ghost btn-icon btn-sm collection-add" type="button" onclick={() => appVm.openAddApiSpecs()} aria-label="Add specs" disabled={workspaceBlocked}><AddCloseIcon add /></button>
            </div>
          </div>
          {#if hasSpecs && !specsCollapsed}
            <SpecsTree bind:this={specsTree} {workspaceBlocked} filter={sidebarSearch} scrollTop={collectionScrollTop - collectionRowsHeight - SECTION_HEAD_HEIGHT * $uiScale} viewportHeight={collectionViewportHeight} overscan={collectionOverscan} showCollection={showLinkedCollection} />
          {/if}
        {/if}
      </div>
    </div>
  {:else if sidebarView === 'history'}
    <div class="history-panel">
      <div class="history-head">
        <span>History</span>
        <button class="btn btn-ghost btn-icon btn-sm history-menu-btn" type="button" onclick={toggleHistoryHeaderMenu} aria-label="History menu" disabled={workspaceBlocked}>•••</button>
        {#if historyHeaderMenuOpen}
          <div class="menu request-menu history-header-menu" use:floatingMenu>
            <button class="menu-item danger" type="button" onclick={clearRequestHistory} disabled={workspaceBlocked}><MenuIcon name="trash" />Clear all</button>
          </div>
        {/if}
      </div>
      {#if historyGroups.length}
        <div class="field field-md field-wrap sidebar-search">
          <svg width="0.75rem" height="0.75rem" viewBox="0 0 13 13" fill="none" aria-hidden="true">
            <circle cx="5.8" cy="5.8" r="3.8" stroke="currentColor" stroke-width="1.3"/>
            <path d="M8.7 8.7l2.7 2.7" stroke="currentColor" stroke-width="1.3" stroke-linecap="round"/>
          </svg>
          <input bind:value={historyQuery} placeholder="Filter by URL or name…" aria-label="Filter history" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="none" />
        </div>
        <div class="segmented history-status-filter" role="radiogroup" aria-label="Status">
          {#each HISTORY_STATUS_FILTERS as filter, eachIndex (eachIndex)}
            <button class="segmented-item" type="button" role="radio" aria-checked={historyStatusFilter === filter} class:active={historyStatusFilter === filter} onclick={() => (historyStatusFilter = filter)}>{filter === 'all' ? 'All' : filter}</button>
          {/each}
        </div>
      {/if}
      {#if historyRows.length}
        <div class="history-list" bind:this={historyListEl} use:trackViewport={syncHistoryViewport} onscroll={onHistoryScroll}>
          <div class="sidebar-virtual-spacer" style={`height: ${visibleHistoryRows.before}px`}></div>
          {#each visibleHistoryRows.rows as row (row.key)}
            {#if row.type === 'day'}
              <button class="history-day-toggle" type="button" onclick={() => toggleHistoryDay(row.group.key)} aria-label={row.group.collapsed ? 'Expand history day' : 'Collapse history day'} disabled={workspaceBlocked}>
                <Chevron collapsed={row.group.collapsed} />
                <span>{row.group.label}</span>
              </button>
            {:else if row.type === 'entry'}
              <div class="history-entry request-history-entry" class:active={row.entry.id === activeHistoryId} class:menu-open={openHistoryMenuId === row.entry.id}>
                <button class="history-entry-main" type="button" onclick={() => openHistoryDetail(row.entry.id)} aria-current={row.entry.id === activeHistoryId ? 'page' : undefined} disabled={workspaceBlocked}>
                  <RequestTypeBadge request={row.entry.request} />
                  <span class="history-url">{historyPath(row.entry)}</span>
                  {#if row.entry.statusCode}
                    <span class="history-meta {statusClass(row.entry.statusCode)}">{row.entry.statusCode}</span>
                  {/if}
                  <span class="history-time">{historyTime(row.entry)}</span>
                  {#if row.entry.responseStored}
                    <span class="history-stored" aria-label="Response saved">&#9673;</span>
                  {/if}
                </button>
                <button class="btn btn-ghost btn-icon btn-sm history-entry-menu-btn" type="button" onclick={(event) => toggleHistoryEntryMenu(row.entry.id, event)} aria-label="History request menu" disabled={workspaceBlocked}>•••</button>
                {#if openHistoryMenuId === row.entry.id}
                  <div class="menu request-menu history-entry-menu" use:floatingMenu>
                    <button class="menu-item" type="button" onclick={() => openHistoryEntry(row.entry.id)} disabled={workspaceBlocked}><MenuIcon name="open" />Open in editor</button>
                    {#if row.entry.responseStored && activeRequestId}
                      <button class="menu-item" type="button" onclick={() => saveHistoryEntryAsExample(row.entry.id)} disabled={workspaceBlocked}><MenuIcon name="example" />Save as example</button>
                    {/if}
                    <div class="menu-separator" role="separator"></div>
                    {#each activeWorkspaceCollections() as collection, eachIndex (eachIndex)}
                      <button class="menu-item" type="button" onclick={() => saveHistoryEntryToCollection(row.entry.id, collection.id)} disabled={workspaceBlocked}><MenuIcon name="collection" />Save to {collection.name}</button>
                    {/each}
                    <button class="menu-item" type="button" onclick={() => saveHistoryEntryToNewCollection(row.entry.id)} disabled={workspaceBlocked}><MenuIcon name="collection-add" />New collection…</button>
                    <div class="menu-separator" role="separator"></div>
                    <button class="menu-item danger" type="button" onclick={() => deleteHistoryEntry(row.entry.id)} disabled={workspaceBlocked}><MenuIcon name="trash" />Delete</button>
                  </div>
                {/if}
              </div>
            {/if}
          {/each}
          <div class="sidebar-virtual-spacer" style={`height: ${visibleHistoryRows.after}px`}></div>
        </div>
      {:else}
        {#if historyGroups.length}
          <EmptyState size="sidebar" title="Nothing matches this filter" className="history-empty">
            <button class="btn btn-secondary" type="button" onclick={() => { historyQuery = ''; historyStatusFilter = 'all'; }}>Clear filter</button>
          </EmptyState>
        {:else}
        <EmptyState size="sidebar" icon="bird" title="No request history yet" text="Sent requests will be stored here for 14 days." className="history-empty" />
        {/if}
      {/if}
    </div>
  {:else if sidebarView === 'agent'}
    <AgentSidebar {workspaceBlocked} />
  {:else}
    <div class="environment-panel">
      <div class="collections-head">
        <span>Environments</span>
        <div class="collections-head-actions">
          <RecentlyDeleted kinds={['environment']} disabled={workspaceBlocked} />
          <button class="btn btn-ghost btn-icon btn-sm collection-add" type="button" onclick={createEnvironment} aria-label="New environment" disabled={workspaceBlocked}><AddCloseIcon add /></button>
        </div>
      </div>
      <button class="environment-globals-item" class:active={topView === 'globals'} type="button" onclick={openGlobals} disabled={workspaceBlocked}>
        <span class="environment-dot environment-dot--globals" aria-hidden="true"></span>
        <span class="environment-item-text">
          <span>Globals</span>
          <small>{globalVariableCount} {globalVariableCount === 1 ? 'variable' : 'variables'} · every workspace</small>
        </span>
      </button>
      {#if activeWorkspaceEnvironments.length}
        <div class="environment-list" bind:this={environmentListEl} use:trackViewport={syncEnvironmentViewport} onscroll={onEnvironmentScroll}>
          <div class="sidebar-virtual-spacer" style={`height: ${visibleEnvironmentRows.before}px`}></div>
          {#each visibleEnvironmentRows.rows as row (row.key)}
            {#if row.type === 'none'}
              <button class="environment-none-item" class:active={!activeEnvironmentId} type="button" onclick={() => selectEnvironment('')} disabled={workspaceBlocked}>
                <span class="environment-dot environment-dot--none" aria-hidden="true"></span>
                <span class="environment-item-text">
                  <span>No environment</span>
                  <small>Send requests without variables</small>
                </span>
              </button>
            {:else if row.type === 'environment'}
              <div class="environment-item" class:active={row.environment.id === activeEnvironmentId}>
                {#if editingEnvironmentId === row.environment.id}
                <div class="environment-item-main">
                  <span class="environment-dot" class:env-colored={Boolean(row.environment.color)} style:--env-color={environmentColorVar(row.environment)} aria-hidden="true"></span>
                  <span class="environment-item-text">
                    <input class="sidebar-request-title-input" maxlength={NAME_MAX_LENGTH} bind:this={editingEnvironmentInput} bind:value={editingEnvironmentName} aria-label="Sidebar environment name" spellcheck="false" onblur={commitEnvironmentRename} onkeydown={onEnvironmentNameKeydown} autocomplete="off" autocorrect="off" autocapitalize="none" />
                    <small>{environmentValueCount(row.environment)} {environmentValueCount(row.environment) === 1 ? 'variable' : 'variables'}</small>
                  </span>
                </div>
                {:else}
                <button class="environment-item-main" type="button" onclick={(event) => { if (event.detail < 2) openEnvironment(row.environment.id); }} ondblclick={() => startEnvironmentRename(row.environment)} onkeydown={(event) => { if (event.key === 'F2' && !event.repeat) { event.preventDefault(); event.stopPropagation(); startEnvironmentRename(row.environment); } }} disabled={workspaceBlocked}>
                  <span class="environment-dot" class:env-colored={Boolean(row.environment.color)} style:--env-color={environmentColorVar(row.environment)} aria-hidden="true"></span>
                  <span class="environment-item-text">
                    <span>{row.environment.name}</span>
                    <small>{row.environment.id === activeEnvironmentId ? 'In use · ' : ''}{environmentValueCount(row.environment)} {environmentValueCount(row.environment) === 1 ? 'variable' : 'variables'}{#if row.environment.parentId && activeWorkspaceEnvironments.some(candidate => candidate.id === row.environment.parentId)}{` · inherits ${activeWorkspaceEnvironments.find(candidate => candidate.id === row.environment.parentId)?.name}`}{/if}</small>
                  </span>
                </button>
                {/if}
              </div>
            {/if}
          {/each}
          <div class="sidebar-virtual-spacer" style={`height: ${visibleEnvironmentRows.after}px`}></div>
        </div>
      {:else}
        <EmptyState size="sidebar" icon="bird" title="No environments yet" text={'Create one and use values as {{baseUrl}} in requests.'} className="history-empty">
          <button class="btn btn-secondary" type="button" onclick={createEnvironment} disabled={workspaceBlocked}>Create environment</button>
        </EmptyState>
      {/if}
      <SecretProvidersSidebar {workspaceBlocked} active={topView === 'secrets'} />
    </div>
  {/if}
</aside>
