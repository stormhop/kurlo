import { mqttActive } from '../mqtt.svelte';
import type { SavedRequest } from '../../types/models';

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
};

export const requestTabsFeature = {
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
    return Boolean(request?.isDraft)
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
    if (id === targetId || !this.openRequestIds.includes(id)) return false;
    const rest = this.openRequestIds.filter(openId => openId !== id);
    const targetIndex = rest.indexOf(targetId);
    if (targetIndex < 0) return false;
    const next = [...rest];
    next.splice(placement === 'after' ? targetIndex + 1 : targetIndex, 0, id);
    if (next.every((openId, index) => openId === this.openRequestIds[index])) return false;
    this.openRequestIds = next;
    void this.persistRequestStoreView(this.activeRequestId, next);
    return true;
  },
};
