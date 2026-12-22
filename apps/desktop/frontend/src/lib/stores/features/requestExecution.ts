import { kafkaStreams, openKafkaStream } from '../kafka.svelte';
import { amqpStreams, openAmqpStream } from '../amqp.svelte';
import { natsStreams, openNatsStream } from '../nats.svelte';
import { natsReturnsMessages } from '../../nats';
import { mqttActive } from '../mqtt.svelte';
import { cancelHttpRequest, sendHttpRequest, sendHttpRequestToFile, setEnvironment, setGlobalVariables } from '../../backend';
import type { HttpRequest, HttpResponse } from '../../backend';
import { emptyHttpResponse } from '../../wire';
import type {
  AuthType,
  Environment,
  GrpcResponse,
  Method,
  RequestTab,
  RequestType,
  ResponseTab,
  SavedRequest,
} from '../../types/models';
import { newRequestId } from '../../utils';
import { callableFromScripts, type RequestSerializationHost, type RunnableHttpOptions } from './requestSerialization';
import { linkedRequestsFor } from '../../linkedRequests';
import { collectPromptVariables, requestPromptTexts, type PromptVariable } from '../../promptVariables';
import { addressHost, isLoopbackHost, requestCanChangeData } from '../../changingRequests';
import { environmentChain } from '../../environmentInheritance';
import type { GlobalVariableChanges } from './globals';
import type { SSEConnectOptions } from './sse';

const sendsAllowedUntilClose = new Set<string>();
const REQUEST_CANCELED_ERROR = 'Request canceled';
const sendGenerations = new Map<string, number>();

function nextSendGeneration(requestId: string) {
  const generation = (sendGenerations.get(requestId) ?? 0) + 1;
  sendGenerations.set(requestId, generation);
  return generation;
}

export async function refreshLinkedRequestTokens(host: Pick<RequestExecutionHost, 'requestsById' | 'ensureValidOAuth2TokenForRequest'>, serialized: HttpRequest) {
  for (const linked of serialized.linkedRequests ?? []) {
    const saved = host.requestsById.get(linked.id);
    if (!saved) continue;
    const next = await host.ensureValidOAuth2TokenForRequest(saved, linked.request.templateValues);
    if (next !== saved) linked.request.auth.token = next.auth.oauth2Token;
  }
}

function downloadFilenameFromUrl(url: string): string {
  const path = url.split('#')[0].split('?')[0].replace(/\/+$/, '');
  const segment = (path.split('/').pop() ?? '').trim();
  return segment.includes('{{') ? '' : segment;
}

type RequestExecutionHost = Pick<RequestSerializationHost, 'collectionForRequest' | 'environmentValuesForRequest' | 'normalizeRequestTypeValue' | 'requestWithCollectionDefaults'> & {
  promptAnswers: Record<string, string>;
  askPromptValues: (requests: SavedRequest[]) => Promise<boolean>;
  confirmChangingSend: (requests: SavedRequest[]) => Promise<boolean>;
  environments: Environment[];
  resolveTemplate: (value: string, values?: Record<string, string>) => string;
  openConfirmWithToggleDialog: (title: string, message: string, confirmLabel: string, toggle: string) => Promise<{ checked: boolean } | null>;
  openFieldsDialog: (title: string, message: string, fields: Array<{ label: string; value: string }>, confirmLabel: string) => Promise<string[] | null>;
  response: HttpResponse | null;
  nats: import('../../nats').NatsConfig;
  amqp: import('../../amqp').AmqpConfig;
  requestFiles: import('../requestFiles.svelte').RequestFiles;
  collectionImportToast: string;
  activeRequestId: string;
  switchRequest: (id: string) => Promise<void>;
  topView: string;
  runActiveRequest: () => Promise<void>;
  mqttToggleConnection: () => Promise<void>;
  activeWorkspaceId: string;
  authType: AuthType;
  bearerToken: string;
  disableCookieJar: boolean;
  grpcResponse: GrpcResponse | null;
  inFlightRequestIds: Set<string>;
  loading: boolean;
  method: Method;
  requestError: string;
  requestTab: RequestTab;
  requestType: RequestType;
  savedResponse: boolean;
  responseBodyPage: number;
  responseSearch: string;
  responseSearchIndex: number;
  socketIOConnected: boolean;
  socketIOConnecting: boolean;
  url: string;
  webSocketConnected: boolean;
  webSocketConnecting: boolean;
  activeEnvironmentValues: () => Record<string, string>;
  activeSecretEnvironmentKeys: () => string[];
  activeSecretEnvironmentValues: () => string[];
  globalVariableValues: () => Record<string, string>;
  buildRequest: (envValues?: Record<string, string>, secretEnvironmentValues?: string[], requestId?: string) => HttpRequest;
  cancelActiveRequest: () => Promise<void>;
  clearTransientSSESession: (id?: string) => void;
  ensureValidOAuth2TokenForRequest: (req: SavedRequest, values?: Record<string, string>) => Promise<SavedRequest>;
  graphQLPayloadError: () => string;
  guardWorkspaceWritable: (action?: string) => boolean;
  headerValidationErrorForRequest: (req: SavedRequest, envValues?: Record<string, string>) => string;
  invokeGrpc: () => Promise<void>;
  sendMcpCall: () => Promise<void>;
  sendAiPrompt: (followUp?: string) => Promise<boolean>;
  isEventStreamResponse: (response: HttpResponse | null) => boolean;
  markRequestLoading: (requestId: string, loading: boolean) => void;
  activeEnvironmentId: string;
  applyEnvironmentChangesFromResponse: (resp: HttpResponse, environmentId: string) => Promise<void>;
  applyGlobalVariableChangesFromResponse: (changes: GlobalVariableChanges) => Promise<boolean>;
  applyCollectionVariableUpdates: (
    req: Pick<SavedRequest, 'collectionId'>,
    updates: Record<string, string> | undefined,
    removed: string[] | undefined,
  ) => Promise<boolean>;
  persistActiveRequestNow: (forceDisk?: boolean) => Promise<void>;
  promoteRequestToSSE: (id: string) => Promise<boolean>;
  noteSuccessfulSend: () => void;
  recordRequestHistory: (httpResponse: HttpResponse, requestSnapshot?: SavedRequest) => Promise<void>;
  refreshCookieJar: (silent?: boolean, persistAfterRefresh?: boolean, workspaceId?: string) => Promise<void>;
  requestIsActive: (requestId: string) => boolean;
  requestsById: Map<string, SavedRequest>;
  requestForEditing: (requestId: string) => SavedRequest | undefined;
  savedRequestToRunnableHttpRequest: (
    req: SavedRequest,
    envValues?: Record<string, string>,
    secretValues?: string[],
    secretKeys?: string[],
    requestId?: string,
    options?: RunnableHttpOptions,
  ) => HttpRequest;
  send: (opts?: { downloadName?: string }) => Promise<void>;
  setActiveGrpcResponse: (response: GrpcResponse | null, requestId?: string) => void;
  setActiveResponse: (response: HttpResponse | null, requestId?: string) => void;
  setActiveResponseTab: (tab: ResponseTab, requestId?: string) => void;
  snapshotActiveRequest: (options?: { forPersistence?: boolean }) => SavedRequest;
  socketIOConnect: () => Promise<void>;
  socketIODisconnect: () => Promise<void>;
  sseConnect: (options?: SSEConnectOptions) => Promise<void>;
  sseDisconnect: () => Promise<void>;
  sseSessionIsActive: () => boolean;
  syncActiveEnvironmentFromBackend: () => Promise<void>;
  syncBackendEnvironment: () => Promise<void>;
  syncBackendGlobals: () => Promise<void>;
  syncGlobalsFromBackend: () => Promise<boolean>;
  webSocketConnect: () => Promise<void>;
  graphqlIsSubscription: () => boolean;
  webSocketDisconnect: () => Promise<void>;
};

export const requestExecutionFeature = {
  buildRequest(
    this: RequestExecutionHost,
    envValues = this.activeEnvironmentValues(),
    secretEnvironmentValues = this.activeSecretEnvironmentValues(),
    requestId = this.activeRequestId,
  ) {
    const snapshot = this.snapshotActiveRequest();
    return this.savedRequestToRunnableHttpRequest(snapshot, envValues, secretEnvironmentValues, this.activeSecretEnvironmentKeys(), requestId);
  },

  async runActiveRequest(this: RequestExecutionHost) {
    if (!this.guardWorkspaceWritable('Sending requests')) return;
    const starting = !this.loading && !mqttActive(this.activeRequestId) && !this.sseSessionIsActive() && !this.webSocketConnected && !this.webSocketConnecting && !this.socketIOConnected && !this.socketIOConnecting;
    if (this.requestFiles?.active?.dirty && starting) {
      this.collectionImportToast = 'Save or revert your YAML edits before running this request.';
      return;
    }
    if (starting && (!await this.askPromptValues([this.snapshotActiveRequest()]) || !await this.confirmChangingSend([this.snapshotActiveRequest()]))) return;
    if (this.requestType === 'ws') {
      if (this.webSocketConnected || this.webSocketConnecting) await this.webSocketDisconnect();
      else await this.webSocketConnect();
      return;
    }
    if (this.requestType === 'mqtt') {
      await this.mqttToggleConnection();
      return;
    }
    if (this.requestType === 'socketio') {
      if (this.socketIOConnected || this.socketIOConnecting) await this.socketIODisconnect();
      else await this.socketIOConnect();
      return;
    }
    if (this.requestType === 'grpc') {
      await this.invokeGrpc();
      return;
    }
    if (this.requestType === 'mcp') {
      await this.sendMcpCall();
      return;
    }
    if (this.requestType === 'ai') {
      await this.sendAiPrompt();
      return;
    }
    if (this.requestType === 'graphql' && (this.webSocketConnected || this.webSocketConnecting || (!this.loading && this.graphqlIsSubscription()))) {
      if (this.webSocketConnected || this.webSocketConnecting) await this.webSocketDisconnect();
      else await this.webSocketConnect();
      return;
    }
    if (this.requestType === 'http' && (this.method === 'SSE' || this.sseSessionIsActive())) {
      if (this.sseSessionIsActive()) await this.sseDisconnect();
      else await this.sseConnect();
      return;
    }
    await this.send();
  },

  async askPromptValues(this: RequestExecutionHost, requests: SavedRequest[]): Promise<boolean> {
    const prompts: PromptVariable[] = [];
    const collect = (req: SavedRequest) => collectPromptVariables(requestPromptTexts(req), this.environmentValuesForRequest(req), prompts);
    for (const request of requests) {
      const effective = this.requestWithCollectionDefaults(request);
      collect(effective);
      if (!effective.settings.allowSendRequest) continue;
      for (const linked of linkedRequestsFor(effective, () => callableFromScripts(this, this.activeWorkspaceId), saved => this.requestWithCollectionDefaults(saved))) {
        collect(this.requestWithCollectionDefaults(linked.request));
      }
    }
    if (!prompts.length) return true;
    const requestId = this.activeRequestId;
    const answers = await this.openFieldsDialog(
      prompts.length === 1 ? 'Enter a value' : 'Enter values',
      requests.length === 1 ? `This request asks for ${prompts.length === 1 ? 'a value' : 'values'} each time you send it.` : 'These requests ask for values. They are used for the whole run.',
      prompts.map(prompt => ({ label: prompt.label, value: prompt.keys.map(key => this.promptAnswers[key]).find(value => value !== undefined) ?? prompt.fallback })),
      requests.length === 1 ? 'Send' : 'Run',
    );
    if (!answers || this.activeRequestId !== requestId) return false;
    this.promptAnswers = { ...this.promptAnswers, ...Object.fromEntries(prompts.flatMap((prompt, index) => prompt.keys.map(key => [key, answers[index]]))) };
    return true;
  },

  async confirmChangingSend(this: RequestExecutionHost, requests: SavedRequest[]): Promise<boolean> {
    const environmentId = this.activeEnvironmentId;
    const chain = environmentChain(this.environments, environmentId);
    if (!chain.some(environment => environment.confirmSend) || sendsAllowedUntilClose.has(environmentId)) return true;
    const changing = requests.filter(requestCanChangeData);
    const hosts = changing.map(request => {
      const effective = this.requestWithCollectionDefaults(request);
      return addressHost(this.resolveTemplate(effective.url, this.environmentValuesForRequest(effective)));
    });
    const remote = changing.filter((_, index) => !isLoopbackHost(hosts[index]));
    if (!remote.length) return true;
    const names = [...new Set(hosts.filter(host => host && !isLoopbackHost(host)))];
    const where = names.length ? ` to ${names.slice(0, 3).join(', ')}${names.length > 3 ? ` and ${names.length - 3} more` : ''}` : '';
    const environmentName = chain[0].name;
    const requestId = this.activeRequestId;
    const single = requests.length === 1;
    const kind = remote[0].requestType === 'http' || !remote[0].requestType ? `${remote[0].method} request` : 'request';
    const answer = await this.openConfirmWithToggleDialog(
      `${single ? 'Send' : 'Run'} in ${environmentName}?`,
      single
        ? `This ${kind} goes${where} and can change data.`
        : `${remote.length} of ${requests.length} requests can change data. They go${where || ' to this environment'}.`,
      single ? 'Send' : 'Run',
      `Don't ask again for ${environmentName} until Kurlo closes`,
    );
    if (!answer || this.activeRequestId !== requestId || this.activeEnvironmentId !== environmentId) return false;
    if (answer.checked) sendsAllowedUntilClose.add(environmentId);
    return true;
  },

  async openAndRunRequest(this: RequestExecutionHost, id: string) {
    await this.switchRequest(id);
    if (this.activeRequestId !== id || this.topView !== 'request') return;
    await this.runActiveRequest();
  },

  async runActiveRequestAndDownload(this: RequestExecutionHost) {
    if (this.requestType !== 'http' || this.method === 'SSE' || this.sseSessionIsActive()) return;
    if (this.requestFiles?.active?.dirty) {
      this.collectionImportToast = 'Save or revert your YAML edits before running this request.';
      return;
    }
    if (!this.loading && (!await this.askPromptValues([this.snapshotActiveRequest()]) || !await this.confirmChangingSend([this.snapshotActiveRequest()]))) return;
    await this.send({ downloadName: downloadFilenameFromUrl(this.url) });
  },

  async send(this: RequestExecutionHost, opts?: { downloadName?: string }) {
    if (!this.guardWorkspaceWritable('Sending requests')) return;
    if (this.loading) {
      await this.cancelActiveRequest();
      return;
    }
    if (!this.url.trim()) {
      if (this.requestType === 'kafka') this.requestError = 'Enter at least one bootstrap broker.';
      if (this.requestType === 'nats') this.requestError = 'Enter the NATS server address.';
      if (this.requestType === 'amqp') this.requestError = 'Enter the RabbitMQ address.';
      return;
    }
    if (this.authType === 'bearer' && !this.bearerToken.trim()) {
      this.requestError = 'Bearer token is empty — add a token in the Auth tab or change the auth type';
      return;
    }
    if (this.requestType === 'graphql') {
      const graphQLError = this.graphQLPayloadError();
      if (graphQLError) {
        this.requestError = graphQLError;
        this.setActiveResponse(null);
        return;
      }
    }
    const requestId = this.activeRequestId || newRequestId();
    const generation = nextSendGeneration(requestId);
    const isCurrent = () => sendGenerations.get(requestId) === generation;
    const workspaceId = this.activeWorkspaceId;
    const useCookieJar = this.requestType !== 'kafka' && this.requestType !== 'nats' && this.requestType !== 'amqp' && !this.disableCookieJar;
    let closeStream: (() => void) | undefined;
    if (this.requestType === 'kafka' || (this.requestType === 'amqp' && (this.response?.amqpMessages || this.amqp.mode === 'consume')) || (this.requestType === 'nats' && (this.response?.natsMessages || natsReturnsMessages(this.nats)))) this.setActiveResponse(null, requestId);
    this.markRequestLoading(requestId, true);
    this.requestError = '';
    let completedResponse: HttpResponse | undefined;
    try {
      let requestSnapshot = this.snapshotActiveRequest();
      const sentEnvironmentId = this.activeEnvironmentId;
      const envValues = this.activeEnvironmentValues();
      const secretValues = this.activeSecretEnvironmentValues();
      const secretKeys = this.activeSecretEnvironmentKeys();
      const globals = this.globalVariableValues();
      const headerError = this.headerValidationErrorForRequest(requestSnapshot, envValues);
      if (headerError) {
        this.requestError = headerError;
        this.setActiveResponse(null);
        this.requestTab = 'headers';
        return;
      }
      const serialized = this.savedRequestToRunnableHttpRequest(requestSnapshot, envValues, secretValues, secretKeys, requestId, { deferTemplates: true, globals });
      this.clearTransientSSESession(requestId);
      await this.persistActiveRequestNow();
      if (!isCurrent()) return;
      const refreshed = await this.ensureValidOAuth2TokenForRequest(requestSnapshot, serialized.templateValues ?? envValues);
      if (refreshed !== requestSnapshot) {
        requestSnapshot = refreshed;
        serialized.auth.token = refreshed.auth.oauth2Token;
        serialized.auth.oauth2RefreshToken = refreshed.auth.oauth2RefreshToken ?? '';
      }
      await refreshLinkedRequestTokens(this, serialized);
      if (!isCurrent()) return;
      try { await setEnvironment(envValues); } catch {}
      try { await setGlobalVariables(globals); } catch {}
      if (!isCurrent()) return;
      let resp: HttpResponse;
      let downloadedPath = '';
      if (opts?.downloadName !== undefined) {
        const result = await sendHttpRequestToFile(serialized, opts.downloadName);
        resp = result.response;
        downloadedPath = result.savedPath;
      } else {
        if (serialized.kafka?.mode === 'consume') {
          serialized.kafkaStreamId = newRequestId();
          closeStream = openKafkaStream(requestId, serialized.kafkaStreamId);
        }
        if (natsReturnsMessages(serialized.nats) && serialized.nats) {
          serialized.natsStreamId = newRequestId();
          closeStream = openNatsStream(requestId, serialized.natsStreamId);
        }
        if (serialized.amqp?.mode === 'consume') {
          serialized.amqpStreamId = newRequestId();
          closeStream = openAmqpStream(requestId, serialized.amqpStreamId);
        }
        resp = await sendHttpRequest(serialized);
      }
      completedResponse = resp;
      try { await this.applyEnvironmentChangesFromResponse(resp, sentEnvironmentId); } catch {}
      try { await this.applyGlobalVariableChangesFromResponse(resp); } catch {}
      try { await this.applyCollectionVariableUpdates(requestSnapshot, resp.collectionVariableUpdates, resp.collectionVariablesRemoved); } catch {}
      try { await this.syncGlobalsFromBackend(); } catch {}
      if (!isCurrent()) return;
      if (requestSnapshot.method === 'GET' && this.isEventStreamResponse(resp)) {
        if (this.requestForEditing(requestId) && await this.promoteRequestToSSE(requestId)) {
          this.setActiveResponse(null, requestId);
          this.setActiveResponseTab('body', requestId);
          if (this.requestIsActive(requestId)) {
            this.responseSearch = '';
            this.responseSearchIndex = 0;
          }
          if (isCurrent()) await this.sseConnect({ persistBeforeConnect: false, request: serialized, snapshot: requestSnapshot });
        } else await this.recordRequestHistory(resp, requestSnapshot);
        return;
      }
      if (resp.error && !resp.statusCode) {
        if (this.requestForEditing(requestId)) this.setActiveResponse(resp, requestId);
        if (this.requestIsActive(requestId)) this.requestError = resp.error;
        if (isCurrent()) this.markRequestLoading(requestId, false);
        if (resp.error !== REQUEST_CANCELED_ERROR) await this.recordRequestHistory(resp, requestSnapshot);
        return;
      }
      if (this.requestIsActive(requestId) || this.requestForEditing(requestId)) {
        this.setActiveResponse(resp, requestId);
        if (this.requestIsActive(requestId)) {
          this.responseBodyPage = 0;
          this.responseSearchIndex = 0;
        }
        const defaultTab = resp.testResult?.tests?.length || resp.preRequestResult?.tests?.length
          ? 'test-results'
          : (resp.previewImageBase64 ? 'preview' : 'body');
        this.setActiveResponseTab(defaultTab, requestId);
      }
      if (downloadedPath && this.requestIsActive(requestId)) {
        this.savedResponse = true;
        setTimeout(() => (this.savedResponse = false), 1600);
      }
      if (isCurrent()) this.markRequestLoading(requestId, false);
      await this.recordRequestHistory(resp, requestSnapshot);
      if (resp.statusCode && !resp.error) this.noteSuccessfulSend();
    } catch (e) {
      if (isCurrent() && this.requestForEditing(requestId)) this.setActiveResponse({ ...(completedResponse ?? emptyHttpResponse()), error: String(e) }, requestId);
      if (isCurrent() && this.requestIsActive(requestId)) this.requestError = String(e);
    }
    finally {
      closeStream?.();
      if (isCurrent()) this.markRequestLoading(requestId, false);
      if (useCookieJar) void this.refreshCookieJar(true, true, workspaceId);
    }
  },

  async cancelActiveRequest(this: RequestExecutionHost) {
    const requestId = this.activeRequestId;
    if (!requestId || !this.inFlightRequestIds.has(requestId)) return;
    const partial = kafkaStreams.get(requestId) ?? natsStreams.get(requestId) ?? amqpStreams.get(requestId);
    const natsMessages = natsStreams.has(requestId);
    const amqpMessages = amqpStreams.has(requestId);
    nextSendGeneration(requestId);
    try {
      await cancelHttpRequest(requestId);
    } catch {}
    this.markRequestLoading(requestId, false);
    if (this.requestIsActive(requestId)) {
      if (this.requestType === 'grpc' && this.grpcResponse) {
        this.setActiveGrpcResponse({
          ...this.grpcResponse,
          grpcCode: this.grpcResponse.grpcCode && this.grpcResponse.grpcCode !== 'STREAMING' ? this.grpcResponse.grpcCode : 'CANCELLED',
          status: 'CANCELLED',
          error: REQUEST_CANCELED_ERROR,
          grpcMessage: 'Cancelled on client',
          timestamp: Date.now(),
        }, requestId);
        this.requestError = '';
        return;
      }
      const stream = kafkaStreams.get(requestId) ?? natsStreams.get(requestId) ?? amqpStreams.get(requestId) ?? partial;
      this.requestError = stream ? '' : REQUEST_CANCELED_ERROR;
      this.setActiveResponse(stream ? { ...emptyHttpResponse(), body: JSON.stringify(stream), status: 'Stopped', ...(natsMessages ? { natsMessages } : {}), ...(amqpMessages ? { amqpMessages } : {}) } : null, requestId);
      this.setActiveGrpcResponse(null, requestId);
    }
  },
};
