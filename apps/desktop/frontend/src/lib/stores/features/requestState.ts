import { kafkaConfig, type KafkaConfig } from '../../kafka';
import { amqpConfig, type AmqpConfig } from '../../amqp';
import { natsConfig, type NatsConfig } from '../../nats';
import { mqttConfig, mqttConfigIsDefault, newMqttConfig, type MqttConfig } from '../../mqtt';
import { requestConsumes } from '../../requestEditorTabs';
import { requestSectionPreference, resolveFormRequestTab } from '../../requestTabPreferences';
import { sseDisconnect, socketIODisconnect, webSocketDisconnect } from '../../backend';
import type { HttpResponse, McpResponse } from '../../backend';
import { mcpFailureMessage } from './mcp';
import { normalizeRequestSettingsOverrides } from '../../collectionDefaults';
import { queryForEditor } from '../../queryParams';
import {
  DEFAULT_GRAPHQL_QUERY,
  DEFAULT_GRAPHQL_VARIABLES,
} from '../../graphql';
import { cloneRequestExample, requestExamplesPending } from '../../examples';
import { AI_DEFAULT_PRESET, aiDefaultAuthFor } from './ai';
import { extraRequestFileFields, filesystemNameFromName, normalizeMcpTransport, normalizeSavedRequest, normalizeSioArgs } from '../../normalizers';
import { pathParamsFromUrl } from '../../pathParams';
import { cloneSavedMessages, normalizeSavedMessages, requestTypeSupportsSavedMessages } from '../../savedMessages';
import { assertionsForStore, normalizeAssertions, requestTypeSupportsAssertions, type AssertionRow } from '../../assertions';
import { defaultHttpResponseViewState, type HttpResponseViewState } from '../../requestViewState';
import { defaultRequestSettings } from './preferences';
import type { ResponseSearchOptions } from '../../response-render';
import {
  defaultBodyContentFor,
  defaultSocketIOArgs,
  newRequestBodyDefaultsFor,
} from '../../requestBodyDefaults';
import type {
  AuthState,
  AuthType,
  BodyType,
  BodyVariant,
  Collection,
  GrpcResponse,
  GrpcResponseTab,
  GrpcServiceDefinition,
  KVRow,
  Method,
  OAuth2GrantType,
  OAuth2ClientAuth,
  RawBodyType,
  RequestExample,
  RequestSettings,
  RequestSettingsOverrides,
  RequestTab,
  RequestType,
  ResponseTab,
  SIOArg,
  SSESession,
  SavedRealtimeMessage,
  SavedRequest,
  SocketIOSession,
  WebSocketSession,
} from '../../types/models';
import {
  cloneRowsForStore,
  emptyAuthState,
  inheritAuthState,
  newRequestId,
  oauth1FieldsFromAuth,
  jwtFieldsFromAuth,
  restoreRows,
  rowHasContent,
  type OAuth1Fields,
  type JwtFields,
} from '../../utils';

function examplesForSnapshot(host: RequestStateHost): RequestExample[] {
  const tracked = host.requestExamplesSource;
  if (tracked && tracked.view === host.requestExamples) return tracked.source;
  const source = host.requestExamples.map(cloneRequestExample);
  host.requestExamplesSource = { view: host.requestExamples, source };
  return source;
}

type RequestStateHost = {
  draftTargets?: Map<string, { collectionId: string; folderPath: string[] }>;
  activeRequestDraftTarget: (forPersistence?: boolean) => { collectionId: string; folderPath: string[] } | undefined;
  activeRequestCollectionId: (forPersistence?: boolean) => string;
  activeRequestId: string;
  activeWorkspaceId: string;
  requestFiles?: import('../requestFiles.svelte').RequestFiles;
  apiKeyIn: 'header' | 'query';
  apiKeyName: string;
  apiKeyValue: string;
  applyingSavedRequest: boolean;
  authType: AuthType;
  awsAccessKey: string;
  awsRegion: string;
  awsSecretKey: string;
  awsSessionToken: string;
  awsService: string;
  oauth1: OAuth1Fields;
  jwt: JwtFields;
  basicPass: string;
  basicUser: string;
  bearerToken: string;
  bodyContent: string;
  activeBodyVariant: string;
  bodyVariants: BodyVariant[];
  bodyFileName: string;
  bodyFilePath: string;
  bodyType: BodyType;
  collections: Collection[];
  formRows: KVRow[];
  graphqlOperationName: string;
  graphqlConnectionPayload: string;
  sideRequestId: string;
  swapSideRequest: () => void;
  fillRequestEditor: (req: SavedRequest) => void;
  graphqlQuery: string;
  graphqlSchema: string;
  graphqlSchemaError: string;
  graphqlSchemaLoading: boolean;
  graphqlSchemaOperationToken: number;
  graphqlSchemaStatus: string;
  graphqlVariables: string;
  kafka: KafkaConfig;
  nats: NatsConfig;
  amqp: AmqpConfig;
  natsSeed: string;
  natsCredentials: string;
  mqtt: MqttConfig;
  grpcMetadata: KVRow[];
  grpcMethod: string;
  mcpMethod: string;
  mcpName: string;
  mcpArguments: string;
  mcpProtocolVersion: string;
  mcpTransport: '' | 'stdio';
  mcpCommand: string;
  mcpEnv: KVRow[];
  aiProvider: string;
  aiModel: string;
  aiSystem: string;
  aiPrompt: string;
  aiTemperature: string;
  aiTopP: string;
  aiMaxTokens: string;
  aiMaxSteps: string;
  aiIdleTimeoutSec: string;
  aiThinking: string;
  aiStream: boolean;
  aiToolRequestIds: string[];
  aiKurloTools: boolean;
  aiConnectionId: string;
  grpcProtoFileName: string;
  grpcProtoFilePath: string;
  grpcProtoImportPaths: string[];
  grpcResponse: GrpcResponse | null;
  grpcResponseTab: GrpcResponseTab;
  grpcResponseTabs: Map<string, GrpcResponseTab>;
  grpcResponses: Map<string, GrpcResponse>;
  grpcServiceDefinition: GrpcServiceDefinition;
  grpcServiceLoading: boolean;
  grpcServiceOperationToken: number;
  grpcServiceStatus: string;
  grpcServiceError: string;
  grpcUseReflection: boolean;
  mcpCatalog: McpResponse | null;
  mcpCatalogLoading: boolean;
  mcpCatalogError: string;
  mcpCatalogOperationToken: number;
  inFlightRequestIds: Set<string>;
  method: Method;
  oauth2ProfileId: string;
  oauth2ClientID: string;
  oauth2GrantType: OAuth2GrantType;
  oauth2AuthURL: string;
  oauth2DeviceAuthURL: string;
  oauth2Scope: string;
  oauth2Audience: string;
  oauth2Secret: string;
  oauth2Token: string;
  oauth2TokenURL: string;
  oauth2RefreshToken: string;
  oauth2TokenExpiry: number;
  oauth2UsePKCE: boolean;
  oauth2Username: string;
  oauth2Password: string;
  oauth2ClientAuth: OAuth2ClientAuth;
  oauth2AssertionAlgorithm: string;
  oauth2AssertionPrivateKey: string;
  oauth2AssertionKeyID: string;
  oauth2AssertionAudience: string;
  params: KVRow[];
  pathParams: KVRow[];
  requestVars: KVRow[];
  postResponseVars: KVRow[];
  preRequestScriptJs: string;
  rawBodyType: RawBodyType;
  reqHeaders: KVRow[];
  requestError: string;
  requestName: string;
  requestNameAuto: boolean;
  requestNotes: string;
  requestExamples: RequestExample[];
  requestExamplesSource: { view: RequestExample[]; source: RequestExample[] } | null;
  requestExamplesLoaded: boolean;
  ensureRequestExamples: (ids: string[]) => Promise<void>;
  selectedExampleId: string;
  requestSettingsOverrides: RequestSettingsOverrides;
  requestTab: RequestTab;
  requestType: RequestType;
  requests: SavedRequest[];
  requestsById: Map<string, SavedRequest>;
  response: HttpResponse | null;
  responseBodyPage: number;
  setResponseBodyPage?: (page: number) => void;
  responseSearchOpen?: boolean;
  responseSearch?: string;
  responseSearchOptions?: ResponseSearchOptions;
  responseFilterOpen?: boolean;
  responseFilter?: string;
  responseFilterQuery?: string;
  httpResponseViewStates?: Map<string, HttpResponseViewState>;
  responseSearchIndex: number;
  responseTab: ResponseTab;
  responseTabs: Map<string, ResponseTab>;
  responses: Map<string, HttpResponse>;
  mcpResponse: McpResponse | null;
  mcpResponses: Map<string, McpResponse>;
  sioAck: boolean;
  savedMessages: SavedRealtimeMessage[];
  assertions: AssertionRow[];
  sioArgs: SIOArg[];
  sioEventName: string;
  sioEvents: KVRow[];
  sioSelectedArgId: string;
  socketIOSessions: Map<string, SocketIOSession>;
  sseSessions: Map<string, SSESession>;
  testScriptJs: string;
  topView: string;
  url: string;
  webSocketSessions: Map<string, WebSocketSession>;
  activeCollectionId: () => string;
  authForPersistence: (auth: AuthState) => AuthState;
  authStateHasData: (auth: AuthState, type?: AuthType) => boolean;
  collectionNameById: (id: string) => string;
  currentAuthState: () => AuthState;
  currentRequestSettings: () => RequestSettings;
  currentRequestSettingsOverrides: () => RequestSettingsOverrides;
  defaultCollectionForWorkspace: (workspaceId?: string) => Collection | undefined;
  graphQLBodyContentForStore: () => string;
  graphQLPayloadFromRequest: (req: Pick<SavedRequest, 'bodyContent'>) => { query: string; variables: string; operationName: string; connectionPayload?: string };
  graphQLPayloadHasContent: (bodyContent: string) => boolean;
  normalizeRequestTypeValue: (value: unknown, url?: string) => RequestType;
  restoreSioEventRows: (rows: KVRow[] | undefined) => KVRow[];
  savedRequestIsWebSocket: (req: Pick<SavedRequest, 'requestType' | 'url'>) => boolean;
  snapshotRequestName: () => string;
  applyRequestSettings: (settings: Partial<RequestSettings>) => void;
};

function rowsIfAny<K extends 'vars' | 'postResponseVars'>(key: K, rows: KVRow[]): Partial<Record<K, KVRow[]>> {
  const cleaned = cloneRowsForStore(rows);
  return cleaned.length ? { [key]: cleaned } as Partial<Record<K, KVRow[]>> : {};
}

export const requestStateFeature = {
  requestEditSignal(this: RequestStateHost): string {
    void this.activeBodyVariant; void this.bodyVariants;
    void this.bodyContent; void this.graphqlSchema; void this.graphqlQuery;
    void this.graphqlVariables; void this.graphqlConnectionPayload; void this.preRequestScriptJs; void this.testScriptJs;
    void this.requestNotes; void this.url; void this.requestName;
    return JSON.stringify({
      id: this.activeRequestId, requestType: this.requestType,
      requestNameAuto: this.requestNameAuto, method: this.method,
      params: this.params, pathParams: this.pathParams, reqHeaders: this.reqHeaders,
      requestVars: this.requestVars, postResponseVars: this.postResponseVars,
	      auth: this.currentAuthState(),
	      bodyType: this.bodyType, rawBodyType: this.rawBodyType,
	      bodyFilePath: this.bodyFilePath, bodyFileName: this.bodyFileName, formRows: this.formRows,
	      settings: this.currentRequestSettings(),
	      settingsOverrides: this.currentRequestSettingsOverrides(),
	      sioEvents: this.sioEvents, sioEventName: this.sioEventName,
      sioArgs: this.sioArgs, sioAck: this.sioAck,
      savedMessages: this.savedMessages,
      assertions: this.assertions,
      kafka: this.requestType === 'kafka' ? this.kafka : undefined,
      mqtt: this.requestType === 'mqtt' ? this.mqtt : undefined,
      nats: this.requestType === 'nats' ? this.nats : undefined,
      amqp: this.requestType === 'amqp' ? this.amqp : undefined,
      grpcMethod: this.grpcMethod, grpcMetadata: this.grpcMetadata,
      grpcUseReflection: this.grpcUseReflection, grpcProtoFilePath: this.grpcProtoFilePath,
      grpcProtoFileName: this.grpcProtoFileName, grpcProtoImportPaths: this.grpcProtoImportPaths,
      mcpMethod: this.mcpMethod, mcpName: this.mcpName,
      mcpArguments: this.mcpArguments, mcpProtocolVersion: this.mcpProtocolVersion,
      mcpTransport: this.mcpTransport, mcpCommand: this.mcpCommand, mcpEnv: this.mcpEnv,
      aiProvider: this.aiProvider, aiModel: this.aiModel, aiSystem: this.aiSystem, aiPrompt: this.aiPrompt,
      aiTemperature: this.aiTemperature, aiTopP: this.aiTopP, aiMaxTokens: this.aiMaxTokens, aiMaxSteps: this.aiMaxSteps, aiIdleTimeoutSec: this.aiIdleTimeoutSec,
      aiThinking: this.aiThinking, aiStream: this.aiStream, aiToolRequestIds: this.aiToolRequestIds,
      aiKurloTools: this.aiKurloTools, aiConnectionId: this.aiConnectionId,
      graphqlOperationName: this.graphqlOperationName,
      examples: this.requestExamples.map(
        example => `${example.id}:${example.name}:${example.response.statusCode}:${example.response.body.length}:${example.notes ?? ''}`,
      ),
    });
  },

  markRequestLoading(this: RequestStateHost, requestId: string, loading: boolean) {
    if (!requestId || this.inFlightRequestIds.has(requestId) === loading) return;
    const next = new Set(this.inFlightRequestIds);
    if (loading) next.add(requestId);
    else next.delete(requestId);
    this.inFlightRequestIds = next;
  },

  requestIsActive(this: RequestStateHost, requestId: string) {
    return requestId === this.activeRequestId && this.topView === 'request';
  },

  blankSavedRequest(this: RequestStateHost, collectionId = this.activeCollectionId(), requestType: RequestType = 'http'): SavedRequest {
    const resolved = collectionId || this.defaultCollectionForWorkspace()?.id || '';
    const normalizedType = this.normalizeRequestTypeValue(requestType);
    const isRealtime = normalizedType === 'ws' || normalizedType === 'socketio';
    const isGraphQL = normalizedType === 'graphql';
    const isGrpc = normalizedType === 'grpc';
    const isMcp = normalizedType === 'mcp';
    const isAi = normalizedType === 'ai';
    const bodyDefaults = newRequestBodyDefaultsFor(normalizedType);
    const settings = defaultRequestSettings();
    const id = newRequestId();
    const aiAuth = aiDefaultAuthFor();
    return { id, name: 'New Request', filesystemName: filesystemNameFromName('New Request', id), nameAuto: true, requestType: normalizedType, collectionId: resolved, collection: this.collectionNameById(resolved), folderPath: [], method: isGraphQL || isGrpc || isMcp || isAi ? 'POST' : 'GET', url: isAi ? AI_DEFAULT_PRESET.url : '', requestTab: normalizedType === 'kafka' || normalizedType === 'mqtt' || normalizedType === 'nats' || normalizedType === 'amqp' || isMcp || isGrpc || isAi ? 'body' : isRealtime ? 'body' : isGraphQL ? 'query' : 'params', params: [], pathParams: [], headers: [], auth: isAi ? { ...emptyAuthState(), ...aiAuth } : resolved ? inheritAuthState() : emptyAuthState(), bodyType: bodyDefaults.bodyType, rawBodyType: bodyDefaults.rawBodyType, bodyContent: bodyDefaults.bodyContent, bodyFilePath: bodyDefaults.bodyFilePath, bodyFileName: bodyDefaults.bodyFileName, formRows: bodyDefaults.formRows, graphqlSchema: '', preRequestScriptJs: '', testScriptJs: '', requestNotes: '', settings, settingsOverrides: {}, sioEvents: [], sioEventName: '', sioArgs: defaultSocketIOArgs(), sioAck: false, savedMessages: [], grpcMethod: '', mcpMethod: isMcp ? 'tools/list' : '', mcpName: '', mcpArguments: '', mcpProtocolVersion: '', aiProvider: isAi ? AI_DEFAULT_PRESET.provider : '', aiModel: '', aiSystem: '', aiPrompt: '', aiTemperature: '', aiTopP: '', aiMaxTokens: '', aiMaxSteps: '', aiIdleTimeoutSec: '', aiThinking: '', aiStream: true, aiToolRequestIds: [], aiKurloTools: false, aiConnectionId: '', grpcMetadata: [], grpcUseReflection: settings.grpcUseReflection, grpcProtoFilePath: '', grpcProtoFileName: '', grpcProtoImportPaths: [], ...(normalizedType === 'mqtt' ? { mqtt: newMqttConfig() } : {}) };
  },

  activeRequestDraftTarget(this: RequestStateHost, forPersistence = false) {
    const existing = this.requestsById.get(this.activeRequestId);
    const target = existing?.isDraft && !forPersistence ? this.draftTargets?.get(existing.id) : undefined;
    return target && this.collections.some(collection => collection.id === target.collectionId) ? target : undefined;
  },

  activeRequestCollectionId(this: RequestStateHost, forPersistence = false): string {
    const existing = this.requestsById.get(this.activeRequestId);
    const draftTarget = this.activeRequestDraftTarget(forPersistence);
    return draftTarget ? draftTarget.collectionId : existing?.isDraft ? '' : existing?.collectionId || this.activeCollectionId();
  },

  snapshotActiveRequest(this: RequestStateHost, options: { forPersistence?: boolean } = {}): SavedRequest {
    const existing = this.requestsById.get(this.activeRequestId);
    const draftTarget = this.activeRequestDraftTarget(options.forPersistence);
    const collectionId = this.activeRequestCollectionId(options.forPersistence);
    const normalizedType = this.normalizeRequestTypeValue(this.requestType, this.url);
    const isGraphQL = normalizedType === 'graphql';
    const isGrpc = normalizedType === 'grpc';
    const auth = this.currentAuthState();
    const id = this.activeRequestId || newRequestId();
    return {
      ...extraRequestFileFields(existing),
      id,
      name: this.snapshotRequestName(),
      filesystemName: existing?.filesystemName || filesystemNameFromName(this.snapshotRequestName(), id),
      nameAuto: this.requestNameAuto,
      requestType: normalizedType,
      isDraft: existing?.isDraft ?? false,
      collectionId,
      collection: collectionId ? this.collectionNameById(collectionId) : '',
      ...(existing?.openapi && collectionId && existing.collectionId === collectionId ? { openapi: existing.openapi } : {}),
      folderPath: [...(draftTarget?.folderPath ?? existing?.folderPath ?? [])], method: isGraphQL || isGrpc ? 'POST' : this.method, url: this.url,
      requestTab: this.requestTab, params: cloneRowsForStore(this.params), pathParams: cloneRowsForStore(this.pathParams), headers: cloneRowsForStore(this.reqHeaders),
      ...rowsIfAny('vars', this.requestVars), ...rowsIfAny('postResponseVars', requestTypeSupportsAssertions(normalizedType) ? this.postResponseVars : []),
      auth: options.forPersistence ? this.authForPersistence(auth) : auth,
      bodyType: isGraphQL ? 'graphql' : this.bodyType, rawBodyType: isGraphQL ? 'json' : this.rawBodyType, bodyContent: isGraphQL ? this.graphQLBodyContentForStore() : this.bodyContent,
      ...(normalizedType === 'http' && this.activeBodyVariant ? { activeBodyVariant: this.activeBodyVariant, bodyVariants: this.bodyVariants } : {}),
      bodyFilePath: this.bodyFilePath, bodyFileName: this.bodyFileName,
      formRows: cloneRowsForStore(this.formRows), graphqlSchema: isGraphQL ? this.graphqlSchema : '',
      preRequestScriptJs: this.preRequestScriptJs, testScriptJs: this.testScriptJs,
      requestNotes: this.requestNotes,
      ...(this.requestExamplesLoaded
        ? { examples: examplesForSnapshot(this) }
        : existing?.exampleCount ? { exampleCount: existing.exampleCount } : {}),
      settings: this.currentRequestSettings(),
      settingsOverrides: this.currentRequestSettingsOverrides(),
      sioEvents: cloneRowsForStore(this.sioEvents),
      sioEventName: this.sioEventName,
      sioArgs: this.sioArgs.map(a => ({ ...a })),
      sioAck: this.sioAck,
      ...(requestTypeSupportsSavedMessages(normalizedType) && this.savedMessages.length ? { savedMessages: cloneSavedMessages(this.savedMessages) } : {}),
      ...(requestTypeSupportsAssertions(normalizedType) && assertionsForStore(this.assertions).length ? { assertions: assertionsForStore(this.assertions) } : {}),
      ...(normalizedType === 'kafka' ? { kafka: kafkaConfig(this.kafka) } : {}),
      ...(normalizedType === 'mqtt' ? { mqtt: mqttConfig(this.mqtt) } : {}),
      ...(normalizedType === 'nats' ? { nats: natsConfig(this.nats) } : {}),
      ...(normalizedType === 'amqp' ? { amqp: amqpConfig(this.amqp) } : {}),
      grpcMethod: this.grpcMethod,
      mcpMethod: this.mcpMethod,
      mcpName: this.mcpName,
      mcpArguments: this.mcpArguments,
      mcpProtocolVersion: this.mcpProtocolVersion,
      ...(normalizedType === 'mcp' && this.mcpTransport === 'stdio' ? { mcpTransport: this.mcpTransport } : {}),
      ...(normalizedType === 'mcp' && this.mcpCommand ? { mcpCommand: this.mcpCommand } : {}),
      ...(normalizedType === 'mcp' && cloneRowsForStore(this.mcpEnv).length ? { mcpEnv: cloneRowsForStore(this.mcpEnv) } : {}),
      aiProvider: this.aiProvider,
      aiModel: this.aiModel,
      aiSystem: this.aiSystem,
      aiPrompt: this.aiPrompt,
      aiTemperature: this.aiTemperature,
      aiTopP: this.aiTopP,
      aiMaxTokens: this.aiMaxTokens,
      aiMaxSteps: this.aiMaxSteps,
      aiIdleTimeoutSec: this.aiIdleTimeoutSec,
      aiThinking: this.aiThinking,
      aiStream: this.aiStream,
      aiToolRequestIds: [...(this.aiToolRequestIds ?? [])],
      aiKurloTools: this.aiKurloTools,
      aiConnectionId: this.aiConnectionId,
      grpcMetadata: cloneRowsForStore(this.grpcMetadata),
      grpcUseReflection: this.grpcUseReflection,
      grpcProtoFilePath: this.grpcProtoFilePath,
      grpcProtoFileName: this.grpcProtoFileName,
      grpcProtoImportPaths: [...this.grpcProtoImportPaths],
    };
  },

  currentRequestName(this: RequestStateHost) {
    if (!this.requestNameAuto) return this.requestName.trim() || 'New Request';
    return 'New Request';
  },

  snapshotRequestName(this: RequestStateHost) {
    if (!this.requestNameAuto) return this.requestName.trim() || 'New Request';
    return 'New Request';
  },

  requestHasContent(this: RequestStateHost, req: SavedRequest) {
    const hasName = req.name && req.name !== 'New Request';
    const hasUrl = req.url.trim();
    const requestType = this.normalizeRequestTypeValue(req.requestType, req.url);
    const hasBodyContent = req.activeBodyVariant || req.bodyContent.trim() || req.bodyFilePath || req.bodyFileName || req.formRows.some(rowHasContent);
    const hasSharedContent =
      req.params.some(rowHasContent) || (req.pathParams ?? []).some(r => r.value.trim()) || req.headers.some(rowHasContent) ||
      (req.vars ?? []).some(rowHasContent) || (req.postResponseVars ?? []).some(rowHasContent) ||
      this.authStateHasData(req.auth, req.auth.type) || req.preRequestScriptJs?.trim() || req.testScriptJs?.trim() ||
      req.requestNotes.trim() || Boolean(req.assertions?.some(row => row.target.trim()));
    const hasSavedMessages = Boolean(req.savedMessages?.length);
    if (requestType === 'mqtt') return Boolean(hasName || hasUrl || hasBodyContent || hasSharedContent || !mqttConfigIsDefault(mqttConfig(req.mqtt)));
    if (requestType === 'kafka') return Boolean(hasName || hasUrl || hasBodyContent || hasSharedContent || JSON.stringify(kafkaConfig(req.kafka)) !== JSON.stringify(kafkaConfig()));
    if (requestType === 'nats') return Boolean(hasName || hasUrl || hasBodyContent || hasSharedContent || JSON.stringify(natsConfig(req.nats)) !== JSON.stringify(natsConfig()));
    if (requestType === 'amqp') return Boolean(hasName || hasUrl || hasBodyContent || hasSharedContent || JSON.stringify(amqpConfig(req.amqp)) !== JSON.stringify(amqpConfig()));
    if (requestType === 'ws') {
      return Boolean(hasName || hasUrl || hasBodyContent || hasSharedContent || hasSavedMessages);
    }
    if (requestType === 'socketio') {
      const hasSocketIOContent =
        (req.sioEvents ?? []).some(rowHasContent) ||
        Boolean(req.sioEventName?.trim()) ||
        Boolean((req.sioArgs ?? []).some(arg => arg.content.trim())) ||
        Boolean(req.sioAck);
      return Boolean(hasName || hasUrl || hasBodyContent || hasSharedContent || hasSocketIOContent || hasSavedMessages);
    }
    if (requestType === 'mcp') {
      const hasMcpContent =
        Boolean(req.mcpName?.trim()) ||
        Boolean(req.mcpArguments?.trim()) ||
        Boolean(req.mcpMethod?.trim() && req.mcpMethod !== 'tools/list') ||
        Boolean(req.mcpCommand?.trim()) ||
        (req.mcpEnv ?? []).some(rowHasContent);
      return Boolean(hasName || hasUrl || hasSharedContent || hasMcpContent);
    }
    if (requestType === 'ai') {
      const hasAiContent =
        Boolean(req.aiPrompt?.trim()) ||
        Boolean(req.aiSystem?.trim()) ||
        Boolean(req.aiModel?.trim()) ||
        Boolean((req.aiToolRequestIds ?? []).length) ||
        Boolean(req.aiKurloTools);
      return Boolean(hasName || hasSharedContent || hasAiContent);
    }
    if (requestType === 'grpc') {
      const hasGrpcContent =
        Boolean(req.grpcMethod?.trim()) ||
        Boolean((req.grpcMetadata ?? []).some(rowHasContent)) ||
        Boolean(req.grpcProtoFilePath?.trim()) ||
        Boolean(req.grpcUseReflection === false);
      return Boolean(hasName || hasUrl || hasBodyContent || hasSharedContent || hasGrpcContent);
    }
    if (requestType === 'graphql') {
      return Boolean(hasName || hasUrl || this.graphQLPayloadHasContent(req.bodyContent) || req.graphqlSchema?.trim() || hasSharedContent);
    }
    return Boolean(
      hasName || req.method !== 'GET' || hasUrl ||
      req.bodyType !== 'none' || hasBodyContent || hasSharedContent
    );
  },

  fillRequestEditor(this: RequestStateHost, req: SavedRequest) {
    const previousRequestId = this.activeRequestId;
    if (this.httpResponseViewStates && previousRequestId && previousRequestId !== req.id) {
      const prev = this.httpResponseViewStates.get(previousRequestId) ?? defaultHttpResponseViewState();
      prev.searchOpen = Boolean(this.responseSearchOpen);
      prev.search = this.responseSearch ?? '';
      if (this.responseSearchOptions) prev.searchOptions = { ...this.responseSearchOptions };
      prev.filterOpen = Boolean(this.responseFilterOpen);
      prev.filter = this.responseFilter ?? '';
      prev.bodyPage = this.responseBodyPage;
      this.httpResponseViewStates.set(previousRequestId, prev);
    }
    this.applyingSavedRequest = true; this.activeRequestId = req.id;
    this.graphqlSchemaOperationToken += 1; this.graphqlSchemaLoading = false;
    this.grpcServiceOperationToken += 1; this.grpcServiceLoading = false;
    this.grpcServiceDefinition = { source: '', services: [], methods: [] };
    this.grpcServiceStatus = '';
    this.grpcServiceError = '';
    this.mcpCatalogOperationToken += 1; this.mcpCatalogLoading = false;
    this.mcpCatalog = null;
    this.mcpCatalogError = '';
    this.requestType = this.normalizeRequestTypeValue(req.requestType, req.url);
    this.requestNameAuto = req.nameAuto ?? (!req.name || req.name === 'New Request');
    this.requestName = this.requestNameAuto ? '' : req.name;
    this.method = this.requestType === 'graphql' || this.requestType === 'grpc' ? 'POST' : req.method;
    const editorQuery = this.requestType === 'grpc' || this.requestType === 'kafka' || this.requestType === 'mqtt' || this.requestType === 'nats' || this.requestType === 'amqp'
      ? { url: req.url, params: req.params ?? [] }
      : queryForEditor(req.url, req.params ?? []);
    this.url = editorQuery.url;
    const workspaceId = this.collections.find(collection => collection.id === req.collectionId)?.workspaceId ?? this.activeWorkspaceId;
    const section = requestSectionPreference(this.requestFiles?.root ?? '', workspaceId, req.id);
    this.requestTab = resolveFormRequestTab(this.requestType, this.method, section, req.requestTab, normalizeMcpTransport(req.mcpTransport) === 'stdio', requestConsumes(req));
    this.sioEvents = this.restoreSioEventRows(req.sioEvents ?? []);
    this.sioEventName = req.sioEventName ?? '';
    this.sioArgs = normalizeSioArgs(req.sioArgs);
    this.sioSelectedArgId = this.sioArgs[0]?.id ?? '1';
    this.sioAck = req.sioAck ?? false;
    this.savedMessages = normalizeSavedMessages(req.savedMessages, this.requestType);
    this.assertions = requestTypeSupportsAssertions(this.requestType) ? normalizeAssertions(req.assertions) : [];
    this.kafka = kafkaConfig(req.kafka);
    this.mqtt = mqttConfig(req.mqtt);
    this.nats = natsConfig(req.nats);
    this.amqp = amqpConfig(req.amqp);
    this.grpcMethod = req.grpcMethod ?? '';
    this.mcpMethod = req.mcpMethod || (this.requestType === 'mcp' ? 'tools/list' : '');
    this.mcpName = req.mcpName ?? '';
    this.mcpArguments = req.mcpArguments ?? '';
    this.mcpProtocolVersion = req.mcpProtocolVersion ?? '';
    this.mcpTransport = normalizeMcpTransport(req.mcpTransport);
    this.mcpCommand = req.mcpCommand ?? '';
    this.mcpEnv = restoreRows(req.mcpEnv ?? []);
    this.aiProvider = req.aiProvider || (this.requestType === 'ai' ? 'openai' : '');
    this.aiModel = req.aiModel ?? '';
    this.aiSystem = req.aiSystem ?? '';
    this.aiPrompt = req.aiPrompt ?? '';
    this.aiTemperature = req.aiTemperature ?? '';
    this.aiTopP = req.aiTopP ?? '';
    this.aiMaxTokens = req.aiMaxTokens ?? '';
    this.aiMaxSteps = req.aiMaxSteps ?? '';
    this.aiIdleTimeoutSec = req.aiIdleTimeoutSec ?? '';
    this.aiThinking = req.aiThinking ?? '';
    this.aiStream = req.aiStream ?? true;
    this.aiToolRequestIds = [...(req.aiToolRequestIds ?? [])];
    this.aiKurloTools = req.aiKurloTools ?? false;
    this.aiConnectionId = req.aiConnectionId ?? '';
    this.grpcMetadata = restoreRows(req.grpcMetadata ?? []);
    this.grpcUseReflection = req.settings.grpcUseReflection ?? req.grpcUseReflection ?? true;
    this.grpcProtoFilePath = req.grpcProtoFilePath ?? '';
    this.grpcProtoFileName = req.grpcProtoFileName ?? '';
    this.grpcProtoImportPaths = [...(req.grpcProtoImportPaths ?? [])];
    this.params = restoreRows(editorQuery.params); this.pathParams = pathParamsFromUrl(req.url, restoreRows(req.pathParams)); this.reqHeaders = restoreRows(req.headers); this.formRows = restoreRows(req.formRows);
    this.requestVars = restoreRows(req.vars ?? []); this.postResponseVars = restoreRows(req.postResponseVars ?? []);
    this.authType = req.auth.type; this.bearerToken = req.auth.bearerToken; this.basicUser = req.auth.basicUser; this.basicPass = req.auth.basicPass;
    this.apiKeyName = req.auth.apiKeyName; this.apiKeyValue = req.auth.apiKeyValue; this.apiKeyIn = req.auth.apiKeyIn;
    this.oauth2TokenURL = req.auth.oauth2TokenURL; this.oauth2ClientID = req.auth.oauth2ClientID; this.oauth2Secret = req.auth.oauth2Secret;
    this.oauth2ProfileId = req.auth.oauth2ProfileId ?? '';
    this.oauth2Scope = req.auth.oauth2Scope; this.oauth2Token = req.auth.oauth2Token;
    this.oauth2GrantType = req.auth.oauth2GrantType ?? 'client_credentials'; this.oauth2AuthURL = req.auth.oauth2AuthURL ?? '';
    this.oauth2DeviceAuthURL = req.auth.oauth2DeviceAuthURL ?? ''; this.oauth2Audience = req.auth.oauth2Audience ?? '';
    this.oauth2RefreshToken = req.auth.oauth2RefreshToken ?? ''; this.oauth2TokenExpiry = req.auth.oauth2TokenExpiry ?? 0; this.oauth2UsePKCE = req.auth.oauth2UsePKCE ?? true;
    this.oauth2Username = req.auth.oauth2Username ?? ''; this.oauth2Password = req.auth.oauth2Password ?? '';
    this.oauth2ClientAuth = req.auth.oauth2ClientAuth ?? 'basic';
    this.oauth2AssertionAlgorithm = req.auth.oauth2AssertionAlgorithm ?? ''; this.oauth2AssertionPrivateKey = req.auth.oauth2AssertionPrivateKey ?? '';
    this.oauth2AssertionKeyID = req.auth.oauth2AssertionKeyID ?? ''; this.oauth2AssertionAudience = req.auth.oauth2AssertionAudience ?? '';
    this.awsAccessKey = req.auth.awsAccessKey; this.awsSecretKey = req.auth.awsSecretKey; this.awsSessionToken = req.auth.awsSessionToken ?? ''; this.awsRegion = req.auth.awsRegion; this.awsService = req.auth.awsService;
    this.oauth1 = oauth1FieldsFromAuth(req.auth);
    this.jwt = jwtFieldsFromAuth(req.auth);
    this.natsSeed = req.auth.natsSeed ?? ''; this.natsCredentials = req.auth.natsCredentials ?? '';
    if (this.requestType === 'grpc' && !['none', 'inherit', 'apikey', 'basic', 'bearer', 'jwt', 'oauth2'].includes(this.authType)) this.authType = 'none';
    if (this.requestType === 'grpc') this.apiKeyIn = 'header';
    if (this.requestType === 'graphql') {
      const graphql = this.graphQLPayloadFromRequest(req);
      this.bodyType = 'graphql'; this.rawBodyType = 'json'; this.bodyContent = req.bodyContent || defaultBodyContentFor('graphql');
      this.graphqlQuery = graphql.query; this.graphqlVariables = graphql.variables; this.graphqlOperationName = graphql.operationName; this.graphqlConnectionPayload = graphql.connectionPayload ?? '';
      this.graphqlSchema = req.graphqlSchema ?? '';
      this.graphqlSchemaStatus = ''; this.graphqlSchemaError = '';
    } else if (this.requestType === 'grpc') {
      this.bodyType = 'json'; this.rawBodyType = 'json'; this.bodyContent = req.bodyContent || defaultBodyContentFor('grpc');
      this.graphqlQuery = DEFAULT_GRAPHQL_QUERY; this.graphqlVariables = DEFAULT_GRAPHQL_VARIABLES;
      this.graphqlOperationName = ''; this.graphqlConnectionPayload = ''; this.graphqlSchema = '';
      this.graphqlSchemaStatus = ''; this.graphqlSchemaError = '';
    } else {
      this.bodyType = req.bodyType; this.rawBodyType = req.rawBodyType; this.bodyContent = req.bodyContent;
      this.graphqlQuery = DEFAULT_GRAPHQL_QUERY; this.graphqlVariables = DEFAULT_GRAPHQL_VARIABLES;
      this.graphqlOperationName = ''; this.graphqlConnectionPayload = ''; this.graphqlSchema = '';
      this.graphqlSchemaStatus = ''; this.graphqlSchemaError = '';
    }
    this.activeBodyVariant = req.activeBodyVariant ?? '';
    this.bodyVariants = req.bodyVariants ?? [];
    this.bodyFilePath = req.bodyFilePath; this.bodyFileName = req.bodyFileName;
    this.preRequestScriptJs = req.preRequestScriptJs ?? ''; this.testScriptJs = req.testScriptJs ?? '';
    this.requestNotes = req.requestNotes ?? '';
    const examplesPending = requestExamplesPending(req);
    this.requestExamples = examplesPending ? [] : (req.examples ?? []).map(cloneRequestExample);
    this.requestExamplesSource = !examplesPending && req.examples ? { view: this.requestExamples, source: req.examples } : null;
    this.requestExamplesLoaded = !examplesPending;
    this.selectedExampleId = this.requestExamples[0]?.id ?? '';
    if (examplesPending) void this.ensureRequestExamples([req.id]);
    this.applyRequestSettings(req.settings);
    this.requestSettingsOverrides = normalizeRequestSettingsOverrides(req.settingsOverrides, req.settings, this.collections.find(collection => collection.id === req.collectionId)?.defaults?.settings);
    this.response = this.requestType !== 'grpc' ? (this.responses.get(req.id) ?? null) : null;
    this.responseTab = this.requestType !== 'grpc' ? (this.responseTabs.get(req.id) ?? 'body') : 'body';
    if (this.httpResponseViewStates) {
      const savedView = this.httpResponseViewStates.get(req.id);
      this.responseSearchOpen = savedView?.searchOpen ?? false;
      this.responseSearch = savedView?.search ?? '';
      if (this.responseSearchOptions) {
        this.responseSearchOptions = savedView?.searchOptions
          ? { ...savedView.searchOptions }
          : { caseSensitive: false, wholeWord: false, regex: false };
      }
      this.responseFilterOpen = savedView?.filterOpen ?? false;
      this.responseFilter = savedView?.filter ?? '';
      this.responseFilterQuery = savedView?.filter ?? '';
      const restoredPage = savedView?.bodyPage ?? 0;
      if (restoredPage > 0 && this.response?.bodyPaged && this.setResponseBodyPage) {
        this.setResponseBodyPage(restoredPage);
      } else {
        this.responseBodyPage = restoredPage;
      }
    } else {
      this.responseBodyPage = 0;
    }
    this.responseSearchIndex = 0;
    this.grpcResponse = this.requestType === 'grpc' ? (this.grpcResponses.get(req.id) ?? null) : null;
    this.grpcResponseTab = this.requestType === 'grpc' ? (this.grpcResponseTabs.get(req.id) ?? 'messages') : 'messages';
    this.mcpResponse = this.requestType === 'mcp' ? this.mcpResponses.get(req.id) ?? null : null;
    this.requestError = (this.mcpResponse ? mcpFailureMessage(this.mcpResponse) : '')
      || (this.response && !this.response.statusCode ? this.response.error : '')
      || (this.grpcResponse && !this.grpcResponse.grpcCode ? this.grpcResponse.error ?? '' : '');
  },

  applySavedRequest(this: RequestStateHost, req: SavedRequest) {
    if (this.sideRequestId && this.sideRequestId === req.id && this.activeRequestId !== req.id) this.swapSideRequest();
    this.fillRequestEditor(req);
    if (req.method !== 'SSE' && this.sseSessions.has(req.id)) {
      void sseDisconnect(req.id);
    }
    if (!this.savedRequestIsWebSocket(req) && this.webSocketSessions.has(req.id)) {
      void webSocketDisconnect(req.id);
    }
    if (this.normalizeRequestTypeValue(req.requestType, req.url) !== 'socketio' && this.socketIOSessions.has(req.id)) {
      void socketIODisconnect(req.id);
    }
    queueMicrotask(() => { this.applyingSavedRequest = false; });
  },

  normalizeSavedRequestCtx(this: RequestStateHost, input: Partial<SavedRequest>): SavedRequest {
    return normalizeSavedRequest(input, this.collections, this.activeWorkspaceId);
  },
};
