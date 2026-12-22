import { specReferenceId } from '../../apiSpecs';
import { grpcDiscover, grpcStreamEnd, grpcStreamSend, openDirectoryDialog, openFileDialog, sendGrpcRequest } from '../../backend';
import { emptyHttpResponse, emptyScriptResult } from '../../wire';
import type { GrpcRequest, HttpResponse } from '../../backend';
import { DEFAULT_GRPC_MESSAGE } from '../../requestBodyDefaults';
import type {
  AuthType,
  BodyType,
  GrpcDoneEvent,
  GrpcHeadersEvent,
  GrpcMessage,
  GrpcMessageEvent,
  GrpcMessagesEvent,
  GrpcMethodInfo,
  GrpcResponse,
  GrpcResponseTab,
  GrpcServiceDefinition,
  GrpcStreamEvent,
  GrpcStreamState,
  GrpcTrailersEvent,
  RequestTab,
  RequestType,
  RawBodyType,
  SavedRequest,
} from '../../types/models';
import { newRequestId } from '../../utils';
import type { EnvironmentChanges } from './environments';
import type { GlobalVariableChanges } from './globals';
import { listenRuntime } from '../../runtimeEvents';
import { validateJsonDocument } from '../../jsonEditing';

const REQUEST_CANCELED_ERROR = 'Request canceled';

type GrpcHost = {
  activeRequestId: string;
  activeEnvironmentId: string;
  authType: AuthType;
  bearerToken: string;
  beautifiedBody: boolean;
  bodyContent: string;
  bodyType: BodyType;
  grpcMethod: string;
  grpcProtoFileName: string;
  grpcProtoFilePath: string;
  grpcProtoImportPaths: string[];
  grpcResponse: GrpcResponse | null;
  grpcResponseTab: GrpcResponseTab;
  grpcResponseTabs: Map<string, GrpcResponseTab>;
  grpcResponses: Map<string, GrpcResponse>;
  grpcServiceDefinition: GrpcServiceDefinition;
  grpcStreams: Map<string, GrpcStreamState>;
  grpcServiceError: string;
  grpcServiceLoading: boolean;
  grpcServiceOperationToken: number;
  grpcServiceStatus: string;
  grpcUseReflection: boolean;
  loading: boolean;
  rawBodyType: RawBodyType;
  requestError: string;
  requestTab: RequestTab;
  requestType: RequestType;
  responseSearch: string;
  resolveTemplate: (value: string, envValues: Record<string, string>) => string;
  grpcStreamState: (requestId?: string) => GrpcStreamState | undefined;
  setGrpcStreamState: (requestId: string, state: GrpcStreamState | null) => void;
  invokeGrpc: () => Promise<void>;
  grpcStreamSendCurrentMessage: () => Promise<void>;
  responseSearchIndex: number;
  url: string;
  activeEnvironmentValues: () => Record<string, string>;
  activeSecretEnvironmentKeys: () => string[];
  activeSecretEnvironmentValues: () => string[];
  globalVariableValues: () => Record<string, string>;
  cancelActiveRequest: () => Promise<void>;
  discoverGrpcServices: () => Promise<void>;
  emptyGrpcResponse: () => GrpcResponse;
  environmentValuesForRequest: (req: Pick<SavedRequest, 'collectionId'>, envValues?: Record<string, string>) => Record<string, string>;
  applyGrpcDoneEvent: (payload: GrpcDoneEvent) => void;
  applyGrpcHeadersEvent: (payload: GrpcHeadersEvent) => void;
  applyGrpcMessageEvent: (payload: GrpcMessageEvent) => void;
  applyGrpcMessagesEvent: (payload: GrpcMessagesEvent) => void;
  applyGrpcTrailersEvent: (payload: GrpcTrailersEvent) => void;
  applyGrpcStreamEvent: (payload: GrpcStreamEvent) => void;
  appendGrpcStreamError: (requestId: string, error: string) => void;
  grpcBodyFromMessages: (messages: GrpcMessage[]) => string;
  grpcEmptyMethodInfo: (fullName?: string) => GrpcMethodInfo;
  grpcExampleMessageForMethod: (fullName?: string) => string;
  grpcMethodIsReflection: (fullName: string) => boolean;
  grpcSelectableMethods: () => GrpcMethodInfo[];
  grpcSelectedMethodInfo: () => GrpcMethodInfo;
  ensureActiveGrpcResponse: (requestId: string) => GrpcResponse | null;
  guardWorkspaceWritable: (action?: string) => boolean;
  markRequestLoading: (requestId: string, loading: boolean) => void;
  persistActiveRequestNow: (forceDisk?: boolean) => Promise<void>;
  recordRequestHistory: (httpResponse: HttpResponse, requestSnapshot?: SavedRequest) => Promise<void>;
  requestIsActive: (requestId: string) => boolean;
  requestForEditing: (requestId: string) => SavedRequest | undefined;
  ensureValidOAuth2TokenForRequest: (req: SavedRequest, values?: Record<string, string>) => Promise<SavedRequest>;
  savedRequestToRunnableGrpcRequest: (req: SavedRequest, envValues?: Record<string, string>, secretValues?: string[], secretKeys?: string[], requestId?: string, globals?: Record<string, string>) => GrpcRequest;
  setActiveGrpcResponse: (response: GrpcResponse | null, requestId?: string) => void;
  setActiveGrpcResponseTab: (tab: GrpcResponseTab, requestId?: string) => void;
  setActiveResponse: (response: HttpResponse | null, requestId?: string) => void;
  setGrpcProtoFilePath: (path: string, options?: { discover?: boolean }) => void;
  scheduleActiveRequestPersist: () => void;
  snapshotActiveRequest: (options?: { forPersistence?: boolean }) => SavedRequest;
  syncActiveEnvironmentFromBackend: () => Promise<void>;
  syncBackendEnvironment: () => Promise<void>;
  applyEnvironmentChangesFromResponse: (changes: EnvironmentChanges, environmentId: string) => Promise<void>;
  applyGlobalVariableChangesFromResponse: (changes: GlobalVariableChanges) => Promise<boolean>;
  applyCollectionVariableUpdates: (
    req: Pick<SavedRequest, 'collectionId'>,
    updates: Record<string, string> | undefined,
    removed: string[] | undefined,
  ) => Promise<boolean>;
};

export const GRPC_KEPT_MESSAGES = 500;

export const grpcFeature = {
  buildGrpcRequest(this: GrpcHost, envValues = this.activeEnvironmentValues(), secretEnvironmentValues = this.activeSecretEnvironmentValues(), requestId = this.activeRequestId) {
    const snapshot = this.snapshotActiveRequest();
    return this.savedRequestToRunnableGrpcRequest(snapshot, envValues, secretEnvironmentValues, this.activeSecretEnvironmentKeys(), requestId);
  },

  async importGrpcProtoFile(this: GrpcHost) {
    if (this.grpcServiceLoading) return;
    const path = await openFileDialog('Choose .proto file');
    if (!path) return;
    this.setGrpcProtoFilePath(path, { discover: false });
    this.grpcUseReflection = false;
    this.grpcServiceStatus = `Selected ${this.grpcProtoFileName}`;
    this.grpcServiceError = '';
    this.scheduleActiveRequestPersist();
    await this.discoverGrpcServices();
  },

  setGrpcProtoFilePath(this: GrpcHost, path: string, options: { discover?: boolean } = {}) {
    const nextPath = path.trim();
    this.grpcProtoFilePath = nextPath;
    this.grpcProtoFileName = nextPath && !specReferenceId(nextPath) ? (nextPath.split(/[\\/]/).pop() ?? nextPath) : '';
    if (specReferenceId(nextPath)) this.grpcProtoImportPaths = [];
    if (nextPath) this.grpcUseReflection = false;
    this.grpcServiceError = '';
    if (!nextPath) {
      this.grpcServiceStatus = '';
      this.grpcServiceDefinition = { source: '', services: [], methods: [] };
    } else {
      this.grpcServiceStatus = this.grpcProtoFileName ? `Selected ${this.grpcProtoFileName}` : '';
    }
    this.scheduleActiveRequestPersist();
    if (options.discover && nextPath) void this.discoverGrpcServices();
  },

  async addGrpcProtoImportPath(this: GrpcHost) {
    if (this.grpcServiceLoading) return;
    const path = await openDirectoryDialog('Add .proto import path');
    if (!path || this.grpcProtoImportPaths.includes(path)) return;
    this.grpcProtoImportPaths = [...this.grpcProtoImportPaths, path];
    this.grpcServiceStatus = `Added import path ${path.split('/').pop() ?? path}`;
    this.grpcServiceError = '';
    this.scheduleActiveRequestPersist();
    if (this.grpcProtoFilePath.trim()) await this.discoverGrpcServices();
  },

  async removeGrpcProtoImportPath(this: GrpcHost, index: number) {
    if (index < 0 || index >= this.grpcProtoImportPaths.length) return;
    this.grpcProtoImportPaths = this.grpcProtoImportPaths.filter((_, i) => i !== index);
    this.scheduleActiveRequestPersist();
    if (this.grpcProtoFilePath.trim()) await this.discoverGrpcServices();
  },

  clearGrpcProtoFile(this: GrpcHost) {
    this.grpcProtoFilePath = '';
    this.grpcProtoFileName = '';
    this.grpcProtoImportPaths = [];
    this.grpcServiceDefinition = { source: '', services: [], methods: [] };
    this.grpcServiceStatus = '';
    this.grpcServiceError = '';
    this.scheduleActiveRequestPersist();
  },

  grpcSelectableMethods(this: GrpcHost): GrpcMethodInfo[] {
    return (this.grpcServiceDefinition.methods ?? []).filter(method => !this.grpcMethodIsReflection(method.fullName));
  },

  grpcMethodIsReflection(this: GrpcHost, fullName: string) {
    return /^grpc\.reflection\.v1(alpha)?\.ServerReflection\/ServerReflectionInfo$/i.test(fullName.trim());
  },

  grpcMethodLabel(this: GrpcHost, fullName = this.grpcMethod) {
    const method = (fullName || '').trim();
    if (!method) return '';
    const selected = this.grpcServiceDefinition.methods.find(item => item.fullName === method);
    const value = selected?.fullName || method;
    const [service = '', name = ''] = value.split('/');
    const serviceName = (selected?.service || service).split('.').filter(Boolean).pop() || service;
    return name ? `${serviceName} / ${name}` : value;
  },

  selectGrpcMethod(this: GrpcHost, fullName: string) {
    this.grpcMethod = fullName;
    this.requestError = '';
    this.scheduleActiveRequestPersist();
  },

  grpcExampleMessageForMethod(this: GrpcHost, fullName = this.grpcMethod) {
    const method = this.grpcServiceDefinition.methods.find(item => item.fullName === fullName);
    const example = method?.exampleMessage?.trim();
    if (example) return example;
    if (/grpc\.health\.v1\.Health\/Check/i.test(fullName) || /HealthCheckRequest$/i.test(method?.requestType ?? '')) {
      return '{\n  "service": ""\n}';
    }
    return DEFAULT_GRPC_MESSAGE;
  },

  useGrpcExampleMessage(this: GrpcHost) {
    this.bodyType = 'json';
    this.rawBodyType = 'json';
    this.bodyContent = this.grpcExampleMessageForMethod();
    this.beautifiedBody = false;
    this.scheduleActiveRequestPersist();
  },

  grpcEmptyMethodInfo(this: GrpcHost, fullName = this.grpcMethod): GrpcMethodInfo {
    const [service = '', name = ''] = fullName.split('/');
    return {
      fullName,
      service,
      name,
      requestType: '',
      responseType: '',
      exampleMessage: '',
      clientStreaming: false,
      serverStreaming: false,
    };
  },

  grpcSelectedMethodInfo(this: GrpcHost): GrpcMethodInfo {
    return this.grpcServiceDefinition.methods.find(method => method.fullName === this.grpcMethod)
      ?? this.grpcEmptyMethodInfo();
  },

  setActiveGrpcResponse(this: GrpcHost, response: GrpcResponse | null, requestId = this.activeRequestId) {
    if (!requestId || requestId === this.activeRequestId) this.grpcResponse = response;
    if (!requestId) return;
    const next = new Map(this.grpcResponses);
    if (response) next.set(requestId, response);
    else next.delete(requestId);
    this.grpcResponses = next;
  },

  setActiveGrpcResponseTab(this: GrpcHost, tab: GrpcResponseTab, requestId = this.activeRequestId) {
    if (!requestId || requestId === this.activeRequestId) this.grpcResponseTab = tab;
    if (!requestId) return;
    const next = new Map(this.grpcResponseTabs);
    next.set(requestId, tab);
    this.grpcResponseTabs = next;
  },

  emptyGrpcResponse(this: GrpcHost): GrpcResponse {
    return {
      grpcCode: 'STREAMING',
      grpcMessage: '',
      status: 'STREAMING',
      headers: [],
      trailers: [],
      messages: [],
      body: '',
      duration: 0,
      size: 0,
      timestamp: Date.now(),
      error: '',
      method: this.grpcSelectedMethodInfo(),
      preRequestResult: { tests: [] },
      testResult: { tests: [] },
    };
  },

  grpcBodyFromMessages(this: GrpcHost, messages: GrpcMessage[]) {
    const incoming = messages.filter(message => message.direction !== 'outgoing' && message.direction !== 'error');
    if (!incoming.length) return '';
    if (incoming.length === 1) return incoming[0].body;
    return `[\n${incoming.map(message => message.body).join(',\n')}\n]`;
  },

  ensureActiveGrpcResponse(this: GrpcHost, requestId: string): GrpcResponse | null {
    if (!this.requestForEditing(requestId)) return null;
    const existing = this.grpcResponses.get(requestId);
    if (existing) return existing;
    const response = this.emptyGrpcResponse();
    this.setActiveGrpcResponse(response, requestId);
    this.setActiveGrpcResponseTab('messages', requestId);
    return response;
  },

  applyGrpcHeadersEvent(this: GrpcHost, payload: GrpcHeadersEvent) {
    const existing = this.ensureActiveGrpcResponse(payload.requestId);
    if (!existing) return;
    this.setActiveGrpcResponse({
      ...existing,
      headers: payload.headers ?? [],
      method: payload.method?.fullName ? payload.method : existing.method,
      duration: payload.duration ?? existing.duration,
    }, payload.requestId);
  },

  applyGrpcMessageEvent(this: GrpcHost, payload: GrpcMessageEvent) {
    const { message, ...rest } = payload;
    this.applyGrpcMessagesEvent({ ...rest, messages: [message] });
  },

  applyGrpcMessagesEvent(this: GrpcHost, payload: GrpcMessagesEvent) {
    const existing = this.ensureActiveGrpcResponse(payload.requestId);
    if (!existing) return;
    const last = existing.messages.at(-1);
    const fresh = (payload.messages ?? []).filter(message => !(last && last.index >= message.index));
    const messages = fresh.length
      ? [...existing.messages, ...fresh].slice(-GRPC_KEPT_MESSAGES)
      : existing.messages;
    this.setActiveGrpcResponse({
      ...existing,
      grpcCode: existing.grpcCode || 'STREAMING',
      status: existing.status || 'STREAMING',
      messages,
      body: this.grpcBodyFromMessages(messages),
      size: payload.size ?? (fresh.length ? (existing.size ?? 0) + fresh.reduce((sum, message) => sum + message.size, 0) : existing.size),
      duration: payload.duration ?? existing.duration,
      timestamp: payload.timestamp ?? existing.timestamp,
    }, payload.requestId);
    if (this.grpcResponseTab !== 'messages' && !existing.testResult?.tests?.length && !existing.preRequestResult?.tests?.length) this.setActiveGrpcResponseTab('messages', payload.requestId);
  },

  applyGrpcTrailersEvent(this: GrpcHost, payload: GrpcTrailersEvent) {
    const existing = this.ensureActiveGrpcResponse(payload.requestId);
    if (!existing) return;
    this.setActiveGrpcResponse({
      ...existing,
      grpcCode: payload.grpcCode || existing.grpcCode,
      grpcMessage: payload.grpcMessage ?? existing.grpcMessage,
      status: payload.status || existing.status,
      trailers: payload.trailers ?? [],
      error: payload.error ?? existing.error,
      duration: payload.duration ?? existing.duration,
      timestamp: payload.timestamp ?? existing.timestamp,
    }, payload.requestId);
  },

  grpcStreamState(this: GrpcHost, requestId = this.activeRequestId): GrpcStreamState | undefined {
    return requestId ? this.grpcStreams.get(requestId) : undefined;
  },

  setGrpcStreamState(this: GrpcHost, requestId: string, state: GrpcStreamState | null) {
    if (!requestId) return;
    if (!state && !this.grpcStreams.has(requestId)) return;
    const next = new Map(this.grpcStreams);
    if (state) next.set(requestId, state);
    else next.delete(requestId);
    this.grpcStreams = next;
  },

  applyGrpcStreamEvent(this: GrpcHost, payload: GrpcStreamEvent) {
    if (!payload.requestId) return;
    this.setGrpcStreamState(payload.requestId, { status: 'open', sent: 0 });
    const existing = this.ensureActiveGrpcResponse(payload.requestId);
    if (existing && payload.method?.fullName) this.setActiveGrpcResponse({ ...existing, method: payload.method }, payload.requestId);
  },

  async grpcStreamSendCurrentMessage(this: GrpcHost) {
    const requestId = this.activeRequestId;
    const stream = this.grpcStreamState(requestId);
    if (!requestId || stream?.status !== 'open') return;
    const message = this.resolveTemplate(this.bodyContent, this.environmentValuesForRequest(this.snapshotActiveRequest()));
    if (message.trim() && validateJsonDocument(message)) return;
    const result = await grpcStreamSend(requestId, message);
    const current = this.grpcStreamState(requestId);
    if (current && result.sent) this.setGrpcStreamState(requestId, { ...current, sent: current.sent + result.sent });
    if (!result.ok && !result.recorded) this.appendGrpcStreamError(requestId, result.error || 'Failed to send the gRPC message');
  },

  appendGrpcStreamError(this: GrpcHost, requestId: string, error: string) {
    const existing = this.ensureActiveGrpcResponse(requestId);
    if (!existing) return;
    const index = (existing.messages.at(-1)?.index ?? 0) + 1;
    const message: GrpcMessage = { index, direction: 'error', body: error, size: 0, timestamp: Date.now() };
    this.setActiveGrpcResponse({ ...existing, messages: [...existing.messages.slice(-(GRPC_KEPT_MESSAGES - 1)), message] }, requestId);
  },

  async grpcStreamEnd(this: GrpcHost) {
    const requestId = this.activeRequestId;
    const stream = this.grpcStreamState(requestId);
    if (!requestId || stream?.status !== 'open') return;
    this.setGrpcStreamState(requestId, { ...stream, status: 'ended' });
    const result = await grpcStreamEnd(requestId);
    if (!result.ok) this.appendGrpcStreamError(requestId, result.error || 'Failed to end the gRPC stream');
  },

  applyGrpcDoneEvent(this: GrpcHost, payload: GrpcDoneEvent) {
    this.setGrpcStreamState(payload.requestId, null);
    if (!this.requestForEditing(payload.requestId)) return;
    const response = payload.response;
    const messages = response.messages ?? [];
    if (this.requestIsActive(payload.requestId)) this.requestError = '';
    this.setActiveGrpcResponse({
      ...response,
      headers: response.headers ?? [],
      trailers: response.trailers ?? [],
      messages,
      body: response.body || this.grpcBodyFromMessages(messages),
      timestamp: response.timestamp || payload.timestamp,
      method: response.method?.fullName ? response.method : this.grpcResponses.get(payload.requestId)?.method ?? this.grpcEmptyMethodInfo(),
      preRequestResult: response.preRequestResult ?? { tests: [] },
      testResult: response.testResult ?? { tests: [] },
    }, payload.requestId);
    this.setActiveGrpcResponseTab(response.testResult?.tests?.length || response.preRequestResult?.tests?.length ? 'scripts' : 'messages', payload.requestId);
  },

  async discoverGrpcServices(this: GrpcHost) {
    if (this.requestType !== 'grpc' || this.grpcServiceLoading) return;
    if (!this.grpcUseReflection && !this.grpcProtoFilePath.trim()) {
      this.grpcServiceError = 'Choose a .proto file or enable server reflection.';
      return;
    }
    if (this.grpcUseReflection && !this.url.trim() && !this.grpcProtoFilePath.trim()) {
      this.grpcServiceError = 'Enter a gRPC target or choose a .proto file.';
      return;
    }
    const ownerId = this.activeRequestId;
    const operationToken = ++this.grpcServiceOperationToken;
    const stillOwned = () => this.activeRequestId === ownerId && this.grpcServiceOperationToken === operationToken;
    const requestId = `grpc-discover-${this.activeRequestId || newRequestId()}-${Date.now()}`;
    const snapshot = this.snapshotActiveRequest();
    const envValues = this.environmentValuesForRequest(snapshot);
    const secretValues = this.activeSecretEnvironmentValues();
    const secretKeys = this.activeSecretEnvironmentKeys();
    this.grpcServiceLoading = true;
    this.grpcServiceError = '';
    this.grpcServiceStatus = '';
    try {
      try { await this.syncBackendEnvironment(); } catch {}
      if (!stillOwned()) return;
      const result = await grpcDiscover(this.savedRequestToRunnableGrpcRequest(snapshot, envValues, secretValues, secretKeys, requestId));
      if (!stillOwned()) return;
      if (result.error) {
        this.grpcServiceError = result.error;
        return;
      }
      this.grpcServiceDefinition = {
        source: result.source,
        services: result.services ?? [],
        methods: result.methods ?? [],
      };
      const selectableMethods = this.grpcSelectableMethods();
      this.grpcServiceStatus = `${selectableMethods.length} method${selectableMethods.length === 1 ? '' : 's'} loaded`;
      if ((!this.grpcMethod || this.grpcMethodIsReflection(this.grpcMethod)) && selectableMethods.length === 1) {
        this.grpcMethod = selectableMethods[0].fullName;
        this.scheduleActiveRequestPersist();
      }
    } catch (error) {
      if (stillOwned()) this.grpcServiceError = error instanceof Error ? error.message : String(error);
    } finally {
      if (stillOwned()) this.grpcServiceLoading = false;
    }
  },

  async invokeGrpcWithCurrentMessage(this: GrpcHost) {
    const requestId = this.activeRequestId;
    let settled = false;
    const call = this.invokeGrpc().finally(() => { settled = true; });
    while (!settled && this.grpcStreamState(requestId)?.status !== 'open') {
      await Promise.race([call, new Promise(resolve => setTimeout(resolve, 20))]);
    }
    if (!settled && this.activeRequestId === requestId) await this.grpcStreamSendCurrentMessage();
    await call;
  },

  async invokeGrpc(this: GrpcHost) {
    if (!this.guardWorkspaceWritable('Sending requests')) return;
    if (this.loading) {
      await this.cancelActiveRequest();
      return;
    }
    if (!this.url.trim()) return;
    if (!this.grpcMethod.trim()) {
      this.requestError = 'Select a gRPC method next to the target before invoking the request';
      this.setActiveGrpcResponse(null);
      this.requestTab = 'service';
      return;
    }
    if (this.authType === 'bearer' && !this.bearerToken.trim()) {
      this.requestError = 'Bearer token is empty — add a token in the Auth tab or change the auth type';
      return;
    }
    let requestSnapshot = this.snapshotActiveRequest();
    const environmentId = this.activeEnvironmentId;
    const envValues = this.activeEnvironmentValues();
    const globals = this.globalVariableValues();
    const secretValues = this.activeSecretEnvironmentValues();
    const secretKeys = this.activeSecretEnvironmentKeys();
    const requestId = this.activeRequestId || newRequestId();
    this.markRequestLoading(requestId, true);
    this.requestError = '';
    this.setActiveResponse(null, requestId);
    this.setActiveGrpcResponse(this.emptyGrpcResponse(), requestId);
    this.setActiveGrpcResponseTab('messages', requestId);
    this.responseSearch = '';
    this.responseSearchIndex = 0;
    try {
      await this.persistActiveRequestNow();
      requestSnapshot = await this.ensureValidOAuth2TokenForRequest(requestSnapshot, envValues);
      const resp = await sendGrpcRequest({ ...this.savedRequestToRunnableGrpcRequest(requestSnapshot, envValues, secretValues, secretKeys, requestId, globals), interactive: true });
      try { await this.applyEnvironmentChangesFromResponse(resp, environmentId); } catch {}
      try { await this.applyGlobalVariableChangesFromResponse(resp); } catch {}
      try { await this.applyCollectionVariableUpdates(requestSnapshot, resp.collectionVariableUpdates, resp.collectionVariablesRemoved); } catch {}
      if (resp.error && !resp.grpcCode && !(resp.messages ?? []).length) {
        if (this.requestForEditing(requestId)) this.setActiveGrpcResponse({ ...resp, timestamp: resp.timestamp || Date.now() }, requestId);
        if (this.requestIsActive(requestId)) this.requestError = resp.error;
        if (resp.error !== REQUEST_CANCELED_ERROR) {
          await this.recordRequestHistory({
            ...emptyHttpResponse(),
            statusCode: 0,
            status: 'gRPC',
            error: resp.error,
            headers: resp.headers ?? [],
            body: resp.body ?? '',
            duration: resp.duration ?? 0,
            size: resp.size ?? 0,
            preRequestResult: resp.preRequestResult ?? emptyScriptResult(),
            testResult: resp.testResult ?? emptyScriptResult(),
          }, requestSnapshot);
        }
        return;
      }
      if (this.requestForEditing(requestId)) {
        if (this.requestIsActive(requestId)) this.requestError = '';
        this.setActiveGrpcResponse({
          ...resp,
          body: resp.body || this.grpcBodyFromMessages(resp.messages ?? []),
          timestamp: resp.timestamp || Date.now(),
          method: resp.method?.fullName ? resp.method : this.grpcEmptyMethodInfo(requestSnapshot.grpcMethod),
          preRequestResult: resp.preRequestResult ?? emptyScriptResult(),
          testResult: resp.testResult ?? emptyScriptResult(),
        }, requestId);
        this.setActiveGrpcResponseTab(resp.testResult?.tests?.length || resp.preRequestResult?.tests?.length ? 'scripts' : 'messages', requestId);
      }
      await this.recordRequestHistory({
        ...emptyHttpResponse(),
        statusCode: resp.grpcCode === 'OK' ? 200 : 0,
        status: resp.skipped ? 'SKIPPED' : resp.grpcCode || 'gRPC',
        skipped: resp.skipped,
        skipReason: resp.skipReason,
        headers: resp.headers ?? [],
        body: resp.body ?? '',
        duration: resp.duration ?? 0,
        size: resp.size ?? 0,
        preRequestResult: resp.preRequestResult ?? emptyScriptResult(),
        testResult: resp.testResult ?? emptyScriptResult(),
      }, requestSnapshot);
    } catch (e) {
      if (this.requestForEditing(requestId)) this.setActiveGrpcResponse({ ...this.emptyGrpcResponse(), grpcCode: '', error: String(e) }, requestId);
      if (this.requestIsActive(requestId)) this.requestError = String(e);
    } finally {
      this.setGrpcStreamState(requestId, null);
      this.markRequestLoading(requestId, false);
    }
  },

  initGrpcListeners(this: GrpcHost) {
    if (!window.runtime?.EventsOn) return;

    listenRuntime('grpc:headers', (payload: GrpcHeadersEvent) => {
      this.applyGrpcHeadersEvent(payload);
    });

    listenRuntime('grpc:message', (payload: GrpcMessageEvent) => {
      this.applyGrpcMessageEvent(payload);
    });

    listenRuntime('grpc:messages', (payload: GrpcMessagesEvent) => {
      this.applyGrpcMessagesEvent(payload);
    });

    listenRuntime('grpc:stream', (payload: GrpcStreamEvent) => {
      this.applyGrpcStreamEvent(payload);
    });

    listenRuntime('grpc:trailers', (payload: GrpcTrailersEvent) => {
      this.setGrpcStreamState(payload.requestId, null);
      this.applyGrpcTrailersEvent(payload);
    });

    listenRuntime('grpc:done', (payload: GrpcDoneEvent) => {
      this.applyGrpcDoneEvent(payload);
    });
  },
};
