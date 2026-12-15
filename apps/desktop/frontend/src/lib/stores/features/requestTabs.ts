import { mqttActive } from '../mqtt.svelte';
import type { SavedRequest } from '../../types/models';
import { moveOpenTab, orderOpenTabIds, readPinnedTabIds, writePinnedTabIds } from '../../pinnedTabs';

const PREVIEW_TABS_KEY = 'kurlo.previewTabs.v1';
const PREVIEW_REQUEST_KEY = 'kurlo.previewRequest.v1';

type RequestTabsHost = {
  previewTabs: boolean;
  previewRequestId: string;
  sideRequestId: string;
  openRequestMenuId: string;
  sideRequestOnLeft: boolean;
  topView: string;
  activeRequestId: string;
  openRequestIds: string[];
  pinnedTabIds: string[];
  requestFiles: { root: string };
  requestsById: Map<string, SavedRequest>;
  collectionImportToast: string;
  dirtyRequestIds: Set<string>;
  inFlightRequestIds: Set<string>;
  webSocketSessions: Map<string, { status: string }>;
  socketIOSessions: Map<string, { status: string }>;
  sseSessions: Map<string, { status: string }>;
  requestForEditing: (id: string) => SavedRequest | undefined;
  keepRequestTab: (id: string) => void;
  openRequestTab: (id: string) => void;
  switchRequest: (id: string) => Promise<void>;
  requestDiffersFromStored: (request: SavedRequest) => boolean;
  realtimeStatusIsActive: (status: string) => boolean;
  disposeRealtimeSession: (id: string) => void;
  setPreviewRequestId: (id: string) => void;
  requestTabNeedsKeeping: (id: string) => boolean;
  requestIsRunning: (id: string) => boolean;
  persistRequestStoreView: (activeId?: string, openIds?: string[]) => Promise<boolean>;
  closeRequestTab: (id: string, force?: boolean, allowPinned?: boolean) => Promise<void>;
  setPinnedTabIds: (ids: string[]) => void;
};

export const requestTabsFeature = {
  loadPinnedTabs(this: RequestTabsHost) {
    this.pinnedTabIds = readPinnedTabIds(this.requestFiles.root).filter(id => {
      const request = this.requestsById.get(id);
      return request && !request.isDraft && !request.isInvalid;
    });
    if (!this.pinnedTabIds.length) return;
    this.openRequestIds = orderOpenTabIds(this.openRequestIds, this.pinnedTabIds);
    if (this.pinnedTabIds.includes(this.previewRequestId)) this.setPreviewRequestId('');
  },

  setPinnedTabIds(this: RequestTabsHost, ids: string[]) {
    this.pinnedTabIds = ids;
    this.openRequestIds = orderOpenTabIds(this.openRequestIds, ids);
    if (!writePinnedTabIds(this.requestFiles.root, ids)) {
      const message = 'Could not save pinned tabs on this device.';
      this.collectionImportToast = message;
      setTimeout(() => { if (this.collectionImportToast === message) this.collectionImportToast = ''; }, 4000);
    }
  },

  toggleTabPin(this: RequestTabsHost, id: string) {
    const request = this.requestsById.get(id);
    if (!request || request.isDraft || request.isInvalid || !this.openRequestIds.includes(id)) return;
    this.keepRequestTab(id);
    if (this.pinnedTabIds.includes(id)) {
      this.openRequestIds = [id, ...this.openRequestIds.filter(openId => openId !== id)];
      this.setPinnedTabIds(this.pinnedTabIds.filter(pin => pin !== id));
    } else {
      this.setPinnedTabIds([...this.pinnedTabIds, id]);
    }
    void this.persistRequestStoreView(this.activeRequestId, this.openRequestIds);
  },

  async unpinAndCloseTab(this: RequestTabsHost, id: string) {
    if (this.pinnedTabIds.includes(id)) await this.closeRequestTab(id, false, true);
  },

  removePinnedTabs(this: RequestTabsHost, ids: Set<string>) {
    const kept = this.pinnedTabIds.filter(id => !ids.has(id));
    if (kept.length !== this.pinnedTabIds.length) this.setPinnedTabIds(kept);
  },

  loadRequestTabPreferences(this: RequestTabsHost) {
    try {
      this.previewTabs = localStorage.getItem(PREVIEW_TABS_KEY) === 'true';
      this.previewRequestId = this.previewTabs ? localStorage.getItem(PREVIEW_REQUEST_KEY) ?? '' : '';
    } catch {}
  },

  setPreviewTabs(this: RequestTabsHost, enabled: boolean) {
    this.previewTabs = enabled;
    if (!enabled) this.setPreviewRequestId('');
    try {
      localStorage.setItem(PREVIEW_TABS_KEY, String(enabled));
    } catch {}
  },

  setPreviewRequestId(this: RequestTabsHost, id: string) {
    this.previewRequestId = id;
    try {
      if (id) localStorage.setItem(PREVIEW_REQUEST_KEY, id);
      else localStorage.removeItem(PREVIEW_REQUEST_KEY);
    } catch {}
  },

  keepRequestTab(this: RequestTabsHost, id: string) {
    if (id === this.previewRequestId) this.setPreviewRequestId('');
  },

  requestTabNeedsKeeping(this: RequestTabsHost, id: string) {
    const request = this.requestForEditing(id);
    return this.pinnedTabIds.includes(id)
      || Boolean(request?.isDraft)
      || this.dirtyRequestIds.has(id)
      || Boolean(request && this.requestDiffersFromStored(request))
      || this.requestIsRunning(id);
  },

  requestIsRunning(this: RequestTabsHost, id: string) {
    return this.inFlightRequestIds.has(id)
      || mqttActive(id)
      || [this.webSocketSessions, this.socketIOSessions, this.sseSessions]
        .some(sessions => {
          const session = sessions.get(id);
          return session && this.realtimeStatusIsActive(session.status);
        });
  },

  openRequestTab(this: RequestTabsHost, id: string) {
    if (this.openRequestIds.includes(id)) return;
    if (!this.previewTabs || this.requestTabNeedsKeeping(id)) {
      this.openRequestIds = [...this.openRequestIds, id];
      return;
    }
    const previous = this.previewRequestId;
    const replace = previous && this.openRequestIds.includes(previous) && !this.requestTabNeedsKeeping(previous);
    this.openRequestIds = replace
      ? this.openRequestIds.map(openId => openId === previous ? id : openId)
      : [...this.openRequestIds, id];
    if (replace) this.disposeRealtimeSession(previous);
    this.setPreviewRequestId(id);
  },

  get sideRequest(): SavedRequest | undefined {
    const host = this as unknown as RequestTabsHost & { openRequestsForTabs: SavedRequest[] };
    if (!host.sideRequestId || host.sideRequestId === host.activeRequestId) return undefined;
    return host.openRequestsForTabs.find(request => request.id === host.sideRequestId);
  },

  async openRequestToSide(this: RequestTabsHost, id: string) {
    this.openRequestMenuId = '';
    if (id === this.activeRequestId || !this.requestForEditing(id)) return;
    if (!this.activeRequestId) {
      await this.switchRequest(id);
      return;
    }
    this.keepRequestTab(this.activeRequestId);
    this.openRequestTab(id);
    this.keepRequestTab(id);
    if (!this.sideRequestId) this.sideRequestOnLeft = false;
    this.sideRequestId = id;
    this.topView = 'request';
    await this.persistRequestStoreView(this.activeRequestId, this.openRequestIds);
  },

  closeSideRequest(this: RequestTabsHost) {
    this.sideRequestId = '';
  },

  swapSideRequest(this: RequestTabsHost) {
    const previous = this.activeRequestId;
    this.sideRequestId = this.openRequestIds.includes(previous) ? previous : '';
    this.sideRequestOnLeft = !this.sideRequestOnLeft;
    if (this.sideRequestId) this.keepRequestTab(previous);
  },

  moveRequestTab(this: RequestTabsHost, id: string, targetId: string, placement: 'before' | 'after') {
    const next = moveOpenTab(this.openRequestIds, this.pinnedTabIds, id, targetId, placement);
    if (next.every((openId, index) => openId === this.openRequestIds[index])) return false;
    this.openRequestIds = next;
    if (this.pinnedTabIds.includes(id)) {
      const pinned = new Set(this.pinnedTabIds);
      this.setPinnedTabIds(next.filter(openId => pinned.has(openId)));
    }
    void this.persistRequestStoreView(this.activeRequestId, next);
    return true;
  },
};
