import { KURLO_UPDATES_URL, openExternalURL } from '../../externalLinks';
import { sidebarSections } from '../../sidebarSections.svelte';
import type { HttpResponse } from '../../backend';
import type { AppDialogState } from '../../types/dialog';
import type { RequestType, SavedRequest, ShortcutId, SidebarView } from '../../types/models';
import { requestSupportsCurl } from '../../utils';
import {
  clamp,
  requestBadgeLabel,
  requestKindFor,
  requestTabLabel,
  requestTransportLabel,
} from '../../utils';
import type { SettingsTab, TopView } from '../ui';
import { shortcutComboLabel } from './preferences';
import { toLogicalPx } from '../../uiScale';
import { formatEditorAt, formatOnlyVisibleEditor } from '../../editorViews';
import { findNextDirection } from './response';
import { EMPTY_SELECTION, type RequestSelection } from '../../sidebarSelection';

const SIDEBAR_MIN_WIDTH = 260;
const SIDEBAR_MAX_WIDTH = 460;
const CODE_PANEL_MIN_WIDTH = 280;
const CODE_PANEL_MAX_WIDTH = 760;
const CODE_PANEL_MIN_WORKSPACE_WIDTH = 560;
const ACTIVITY_RAIL_WIDTH = 52;

export type ResponseLayout = 'right' | 'below';
export const RESPONSE_LAYOUT_KEY = 'kurlo.responseLayout.v1';
export const RESPONSE_RIGHT_MIN_WIDTH = 1000;
export const RESPONSE_RIGHT_CHOSEN_MIN_WIDTH = 760;
const SPLIT_MIN_RATIO = 0.28;
const SPLIT_MAX_RATIO = 0.72;
const SPLIT_EDITOR_MIN_REM = 24;
const SPLIT_RESPONSE_MIN_REM = 22;
export const REQUEST_PANEL_MIN_HEIGHT = 120;
export const RESPONSE_PANEL_MIN_HEIGHT = 160;
const PANES_MIN_RATIO = 0.4;
const PANES_MAX_RATIO = 0.6;

export function splitRatioBounds(widthPx: number, remPx: number): [number, number] {
  if (widthPx <= 0) return [SPLIT_MIN_RATIO, SPLIT_MAX_RATIO];
  const min = Math.max(SPLIT_MIN_RATIO, (SPLIT_EDITOR_MIN_REM * remPx) / widthPx);
  const max = Math.min(SPLIT_MAX_RATIO, 1 - (SPLIT_RESPONSE_MIN_REM * remPx) / widthPx);
  return max >= min ? [min, max] : [min, min];
}

function rootRemPx(): number {
  return parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
}

export function readResponseLayoutChosen(): boolean {
  try {
    return localStorage.getItem(RESPONSE_LAYOUT_KEY) === 'right';
  } catch {
    return false;
  }
}

export function responseRightMinWidth(chosen: boolean): number {
  return chosen ? RESPONSE_RIGHT_CHOSEN_MIN_WIDTH : RESPONSE_RIGHT_MIN_WIDTH;
}

export function readResponseLayout(): ResponseLayout {
  try {
    return localStorage.getItem(RESPONSE_LAYOUT_KEY) === 'below' ? 'below' : 'right';
  } catch {
    return 'right';
  }
}

export const AGENT_DOCKED_MIN_WIDTH = 704;

export function agentSidebarMaxWidth(viewportWidth: number): number {
  return Math.min(SIDEBAR_MAX_WIDTH, Math.max(SIDEBAR_MIN_WIDTH, Math.floor(viewportWidth - ACTIVITY_RAIL_WIDTH - AGENT_DOCKED_MIN_WIDTH - 2)));
}

const REQUEST_SCOPED_SHORTCUTS = new Set<ShortcutId>([
  'send-request', 'cancel-request', 'copy-curl', 'find-replace', 'toggle-response-layout', 'toggle-right-sidebar',
  'duplicate-item', 'duplicate-item-as', 'rename-item', 'copy-item', 'paste-item', 'delete-item',
  'next-item', 'previous-item', 'expand-item', 'collapse-item', 'expand-all', 'collapse-all',
]);

export type ResponseFolding = { area: Element; setAllFolded: (folded: boolean) => void };

const MODAL_SAFE_SHORTCUTS = new Set<ShortcutId>(['zoom-in', 'zoom-out', 'zoom-reset']);

export function shortcutBlockedByModal(id: ShortcutId, root: Pick<Document, 'querySelectorAll' | 'activeElement'> | undefined = typeof document === 'undefined' ? undefined : document) {
  if (!root) return false;
  const modals = root.querySelectorAll('[aria-modal="true"]');
  const modal = modals[modals.length - 1];
  if (!modal) return false;
  if (MODAL_SAFE_SHORTCUTS.has(id)) return false;
  if (id === 'beautify-code') {
    const editor = root.activeElement?.closest('.cm-editor');
    return !(editor && modal.contains(editor));
  }
  return true;
}

function dismissOnEscape(host: UiShellHost) {
  host.closeFloatingMenus();
  if (host.requestSelection.ids.length) host.requestSelection = EMPTY_SELECTION;
}

export function codePanelNeedsSidebarSpace(viewportWidth: number, sidebarWidth: number): boolean {
  return viewportWidth - ACTIVITY_RAIL_WIDTH - sidebarWidth < CODE_PANEL_MIN_WIDTH * 2;
}

export function codePanelMaxWidth(viewportWidth: number, sidebarWidth: number): number {
  const availableWidth = Math.max(0, viewportWidth - ACTIVITY_RAIL_WIDTH - sidebarWidth);
  const balancedWidth = Math.floor(availableWidth / 2);
  const workspaceReservedWidth = availableWidth - CODE_PANEL_MIN_WORKSPACE_WIDTH;
  return Math.max(
    CODE_PANEL_MIN_WIDTH,
    Math.min(CODE_PANEL_MAX_WIDTH, balancedWidth, workspaceReservedWidth),
  );
}

type ColumnResizeTarget = 'key' | 'val' | 'type' | 'desc';

type UiShellHost = {
  draftRequestIds: Set<string>;
  requestFiles: import('../requestFiles.svelte').RequestFiles;
  saveGlobals: () => Promise<boolean>;
  saveWorkspaceReadmes: () => Promise<boolean>;
  _sidebarSearchInput: HTMLInputElement | undefined;
  _collectionWorkspaceRef: { save: () => Promise<void> } | undefined;
  _urlInputRef: HTMLInputElement | undefined;
  activeRequestId: string;
  appDialog: AppDialogState | null;
  autosave: boolean;
  codePanelAvailable: boolean;
  codePanelOpen: boolean;
  codePanelResizeStartW: number;
  codePanelResizeStartX: number;
  codePanelResizing: boolean;
  codePanelWidth: number;
  colResizeMaxW: number;
  colResizeStartW: number;
  colResizeStartX: number;
  colResizing: ColumnResizeTarget | null;
  globalSearchOpen: boolean;
  globalSearchQuery: string;
  kvDescW: number;
  kvKeyW: number;
  kvTypeW: number;
  kvValW: number;
  panelResizeStartH: number;
  panelResizeMaxH: number;
  panelResizeStartY: number;
  panelResizing: boolean;
  responseLayout: ResponseLayout;
  responseLayoutChosen: boolean;
  requestSplitRatio: number;
  splitResizing: boolean;
  splitResizeStartX: number;
  splitResizeStartRatio: number;
  splitResizeWidth: number;
  panesRatio: number;
  panesResizing: boolean;
  panesResizeStartX: number;
  panesResizeStartRatio: number;
  panesResizeWidth: number;
  requestError: string;
  requestPanelHeight: number;
  requestType: RequestType;
  requests: SavedRequest[];
  response: HttpResponse | null;
  settingsOpen: boolean;
  settingsTab: SettingsTab;
  shortcutCaptureMessage: string;
  shortcutEditingId: ShortcutId | '';
  sidebarHidden: boolean;
  sidebarResizeStartW: number;
  sidebarResizeStartX: number;
  sidebarResizing: boolean;
  sidebarWidth: number;
  topView: TopView;
  workspaceBlocked: boolean;
  closeActiveTab: (force?: boolean) => Promise<unknown>;
  closeOtherRequestTabs: () => Promise<unknown>;
  closeAllRequestTabs: () => Promise<unknown>;
  activeRequest: SavedRequest | undefined;
  inFlightRequestIds: Set<string>;
  environmentMenuOpen: boolean;
  sidebarView: SidebarView;
  collectionImportToast: string;
  cancelActiveRequest: () => Promise<unknown>;
  copyRequestCurl: (id: string) => Promise<unknown>;
  openFindReplace: (collectionId: string, folderPath?: string[]) => Promise<unknown>;
  createCollection: () => Promise<unknown>;
  openPostmanImport: () => Promise<unknown>;
  openCollectionRunner: (collectionId?: string) => unknown;
  setResponseLayout: (layout: ResponseLayout) => void;
  closeFloatingMenus: () => void;
  closeGlobalSearch: () => void;
  closeSettings: () => void;
  collapseActiveCollection: () => Promise<unknown>;
  collapseAllCollections: () => Promise<unknown>;
  collectionNameById: (collectionId: string) => string;
  copyActiveRequestItem: () => void;
  copyVisibleResponseOrError: () => Promise<unknown>;
  createNewRequest: () => Promise<unknown>;
  deleteRequest: (id: string) => Promise<unknown>;
  deleteRequests: (ids: string[]) => Promise<unknown>;
  duplicateRequests: (ids: string[]) => Promise<unknown>;
  requestSelection: RequestSelection;
  dismissDialog: () => void;
  duplicateRequest: (id: string) => Promise<unknown>;
  duplicateRequestAs: (id: string) => Promise<unknown>;
  eventToCombo: (event: KeyboardEvent) => string;
  expandActiveCollection: () => Promise<unknown>;
  expandAllCollections: () => Promise<unknown>;
  focusRequestUrl: () => void;
  focusSidebarSearch: () => void;
  openFocusedResponseSearch: (target: EventTarget | null) => boolean;
  findInFocusedResponse: (e: KeyboardEvent) => boolean;
  foldFocusedResponse: (target: EventTarget | null, folded: boolean) => boolean;
  responseFolding: ResponseFolding | null;
  findInResponse: (direction: 'next' | 'previous') => void;
  responseSearch: string;
  responseSearchOpen: boolean;
  isEditableTarget: (target: EventTarget | null) => boolean;
  isKeyboardWidgetTarget: (target: EventTarget | null) => boolean;
  isShortcutAllowedInEditable: (id: ShortcutId) => boolean;
  openGlobalSearch: () => void;
  openSettings: (tab?: SettingsTab) => void;
  pasteCopiedRequestItem: () => Promise<unknown>;
  renameRequest: (id: string) => Promise<unknown>;
  reopenLastClosedTab: () => Promise<unknown>;
  runActiveRequest: () => Promise<unknown>;
  togglePerformanceDock: () => Promise<void>;
  runShortcut: (id: ShortcutId) => Promise<unknown>;
  showSidebarView: (view: SidebarView) => void;
  openAgentTab: () => void;
  openMockServerTab: () => void;
  openProxyTab: () => void;
  openCookieJar: () => Promise<void>;
  openGitTab: () => void;
  toggleAgentDetails: () => void;
  _statusBarRef?: { toggleThemeMenu: () => Promise<void> };
  openEnvironmentPicker: () => void;
  copyActiveRequestCurl: () => Promise<unknown>;
  saveActiveRequest: () => Promise<unknown>;
  saveAllRequests: () => Promise<unknown>;
  saveEnvironment: () => Promise<unknown>;
  setShortcut: (id: ShortcutId, combo: string) => void;
  zoomIn: () => void;
  zoomOut: () => void;
  resetZoom: () => void;
  shortcutForEvent: (event: KeyboardEvent) => ShortcutId | null;
  showWorkspaceBlockedToast: (action?: string, workspaceId?: string) => void;
  guardWorkspaceWritable: (action?: string) => boolean;
  buildGlobalSearchResults: () => SavedRequest[];
  switchLastOpenTab: () => Promise<unknown>;
  switchOpenTabAt: (index: number) => Promise<unknown>;
  switchOpenTabByOffset: (offset: number) => Promise<unknown>;
  switchSidebarItem: (offset: number) => Promise<unknown>;
  appRuntime: string;
};

function resizeRequestPanel(host: UiShellHost, height: number, maxHeight: number) {
  const next = clamp(height, REQUEST_PANEL_MIN_HEIGHT, maxHeight);
  if (next !== Math.min(host.requestPanelHeight, maxHeight)) host.requestPanelHeight = next;
}

export const uiShellFeature = {
  get globalSearchResults(): SavedRequest[] {
    const host = this as unknown as UiShellHost;
    return host.buildGlobalSearchResults();
  },

  get codePanelAvailable(): boolean {
    const host = this as unknown as UiShellHost;
    if (host.topView !== 'request' || !host.activeRequestId) return false;
    return host.requestType !== 'kafka' && host.requestType !== 'mqtt' && host.requestType !== 'nats' && host.requestType !== 'amqp' && host.requestType !== 'graphql' && host.requestType !== 'ws' && host.requestType !== 'socketio' && host.requestType !== 'grpc';
  },

  buildGlobalSearchResults(this: UiShellHost): SavedRequest[] {
    const q = this.globalSearchQuery.trim().toLowerCase();
    const nonDrafts = this.requests.filter(r => !r.isDraft);
    if (!q) return nonDrafts.slice(0, 20);
    return nonDrafts.filter(r => {
      const label = requestTabLabel(r);
      const kind = requestKindFor(r);
      const aliases: Record<string, string> = {
        http: 'http rest request api',
        sse: 'sse server sent events event stream',
        ws: 'ws websocket web socket realtime',
        socketio: 'sio socketio socket.io socket io realtime',
        graphql: 'graphql gql graph ql',
        kafka: 'kafka topic broker produce consume',
        mqtt: 'mqtt iot broker topic publish subscribe',
        nats: 'nats jetstream subject broker request publish subscribe',
        amqp: 'amqp rabbitmq rabbit mq exchange queue broker publish consume rpc',
        grpc: 'grpc protobuf proto reflection rpc service method',
      };
      const searchable = [
        label,
        r.name,
        r.url,
        r.grpcMethod ?? '',
        r.grpcProtoFileName ?? '',
        r.method,
        r.requestType ?? '',
        this.collectionNameById(r.collectionId),
        r.requestNotes,
        requestTransportLabel(r),
        requestBadgeLabel(r),
        aliases[kind] ?? kind,
        (r.folderPath ?? []).join('/'),
      ].join(' ').toLowerCase();
      return searchable.includes(q);
    }).slice(0, 60);
  },

  openGlobalSearch(this: UiShellHost) {
    if (!this.guardWorkspaceWritable('Search')) return;
    this.closeFloatingMenus();
    this.globalSearchOpen = true;
    this.globalSearchQuery = '';
  },

  closeGlobalSearch(this: UiShellHost) {
    this.globalSearchOpen = false;
    this.globalSearchQuery = '';
  },

  openSettings(this: UiShellHost, tab: SettingsTab = 'general') {
    this.closeFloatingMenus();
    this.settingsOpen = true;
    this.settingsTab = tab;
    this.shortcutEditingId = '';
    this.shortcutCaptureMessage = '';
  },

  closeSettings(this: UiShellHost) {
    this.settingsOpen = false;
    this.shortcutEditingId = '';
    this.shortcutCaptureMessage = '';
  },

  startSidebarResize(this: UiShellHost, e: MouseEvent) {
    this.sidebarResizing = true;
    this.sidebarResizeStartX = e.clientX;
    this.sidebarResizeStartW = this.sidebarWidth;
    e.preventDefault();
  },

  startPanelResize(this: UiShellHost, e: MouseEvent, maxHeight: number) {
    if (maxHeight <= REQUEST_PANEL_MIN_HEIGHT) return;
    this.panelResizing = true;
    this.panelResizeStartY = e.clientY;
    this.panelResizeStartH = Math.min(this.requestPanelHeight, maxHeight);
    this.panelResizeMaxH = maxHeight;
    e.preventDefault();
  },

  startSplitResize(this: UiShellHost, e: MouseEvent) {
    const container = (e.currentTarget as HTMLElement | null)?.parentElement;
    this.splitResizing = true;
    this.splitResizeStartX = e.clientX;
    this.splitResizeStartRatio = this.requestSplitRatio;
    this.splitResizeWidth = container?.clientWidth ?? window.innerWidth;
    e.preventDefault();
  },

  onSplitDividerKeydown(this: UiShellHost, e: KeyboardEvent) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const container = (e.currentTarget as HTMLElement | null)?.parentElement;
    const [min, max] = splitRatioBounds(container?.clientWidth ?? 0, rootRemPx());
    this.requestSplitRatio = clamp(this.requestSplitRatio + (e.key === 'ArrowRight' ? 0.02 : -0.02), min, max);
  },

  startPanesResize(this: UiShellHost, e: MouseEvent) {
    const container = (e.currentTarget as HTMLElement | null)?.parentElement;
    this.panesResizing = true;
    this.panesResizeStartX = e.clientX;
    this.panesResizeStartRatio = this.panesRatio;
    this.panesResizeWidth = container?.clientWidth ?? window.innerWidth;
    e.preventDefault();
  },

  onPanesDividerKeydown(this: UiShellHost, e: KeyboardEvent) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    this.panesRatio = clamp(this.panesRatio + (e.key === 'ArrowRight' ? 0.02 : -0.02), PANES_MIN_RATIO, PANES_MAX_RATIO);
  },

  setResponseLayout(this: UiShellHost, layout: ResponseLayout) {
    this.responseLayout = layout;
    this.responseLayoutChosen = layout === 'right';
    try {
      localStorage.setItem(RESPONSE_LAYOUT_KEY, layout);
    } catch {}
  },

  startCodePanelResize(this: UiShellHost, e: MouseEvent) {
    this.codePanelResizing = true;
    this.codePanelResizeStartX = e.clientX;
    this.codePanelResizeStartW = this.codePanelWidth;
    e.preventDefault();
    e.stopPropagation();
  },

  startColResize(this: UiShellHost, col: ColumnResizeTarget, e: MouseEvent) {
    const table = (e.currentTarget as HTMLElement | null)?.closest('.kv-table') as HTMLElement | null;
    const tableW = table ? toLogicalPx(table.clientWidth) : Math.max(520, toLogicalPx(window.innerWidth) - this.sidebarWidth - 80);
    const minKey = 110; const minVal = 140; const minType = 80; const minDesc = 160;
    const fixedW = 32 + 28;
    const keyW = Math.max(minKey, this.kvKeyW);
    const valW = Math.max(minVal, this.kvValW);
    const typeW = Math.max(minType, this.kvTypeW);
    this.colResizing = col;
    this.colResizeStartX = e.clientX;
    const startW = col === 'key' ? this.kvKeyW : col === 'val' ? this.kvValW : col === 'type' ? this.kvTypeW : this.kvDescW;
    this.colResizeStartW = startW;
    this.colResizeMaxW = Math.max(
      startW,
      col === 'key' ? minKey : col === 'val' ? minVal : col === 'type' ? minType : minDesc,
      col === 'key'
        ? tableW - fixedW - typeW - valW - minDesc
        : col === 'type'
          ? tableW - fixedW - keyW - valW - minDesc
          : col === 'val'
            ? tableW - fixedW - keyW - typeW - minDesc
            : tableW - fixedW - keyW - typeW - valW
    );
    e.preventDefault();
    e.stopPropagation();
  },

  onWindowMouseMove(this: UiShellHost, e: MouseEvent) {
    if (this.sidebarResizing) {
      this.sidebarWidth = clamp(this.sidebarResizeStartW + toLogicalPx(e.clientX - this.sidebarResizeStartX), SIDEBAR_MIN_WIDTH, SIDEBAR_MAX_WIDTH);
      if (this.codePanelOpen) {
        const sidebarWidth = this.sidebarHidden ? 0 : this.sidebarWidth;
        this.codePanelWidth = Math.min(this.codePanelWidth, codePanelMaxWidth(toLogicalPx(window.innerWidth), sidebarWidth));
      }
    }
    if (this.panelResizing) {
      const height = this.panelResizeStartH + toLogicalPx(e.clientY - this.panelResizeStartY);
      resizeRequestPanel(this, height, this.panelResizeMaxH);
    }
    if (this.splitResizing && this.splitResizeWidth > 0) {
      const delta = (e.clientX - this.splitResizeStartX) / this.splitResizeWidth;
      const [min, max] = splitRatioBounds(this.splitResizeWidth, rootRemPx());
      this.requestSplitRatio = clamp(this.splitResizeStartRatio + delta, min, max);
    }
    if (this.panesResizing && this.panesResizeWidth > 0) {
      const delta = (e.clientX - this.panesResizeStartX) / this.panesResizeWidth;
      this.panesRatio = clamp(this.panesResizeStartRatio + delta, PANES_MIN_RATIO, PANES_MAX_RATIO);
    }
    if (this.codePanelResizing) {
      const sidebarWidth = this.sidebarHidden ? 0 : this.sidebarWidth;
      const maxW = codePanelMaxWidth(toLogicalPx(window.innerWidth), sidebarWidth);
      this.codePanelWidth = clamp(this.codePanelResizeStartW + toLogicalPx(this.codePanelResizeStartX - e.clientX), CODE_PANEL_MIN_WIDTH, maxW);
    }
    if (this.colResizing) {
      const minW = this.colResizing === 'key' ? 110 : this.colResizing === 'val' ? 140 : this.colResizing === 'type' ? 80 : 160;
      const newW = clamp(this.colResizeStartW + toLogicalPx(e.clientX - this.colResizeStartX), minW, this.colResizeMaxW);
      if (this.colResizing === 'key') this.kvKeyW = newW;
      else if (this.colResizing === 'val') this.kvValW = newW;
      else if (this.colResizing === 'type') this.kvTypeW = newW;
      else this.kvDescW = newW;
    }
  },

  onWindowMouseUp(this: UiShellHost) {
    this.sidebarResizing = false;
    this.panelResizing = false;
    this.splitResizing = false;
    this.panesResizing = false;
    this.codePanelResizing = false;
    this.colResizing = null;
  },

  onPanelDividerKeydown(this: UiShellHost, e: KeyboardEvent, maxHeight: number) {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    if (maxHeight <= REQUEST_PANEL_MIN_HEIGHT) return;
    const height = Math.min(this.requestPanelHeight, maxHeight);
    resizeRequestPanel(this, height + (e.key === 'ArrowDown' ? 16 : -16), maxHeight);
  },

  onCodePanelDividerKeydown(this: UiShellHost, e: KeyboardEvent) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    const sidebarWidth = this.sidebarHidden ? 0 : this.sidebarWidth;
    const maxW = codePanelMaxWidth(toLogicalPx(window.innerWidth), sidebarWidth);
    this.codePanelWidth = clamp(this.codePanelWidth + (e.key === 'ArrowLeft' ? 16 : -16), CODE_PANEL_MIN_WIDTH, maxW);
  },

  onSidebarDividerKeydown(this: UiShellHost, e: KeyboardEvent) {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    this.sidebarWidth = clamp(this.sidebarWidth + (e.key === 'ArrowRight' ? 16 : -16), SIDEBAR_MIN_WIDTH, SIDEBAR_MAX_WIDTH);
  },

  focusSidebarSearch(this: UiShellHost) {
    if (this.workspaceBlocked) {
      this.showWorkspaceBlockedToast('Sidebar search');
      return;
    }
    this.sidebarHidden = false;
    setTimeout(() => {
      const input = this.sidebarView === 'agent'
        ? document.querySelector<HTMLInputElement>('.agent-sidebar .sidebar-search input')
        : this._sidebarSearchInput;
      input?.focus();
      input?.select();
    }, 0);
  },

  focusRequestUrl(this: UiShellHost) {
    if (this.workspaceBlocked) {
      this.showWorkspaceBlockedToast('Request editing');
      return;
    }
    this.topView = 'request';
    setTimeout(() => {
      this._urlInputRef?.focus();
      this._urlInputRef?.select();
    }, 0);
  },

  isEditableTarget(this: UiShellHost, target: EventTarget | null) {
    const isEditable = (candidate: EventTarget | null) => (
      candidate instanceof Element
      && Boolean(candidate.closest('input, textarea, select, [contenteditable="true"], .cm-editor'))
    );
    return isEditable(target) || isEditable(document.activeElement);
  },

  isKeyboardWidgetTarget(this: UiShellHost, target: EventTarget | null) {
    return target instanceof Element
      && Boolean(target.closest('[role="textbox"], [role="dialog"], [role="tablist"], [role="listbox"], [role="menu"], [role="radiogroup"]'));
  },

  isShortcutAllowedInEditable(this: UiShellHost, id: ShortcutId) {
    return ['close-tab', 'force-close-tab', 'send-request', 'save-request', 'save-all-requests', 'request-url', 'search', 'settings', 'toggle-right-sidebar', 'zoom-in', 'zoom-out', 'zoom-reset', 'cancel-request', 'copy-curl', 'find-replace', 'beautify-code', 'toggle-performance-dock', 'go-mock', 'go-capture', 'go-cookies', 'go-git', 'choose-theme', 'open-updates', 'toggle-chat-details'].includes(id);
  },

  async runShortcut(this: UiShellHost, id: ShortcutId) {
    if (this.workspaceBlocked && !['close-tab', 'force-close-tab', 'settings', 'shortcut-help', 'toggle-left-sidebar', 'toggle-right-sidebar', 'zoom-in', 'zoom-out', 'zoom-reset', 'toggle-response-layout', 'toggle-performance-dock', 'go-git', 'choose-theme', 'open-updates'].includes(id)) {
      this.showWorkspaceBlockedToast('Workspace shortcuts');
      return;
    }
    if (id === 'save-request') {
      if (this.topView === 'request' && this.requestFiles?.active) {
        if (this.draftRequestIds.has(this.activeRequestId)) await this.saveActiveRequest();
        else await this.requestFiles.active.save();
        return;
      }
      if (this.autosave) return;
      if (this.topView === 'environment') await this.saveEnvironment();
      else if (this.topView === 'globals') await this.saveGlobals();
      else if (this.topView === 'overview') await this.saveWorkspaceReadmes();
      else if (this.topView === 'collection') await this._collectionWorkspaceRef?.save();
      else if (this.activeRequestId) await this.saveActiveRequest();
      return;
    }
    if (id === 'save-all-requests') {
      await this.saveAllRequests();
      return;
    }
    const targetRequestId = this.requestSelection.ids.length === 1 ? this.requestSelection.ids[0] : this.activeRequestId;
    if (id === 'close-tab' || id === 'force-close-tab') await this.closeActiveTab(id === 'force-close-tab');
    else if (id === 'next-tab') await this.switchOpenTabByOffset(1);
    else if (id === 'previous-tab') await this.switchOpenTabByOffset(-1);
    else if (id.startsWith('tab-')) await this.switchOpenTabAt(Number(id.replace('tab-', '')) - 1);
    else if (id === 'last-tab') await this.switchLastOpenTab();
    else if (id === 'reopen-tab') await this.reopenLastClosedTab();
    else if (id === 'new-request') await this.createNewRequest();
    else if (id === 'request-url') this.focusRequestUrl();
    else if (id === 'send-request') await this.runActiveRequest();
    else if (id === 'search-sidebar') this.focusSidebarSearch();
    else if (id === 'search') this.openGlobalSearch();
    else if (id === 'duplicate-item' && this.requestSelection.ids.length > 1) await this.duplicateRequests(this.requestSelection.ids);
    else if (id === 'duplicate-item' && targetRequestId) await this.duplicateRequest(targetRequestId);
    else if (id === 'duplicate-item-as' && targetRequestId) await this.duplicateRequestAs(targetRequestId);
    else if (id === 'rename-item' && targetRequestId) await this.renameRequest(targetRequestId);
    else if (id === 'copy-item') this.copyActiveRequestItem();
    else if (id === 'paste-item') await this.pasteCopiedRequestItem();
    else if (id === 'delete-item' && this.requestSelection.ids.length > 1) await this.deleteRequests(this.requestSelection.ids);
    else if (id === 'delete-item' && targetRequestId) await this.deleteRequest(targetRequestId);
    else if (id === 'next-item') await this.switchSidebarItem(1);
    else if (id === 'previous-item') await this.switchSidebarItem(-1);
    else if (id === 'expand-item') await this.expandActiveCollection();
    else if (id === 'collapse-item') await this.collapseActiveCollection();
    else if (id === 'expand-all') await this.expandAllCollections();
    else if (id === 'collapse-all') await this.collapseAllCollections();
    else if (id === 'settings') this.openSettings('general');
    else if (id === 'shortcut-help') this.openSettings('shortcuts');
    else if (id === 'toggle-performance-dock') await this.togglePerformanceDock();
    else if (id === 'toggle-left-sidebar') this.sidebarHidden = !this.sidebarHidden;
    else if (id === 'toggle-right-sidebar' && this.codePanelAvailable) this.codePanelOpen = !this.codePanelOpen;
    else if (id === 'zoom-in') this.zoomIn();
    else if (id === 'zoom-out') this.zoomOut();
    else if (id === 'zoom-reset') this.resetZoom();
    else if (id === 'cancel-request') await this.cancelActiveRequest();
    else if (id === 'copy-curl') await this.copyActiveRequestCurl();
    else if (id === 'beautify-code') {
      if (document.activeElement?.closest('.cm-editor')) formatEditorAt(document.activeElement);
      else formatOnlyVisibleEditor(document);
    }
    else if (id === 'find-replace' && this.activeRequest && !this.activeRequest.isDraft) await this.openFindReplace(this.activeRequest.collectionId, this.activeRequest.folderPath ?? []);
    else if (id === 'close-other-tabs') await this.closeOtherRequestTabs();
    else if (id === 'close-all-tabs') await this.closeAllRequestTabs();
    else if (id === 'go-collections') {
      sidebarSections.show('collections');
      this.showSidebarView('collections');
    }
    else if (id === 'go-environments') this.showSidebarView('environments');
    else if (id === 'go-history') this.showSidebarView('history');
    else if (id === 'go-agent') this.showSidebarView('agent');
    else if (id === 'go-mock') this.openMockServerTab();
    else if (id === 'go-capture') this.openProxyTab();
    else if (id === 'go-cookies') await this.openCookieJar();
    else if (id === 'go-git') this.openGitTab();
    else if (id === 'choose-theme') await this._statusBarRef?.toggleThemeMenu();
    else if (id === 'open-updates') openExternalURL(KURLO_UPDATES_URL);
    else if (id === 'toggle-chat-details' && this.topView === 'agent') this.toggleAgentDetails();
    else if (id === 'choose-environment') this.openEnvironmentPicker();
    else if (id === 'new-collection') await this.createCollection();
    else if (id === 'import-collection') await this.openPostmanImport();
    else if (id === 'collection-runner') this.openCollectionRunner(this.activeRequest?.collectionId ?? '');
    else if (id === 'toggle-response-layout') this.setResponseLayout(this.responseLayout === 'right' ? 'below' : 'right');
  },

  showSidebarView(this: UiShellHost, view: SidebarView) {
    this.sidebarView = view;
    this.sidebarHidden = false;
    if (view === 'agent') this.openAgentTab();
  },

  openEnvironmentPicker(this: UiShellHost) {
    this.closeFloatingMenus();
    this.environmentMenuOpen = true;
    setTimeout(() => {
      const search = document.querySelector<HTMLElement>('.environment-menu-search');
      if (search) {
        search.focus({ preventScroll: true });
        return;
      }
      const items = document.querySelectorAll<HTMLElement>('.environment-menu .menu-item');
      (document.querySelector<HTMLElement>('.environment-menu .menu-item.active') ?? items[0])?.focus();
    }, 0);
  },

  async copyActiveRequestCurl(this: UiShellHost) {
    const request = this.activeRequest;
    if (!request || !requestSupportsCurl(request)) return;
    await this.copyRequestCurl(request.id);
    this.collectionImportToast = 'Copied as cURL';
    setTimeout(() => { if (this.collectionImportToast === 'Copied as cURL') this.collectionImportToast = ''; }, 1800);
  },

  async onKeydown(this: UiShellHost, e: KeyboardEvent) {
    if (typeof Element !== 'undefined' && e.target instanceof Element && e.target.closest('.postman-report-backdrop')) return;
    if (this.appDialog && e.key === 'Escape') {
      e.preventDefault();
      this.dismissDialog();
      return;
    }
    if (this.settingsOpen && this.settingsTab === 'shortcuts' && this.shortcutEditingId) {
      e.preventDefault();
      e.stopPropagation();
      if (e.key === 'Escape') {
        this.shortcutEditingId = '';
        this.shortcutCaptureMessage = '';
        return;
      }
      const combo = this.eventToCombo(e);
      if (!combo) return;
      this.setShortcut(this.shortcutEditingId, combo);
      this.shortcutCaptureMessage = `${shortcutComboLabel(combo, this.appRuntime)} assigned`;
      this.shortcutEditingId = '';
      setTimeout(() => (this.shortcutCaptureMessage = ''), 1500);
      return;
    }
    if (this.globalSearchOpen && e.key === 'Escape') {
      e.preventDefault();
      this.closeGlobalSearch();
      return;
    }
    if (this.settingsOpen && e.key === 'Escape') {
      e.preventDefault();
      this.closeSettings();
      return;
    }
    if (!e.defaultPrevented && this.findInFocusedResponse(e)) return;
    const shortcutId = this.shortcutForEvent(e);
    if (shortcutId === 'toggle-chat-details' && this.topView !== 'agent') return;
    if (shortcutId && shortcutBlockedByModal(shortcutId)) return;
    if (shortcutId && this.topView === 'agent' && REQUEST_SCOPED_SHORTCUTS.has(shortcutId)) {
      if (e.key === 'Escape') dismissOnEscape(this);
      return;
    }
    if (shortcutId === 'cancel-request' && (e.defaultPrevented || !this.inFlightRequestIds.has(this.activeRequestId))) {
      if (e.key === 'Escape') dismissOnEscape(this);
      return;
    }
    if (shortcutId) {
      if (this.isEditableTarget(e.target) && !this.isShortcutAllowedInEditable(shortcutId)) return;
      if (!e.metaKey && !e.ctrlKey && !e.altKey && this.isKeyboardWidgetTarget(e.target)) return;
      if (shortcutId === 'copy-item') {
        if (window.getSelection()?.toString()) return;
        const el = e.target as HTMLElement | null;
        if (el?.closest('.response-area') && (this.requestError || this.response)) {
          e.preventDefault();
          e.stopPropagation();
          await this.copyVisibleResponseOrError();
          return;
        }
      }
      if (shortcutId === 'search-sidebar' && this.openFocusedResponseSearch(e.target)) {
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      if ((shortcutId === 'expand-all' || shortcutId === 'collapse-all') && this.foldFocusedResponse(e.target, shortcutId === 'collapse-all')) return;
      await this.runShortcut(shortcutId);
      return;
    }
    if (e.key === 'Escape') dismissOnEscape(this);
  },
  foldFocusedResponse(this: UiShellHost, target: EventTarget | null, folded: boolean) {
    const folding = this.responseFolding;
    if (!folding || !(target instanceof Node) || !folding.area.contains(target)) return false;
    folding.setAllFolded(folded);
    return true;
  },
  findInFocusedResponse(this: UiShellHost, e: KeyboardEvent) {
    const direction = findNextDirection(e);
    if (!direction) return false;
    const area = e.target instanceof Element ? e.target.closest('.response-area') : null;
    if (!area?.querySelector('[aria-label="Search response"]') || this.isEditableTarget(e.target)) return false;
    e.preventDefault();
    e.stopPropagation();
    if (this.responseSearchOpen && this.responseSearch) this.findInResponse(direction);
    else this.openFocusedResponseSearch(e.target);
    return true;
  },
  openFocusedResponseSearch(this: UiShellHost, target: EventTarget | null) {
    const area = target instanceof Element ? target.closest('.response-area') : null;
    if (!area?.querySelector('[aria-label="Search response"]')) return false;
    this.responseSearchOpen = true;
    setTimeout(() => {
      const input = area.querySelector<HTMLInputElement>('input[aria-label="Search response body"]');
      input?.focus();
      input?.select();
    }, 0);
    return true;
  },
};
