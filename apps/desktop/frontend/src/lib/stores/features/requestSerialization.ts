import { kafkaConfig } from '../../kafka';
import { amqpConfig } from '../../amqp';
import { natsConfig } from '../../nats';
import { mqttWire } from '../../mqttWire';
import { emptyAuthConfig, emptyHttpRequest } from '../../wire';
import { requestSpecPaths, specWireSources } from '../../apiSpecs';
import type { AiMessage, AiRequest, GrpcRequest, HttpRequest } from '../../backend';
import { aiOptionalNumber } from './ai';
import {
  collectionSecretVariableKeys,
  collectionSecretVariableValues,
  collectionVariableValues,
  requestSecretVariableKeys,
  requestSecretVariableValues,
  requestVariableValues,
  valuesWithBrunoPriority,
} from '../../collectionDefaults';
import { serializeGraphQLPayload, type GraphQLPayload } from '../../graphql';
import { stripJsonComments } from '../../jsonEditing';
import { linkedRequestsFor, scriptsRunSavedRequests, type LinkedRequestCandidate } from '../../linkedRequests';
import { resolveProxy, type ResolvedProxy } from '../../proxy';
import { additionalQueryRows, resolveQueryUrl } from '../../queryParams';
import { DEFAULT_GRPC_MESSAGE } from '../../requestBodyDefaults';
import { jwtConfigFields, oauth1ConfigFields } from '../../utils';
import { assertionsForSend, requestTypeSupportsAssertions } from '../../assertions';
import { normalizeMcpTransport } from '../../normalizers';
import type {
  Collection,
  BodyType,
  KVRow,
  ProxyConfig,
  RequestType,
  SavedRequest,
  Workspace,
} from '../../types/models';

const RAW_BODY_TYPES = ['text', 'json', 'html', 'xml'] as const;

function oauth2RequestFields(auth: SavedRequest['auth'], resolve: (value: string) => string) {
  return {
    ...(auth.type === 'oauth2' && auth.oauth2ProfileId ? { oauth2ProfileId: auth.oauth2ProfileId } : {}),
    oauth2GrantType: auth.oauth2GrantType ?? '',
    oauth2AuthURL: resolve(auth.oauth2AuthURL ?? ''),
    oauth2TokenURL: resolve(auth.oauth2TokenURL),
    oauth2ClientID: resolve(auth.oauth2ClientID),
    oauth2Secret: resolve(auth.oauth2Secret),
    oauth2Scope: resolve(auth.oauth2Scope),
    oauth2UsePKCE: auth.oauth2UsePKCE ?? false,
    oauth2RefreshToken: resolve(auth.oauth2RefreshToken ?? ''),
    ...(auth.type === 'oauth2' && {
      oauth2Audience: resolve(auth.oauth2Audience ?? ''),
      oauth2Username: resolve(auth.oauth2Username ?? ''),
      oauth2Password: resolve(auth.oauth2Password ?? ''),
      oauth2ClientAuth: auth.oauth2ClientAuth ?? '',
    }),
  };
}

function scriptFieldsForSend(req: SavedRequest): Pick<HttpRequest, 'preRequestScript' | 'testScript'> {
  return { preRequestScript: req.preRequestScriptJs ?? '', testScript: req.testScriptJs ?? '' };
}

function requestVariablesForSend(req: SavedRequest, values: Record<string, string>): Pick<HttpRequest, 'requestVariables'> {
  const requestVariables: Record<string, string> = {};
  for (const key of Object.keys(requestVariableValues(req.vars))) {
    if (Object.prototype.hasOwnProperty.call(values, key)) requestVariables[key] = values[key];
  }
  return Object.keys(requestVariables).length ? { requestVariables } : {};
}

function requestVariableFieldsForSend(req: SavedRequest, values: Record<string, string>, requestType: RequestType): Pick<HttpRequest, 'requestVariables' | 'postResponseVars'> {
  const postResponseVars = requestTypeSupportsAssertions(requestType)
    ? (req.postResponseVars ?? []).filter(row => row.enabled && row.key.trim()).map(row => ({ key: row.key.trim(), value: row.value, enabled: true, isFile: false, fileName: '', contentType: '' }))
    : [];
  return {
    ...requestVariablesForSend(req, values),
    ...(postResponseVars.length ? { postResponseVars } : {}),
  };
}

export type RunnableIteration = {
  iterationData?: Record<string, string>;
  iteration?: number;
  iterationCount?: number;
};

export type RunnableHttpOptions = RunnableIteration & {
  deferTemplates?: boolean;
  workspaceId?: string;
  globals?: Record<string, string>;
  linked?: boolean;
};

function iterationFieldsForSend(run: RunnableIteration): RunnableIteration {
  return {
    ...(run.iterationData ? { iterationData: run.iterationData } : {}),
    ...(run.iteration ? { iteration: run.iteration, iterationCount: run.iterationCount ?? 0 } : {}),
  };
}

function specFieldsForSend(host: Pick<RequestSerializationHost, 'activeWorkspaceId' | 'workspaces'>, req: SavedRequest, resolve: (value: string) => string, workspaceId = host.activeWorkspaceId): Pick<HttpRequest, 'specs'> {
  const paths = requestSpecPaths(req);
  if (!paths.length) return {};
  const specs = specWireSources(host.workspaces?.find(workspace => workspace.id === workspaceId)?.apiSpecs, paths, resolve);
  return specs ? { specs } : {};
}

export function callableFromScripts(host: Pick<RequestSerializationHost, 'collectionForRequest' | 'normalizeRequestTypeValue' | 'requestsById'>, workspaceId: string): LinkedRequestCandidate[] {
  const out: LinkedRequestCandidate[] = [];
  for (const saved of host.requestsById.values()) {
    const type = host.normalizeRequestTypeValue(saved.requestType, saved.url);
    if (saved.isDraft || saved.isInvalid || saved.method === 'SSE' || (type !== 'http' && type !== 'graphql')) continue;
    const collection = host.collectionForRequest(saved);
    if (collection?.workspaceId !== workspaceId) continue;
    out.push({ id: saved.id, path: [...saved.folderPath, saved.name].join('/'), collection: collection.name, request: saved });
  }
  return out;
}

export type RequestSerializationHost = {
  workspaces?: Workspace[];
  promptAnswers?: Record<string, string>;
  proxyConfig: ProxyConfig;
  activeWorkspaceId: string;
  activeEnvironmentValues: () => Record<string, string>;
  activeEnvironment?: { name: string };
  activeSecretEnvironmentKeys: () => string[];
  activeSecretEnvironmentValues: () => string[];
  globalVariableValues?: () => Record<string, string>;
  collectionForRequest: (req: Pick<SavedRequest, 'collectionId'>) => Collection | undefined;
  environmentValuesForRequest: (req: Pick<SavedRequest, 'collectionId' | 'vars'>, envValues?: Record<string, string>, globals?: Record<string, string>, iterationData?: Record<string, string>) => Record<string, string>;
  graphQLBodyForSend: (payload: GraphQLPayload) => string;
  graphQLPayloadFromRequest: (req: Pick<SavedRequest, 'bodyContent'>) => GraphQLPayload;
  normalizeRequestTypeValue: (value: unknown, url?: string) => RequestType;
  normalizeRequestUrlForSend: (rawUrl: string) => string;
  normalizeWebSocketUrlForSend: (rawUrl: string) => string;
  requestWithCollectionDefaults: (req: SavedRequest) => SavedRequest;
  resolveProxyFields: (overrideUrl: string) => ResolvedProxy;
  resolveRows: (rows: KVRow[], values?: Record<string, string>) => KVRow[];
  resolveTemplate: (value: string, values?: Record<string, string>) => string;
  stripBodyComments: (source: string, type: BodyType) => string;
  savedRequestToRunnableHttpRequest: (
    req: SavedRequest,
    envValues?: Record<string, string>,
    secretEnvironmentValues?: string[],
    secretEnvironmentKeys?: string[],
    requestId?: string,
    options?: RunnableHttpOptions,
  ) => HttpRequest;
  secretEnvironmentKeysForRequest: (req: Pick<SavedRequest, 'collectionId'>, secretKeys?: string[]) => string[];
  secretEnvironmentValuesForRequest: (req: Pick<SavedRequest, 'collectionId'>, secretValues?: string[]) => string[];
  requestsById: Map<string, SavedRequest>;
  savedRequestToRunnableMcpRequest: (
    req: SavedRequest,
    envValues?: Record<string, string>,
    secretEnvironmentValues?: string[],
    secretEnvironmentKeys?: string[],
    requestId?: string,
  ) => HttpRequest;
};

export const requestSerializationFeature = {
  environmentValuesForRequest(
    this: RequestSerializationHost,
    req: Pick<SavedRequest, 'collectionId' | 'vars'>,
    envValues = this.activeEnvironmentValues(),
    globals = this.globalVariableValues?.() ?? {},
    iterationData: Record<string, string> = {},
  ) {
    const values = valuesWithBrunoPriority(this.collectionForRequest(req), envValues, globals, req.vars, iterationData);
    return this.promptAnswers ? { ...values, ...this.promptAnswers } : values;
  },

  secretEnvironmentKeysForRequest(
    this: RequestSerializationHost,
    req: Pick<SavedRequest, 'collectionId' | 'vars'>,
    secretKeys = this.activeSecretEnvironmentKeys(),
  ) {
    return [...new Set([...collectionSecretVariableKeys(this.collectionForRequest(req)), ...secretKeys, ...requestSecretVariableKeys(req.vars)])];
  },

  secretEnvironmentValuesForRequest(
    this: RequestSerializationHost,
    req: Pick<SavedRequest, 'collectionId' | 'vars'>,
    secretValues = this.activeSecretEnvironmentValues(),
  ) {
    return [...new Set([...collectionSecretVariableValues(this.collectionForRequest(req)), ...secretValues, ...requestSecretVariableValues(req.vars)])];
  },

  resolveProxyFields(this: RequestSerializationHost, overrideUrl: string) {
    return resolveProxy(this.proxyConfig, overrideUrl);
  },

  savedRequestToHttpRequest(this: RequestSerializationHost, req: SavedRequest): HttpRequest {
    req = this.requestWithCollectionDefaults(req);
    const isGraphQL = this.normalizeRequestTypeValue(req.requestType, req.url) === 'graphql' || req.bodyType === 'graphql';
    const graphql = isGraphQL ? this.graphQLPayloadFromRequest(req) : null;
    const params = this.normalizeRequestTypeValue(req.requestType, req.url) === 'grpc' ? req.params : additionalQueryRows(req.url, req.params);
    let body = bodyContentForSend(this, req);
    if (graphql) {
      try { body = this.graphQLBodyForSend(graphql); }
      catch { body = serializeGraphQLPayload(graphql); }
    }
    return { ...emptyHttpRequest(), workspaceId: this.activeWorkspaceId, method: isGraphQL ? 'POST' : req.method, url: req.url, params: params.map(({ key, value, enabled }) => ({ key, value, enabled, isFile: false, fileName: '', contentType: '' })), pathParams: (req.pathParams ?? []).map(({ key, value, enabled }) => ({ key, value, enabled, isFile: false, fileName: '', contentType: '' })), headers: req.headers.map(({ key, value, enabled }) => ({ key, value, enabled, isFile: false, fileName: '', contentType: '' })), auth: { ...emptyAuthConfig(), type: req.auth.type, token: req.auth.type === 'oauth2' ? req.auth.oauth2Token : req.auth.bearerToken, username: req.auth.basicUser, password: req.auth.basicPass, keyName: req.auth.apiKeyName, keyValue: req.auth.apiKeyValue, keyIn: req.auth.apiKeyIn, oauth2GrantType: req.auth.oauth2GrantType ?? '', oauth2AuthURL: req.auth.oauth2AuthURL ?? '', oauth2TokenURL: req.auth.oauth2TokenURL, oauth2ClientID: req.auth.oauth2ClientID, oauth2Secret: req.auth.oauth2Secret, oauth2Scope: req.auth.oauth2Scope, oauth2UsePKCE: req.auth.oauth2UsePKCE ?? false, oauth2RefreshToken: req.auth.oauth2RefreshToken ?? '', awsAccessKey: req.auth.awsAccessKey, awsSecretKey: req.auth.awsSecretKey, awsSessionToken: req.auth.awsSessionToken ?? '', awsRegion: req.auth.awsRegion, awsService: req.auth.awsService }, bodyType: isGraphQL ? 'graphql' : req.bodyType, body, bodyFilePath: req.bodyFilePath, formData: req.formRows.map(({ key, value, enabled, isFile, fileName, contentType }) => ({ key, value, enabled, isFile: isFile ?? false, fileName: fileName ?? '', contentType: contentType ?? '' })), ...scriptFieldsForSend(req), name: req.name, scriptTimeoutMs: req.settings.scriptTimeoutMs, allowSendRequest: req.settings.allowSendRequest, followRedirects: req.settings.followRedirects, timeoutMs: req.settings.timeoutMs, httpVersion: req.settings.httpVersion, enableSSLVerification: req.settings.enableSSLVerification, followOriginalMethod: req.settings.followOriginalMethod, followAuthorizationHeader: req.settings.followAuthorizationHeader, removeRefererHeader: req.settings.removeRefererHeader, encodeUrlAutomatically: req.settings.encodeUrlAutomatically, disableCookieJar: req.settings.disableCookieJar, maxRedirects: req.settings.maxRedirects, ...this.resolveProxyFields(req.settings.proxyUrl ?? ''), clientCertPath: req.settings.clientCertPath ?? '', clientKeyPath: req.settings.clientKeyPath ?? '', clientKeyPassword: req.settings.clientKeyPassword ?? '', browserEmulation: req.settings.browserEmulation, browserOrigin: req.settings.browserOrigin, browserWithCredentials: req.settings.browserWithCredentials, browserEnforceCORS: req.settings.browserEnforceCORS, browserEnforceCSP: req.settings.browserEnforceCSP, browserCSP: req.settings.browserCSP, wsHandshakeTimeoutMs: req.settings.wsHandshakeTimeoutMs, wsReconnectAttempts: req.settings.wsReconnectAttempts, wsReconnectIntervalMs: req.settings.wsReconnectIntervalMs, wsMaxMessageSizeMb: req.settings.wsMaxMessageSizeMb, wsKeepAliveIntervalMs: req.settings.wsKeepAliveIntervalMs, sseDisableReconnect: req.settings.sseDisableReconnect, sseReconnectIntervalMs: req.settings.sseReconnectIntervalMs };
  },

  savedRequestToRunnableHttpRequest(
    this: RequestSerializationHost,
    req: SavedRequest,
    envValues = this.activeEnvironmentValues(),
    secretEnvironmentValues = this.activeSecretEnvironmentValues(),
    secretEnvironmentKeys = this.activeSecretEnvironmentKeys(),
    requestId = req.id,
    options: RunnableHttpOptions = {},
  ): HttpRequest {
    const scriptEnvironment = { ...envValues };
    const scriptVariables = { ...(options.globals ?? this.globalVariableValues?.() ?? {}) };
    const callEnvironment = envValues;
    const callSecrets = secretEnvironmentValues;
    const callSecretKeys = secretEnvironmentKeys;
    req = this.requestWithCollectionDefaults(req);
    const linked = options.deferTemplates && !options.linked && req.settings.allowSendRequest
      ? linkedRequestsFor(req, () => callableFromScripts(this, options.workspaceId ?? this.activeWorkspaceId), saved => this.requestWithCollectionDefaults(saved))
      : [];
    envValues = this.environmentValuesForRequest(req, envValues, options.globals, options.iterationData);
    secretEnvironmentValues = this.secretEnvironmentValuesForRequest(req, secretEnvironmentValues);
    secretEnvironmentKeys = this.secretEnvironmentKeysForRequest(req, secretEnvironmentKeys);
    const defer = options.deferTemplates === true;
    const resolveValue = (value: string) => (defer ? value : this.resolveTemplate(value, envValues));
    const resolveRows = (rows: KVRow[]) => (defer ? rows : this.resolveRows(rows, envValues));
    const isGraphQL = this.normalizeRequestTypeValue(req.requestType, req.url) === 'graphql' || req.bodyType === 'graphql';
    const rawBody = req.requestType === 'kafka' || req.requestType === 'mqtt' || req.requestType === 'nats' || req.requestType === 'amqp' ? req.bodyContent : bodyContentForSend(this, req);
    const graphQLPayload = isGraphQL ? this.graphQLPayloadFromRequest(req) : null;
    const deferredGraphQL = defer && graphQLPayload
      ? { query: graphQLPayload.query, variables: stripJsonComments(graphQLPayload.variables), operationName: graphQLPayload.operationName }
      : undefined;
    const outBody = deferredGraphQL
      ? ''
      : graphQLPayload
        ? this.graphQLBodyForSend({
            query: resolveValue(graphQLPayload.query),
            variables: resolveValue(graphQLPayload.variables),
            operationName: resolveValue(graphQLPayload.operationName),
          })
        : resolveValue(rawBody);
    const outBodyType = !deferredGraphQL && (isRawBodyType(req.bodyType) || req.bodyType === 'graphql') && !outBody.trim() ? 'none' : req.bodyType;
    const normalizedRequestType = this.normalizeRequestTypeValue(req.requestType, req.url);
    const params = additionalQueryRows(req.url, req.params);
    const resolvedUrl = defer ? req.url.trim() : resolveQueryUrl(req.url.trim(), resolveValue);
    return {
      workspaceId: options.workspaceId ?? this.activeWorkspaceId,
      ...specFieldsForSend(this, req, value => this.resolveTemplate(value, envValues), options.workspaceId),
      method: normalizedRequestType === 'kafka' ? 'KAFKA' : normalizedRequestType === 'nats' ? 'NATS' : normalizedRequestType === 'amqp' ? 'AMQP' : isGraphQL ? 'POST' : req.method,
      ...(normalizedRequestType === 'kafka' ? { kafka: kafkaConfig(req.kafka) } : {}),
      ...(normalizedRequestType === 'nats' ? { nats: natsConfig(req.nats) } : {}),
      ...(normalizedRequestType === 'amqp' ? { amqp: amqpConfig(req.amqp) } : {}),
      ...(normalizedRequestType === 'kafka' && req.settings.schemaRegistryUrl?.trim() ? {
        schemaRegistry: {
          url: resolveValue(req.settings.schemaRegistryUrl.trim()),
          auth: req.settings.schemaRegistryAuth,
          user: resolveValue(req.settings.schemaRegistryUser ?? ''),
          password: resolveValue(req.settings.schemaRegistryPassword ?? ''),
        },
      } : {}),
      ...(normalizedRequestType === 'mqtt' ? { mqtt: mqttWire(req.mqtt, resolveValue) } : {}),
      url: normalizedRequestType === 'kafka' || normalizedRequestType === 'mqtt' || normalizedRequestType === 'nats' || normalizedRequestType === 'amqp' ? resolveValue(req.url.trim()) : normalizedRequestType === 'ws' || normalizedRequestType === 'socketio'
        ? this.normalizeWebSocketUrlForSend(resolvedUrl)
        : this.normalizeRequestUrlForSend(resolvedUrl),
      params: resolveRows(params).filter(r => r.enabled && r.key).map(({ key, value, enabled }) => ({ key, value, enabled, isFile: false, fileName: '', contentType: '' })),
      pathParams: resolveRows(req.pathParams ?? []).filter(r => r.enabled && r.key).map(({ key, value, enabled }) => ({ key, value, enabled, isFile: false, fileName: '', contentType: '' })),
      headers: resolveRows(req.headers).filter(r => r.enabled && r.key).map(({ key, value, enabled }) => ({ key, value, enabled, isFile: false, fileName: '', contentType: '' })),
      auth: {
        ...emptyAuthConfig(),
        type: req.auth.type,
        token: req.auth.type === 'jwt' ? '' : resolveValue(req.auth.type === 'oauth2' ? req.auth.oauth2Token : req.auth.bearerToken),
        username: resolveValue(req.auth.basicUser),
        password: resolveValue(req.auth.basicPass),
        keyName: resolveValue(req.auth.apiKeyName),
        keyValue: resolveValue(req.auth.apiKeyValue),
        keyIn: req.auth.apiKeyIn,
        ...oauth2RequestFields(req.auth, resolveValue),
        awsAccessKey: resolveValue(req.auth.awsAccessKey),
        awsSecretKey: resolveValue(req.auth.awsSecretKey),
        awsSessionToken: resolveValue(req.auth.awsSessionToken ?? ''),
        awsRegion: resolveValue(req.auth.awsRegion),
        awsService: resolveValue(req.auth.awsService),
        ...oauth1ConfigFields(req.auth, resolveValue),
        ...jwtConfigFields(req.auth, resolveValue),
        natsSeed: resolveValue(req.auth.natsSeed ?? ''),
        natsCredentials: resolveValue(req.auth.natsCredentials ?? ''),
      },
      bodyType: isGraphQL ? 'graphql' : outBodyType,
      body: outBody,
      bodyFilePath: resolveValue(req.bodyFilePath),
      formData: resolveRows(req.formRows).filter(r => r.enabled && r.key).map(({ key, value, enabled, isFile, fileName, contentType }) => ({ key, value, enabled, isFile: isFile ?? false, fileName: fileName ?? '', contentType: contentType ?? '' })),
      ...scriptFieldsForSend(req),
      ...(requestTypeSupportsAssertions(this.normalizeRequestTypeValue(req.requestType, req.url)) ? { assertions: assertionsForSend(req.assertions, resolveValue) } : {}),
      followRedirects: req.settings.followRedirects,
      timeoutMs: req.settings.timeoutMs,
      name: req.name,
      scriptTimeoutMs: req.settings.scriptTimeoutMs,
      allowSendRequest: req.settings.allowSendRequest,
      httpVersion: req.settings.httpVersion,
      enableSSLVerification: req.settings.enableSSLVerification,
      followOriginalMethod: req.settings.followOriginalMethod,
      followAuthorizationHeader: req.settings.followAuthorizationHeader,
      removeRefererHeader: req.settings.removeRefererHeader,
      encodeUrlAutomatically: req.settings.encodeUrlAutomatically,
      disableCookieJar: req.settings.disableCookieJar,
      maxRedirects: req.settings.maxRedirects,
      compressRequestBody: req.settings.compressRequestBody,
      hostOverrides: resolveValue(req.settings.hostOverrides ?? ''),
      ...this.resolveProxyFields(req.settings.proxyUrl ?? ''),
      clientCertPath: resolveValue(req.settings.clientCertPath ?? ''),
      clientKeyPath: resolveValue(req.settings.clientKeyPath ?? ''),
      clientKeyPassword: resolveValue(req.settings.clientKeyPassword ?? ''),
      browserEmulation: req.settings.browserEmulation,
      browserOrigin: req.settings.browserOrigin,
      browserWithCredentials: req.settings.browserWithCredentials,
      browserEnforceCORS: req.settings.browserEnforceCORS,
      browserEnforceCSP: req.settings.browserEnforceCSP,
      browserCSP: req.settings.browserCSP,
      wsHandshakeTimeoutMs: req.settings.wsHandshakeTimeoutMs,
      wsReconnectAttempts: req.settings.wsReconnectAttempts,
      wsReconnectIntervalMs: req.settings.wsReconnectIntervalMs,
      wsMaxMessageSizeMb: req.settings.wsMaxMessageSizeMb,
      wsKeepAliveIntervalMs: req.settings.wsKeepAliveIntervalMs,
      sseDisableReconnect: req.settings.sseDisableReconnect,
      sseReconnectIntervalMs: req.settings.sseReconnectIntervalMs,
      sioClientVersion: req.settings.sioClientVersion,
      sioPath: req.settings.sioPath,
      sioNamespace: req.settings.sioNamespace,
      sioListenEvents: (req.sioEvents ?? []).filter(r => r.enabled && r.key.trim()).map(r => r.key.trim()),
      mcpProtocolVersion: '', mcpMethod: '', mcpName: '', mcpArguments: '',
      mcpCursor: '', mcpInputResponses: '', mcpRequestState: '',
      mcpInputSchema: '', mcpOutputSchema: '',
      collectionVariables: collectionVariableValues(this.collectionForRequest(req)),
      ...requestVariableFieldsForSend(req, envValues, normalizedRequestType),
      requestId,
      secretEnvironmentKeys,
      secretEnvironmentValues,
      ...(defer ? { resolveTemplates: true, templateValues: { ...envValues }, scriptEnvironment, scriptVariables } : {}),
      ...(deferredGraphQL ? { graphql: deferredGraphQL } : {}),
      ...(graphQLPayload?.connectionPayload?.trim() ? { graphqlConnectionPayload: resolveValue(stripJsonComments(graphQLPayload.connectionPayload)) } : {}),
      ...iterationFieldsForSend(options),
      ...(options.linked || scriptsRunSavedRequests(req) ? { collectionId: req.collectionId } : {}),
      ...(linked.length ? {
        linkedRequests: linked.map(({ id, path, collection, request }) => ({
          id,
          path,
          collection,
          request: this.savedRequestToRunnableHttpRequest(request, callEnvironment, callSecrets, callSecretKeys, id, { ...options, linked: true }),
        })),
      } : {}),
    };
  },

  savedRequestToRunnableMcpRequest(
    this: RequestSerializationHost,
    req: SavedRequest,
    envValues = this.activeEnvironmentValues(),
    secretEnvironmentValues = this.activeSecretEnvironmentValues(),
    secretEnvironmentKeys = this.activeSecretEnvironmentKeys(),
    requestId = req.id,
    overrides: { method?: string; name?: string; args?: string; inputSchema?: string; outputSchema?: string; cursor?: string } = {},
  ): HttpRequest {
    const base = this.savedRequestToRunnableHttpRequest(req, envValues, secretEnvironmentValues, secretEnvironmentKeys, requestId);
    const resolved = this.requestWithCollectionDefaults(req);
    const values = this.environmentValuesForRequest(req, envValues);
    return {
      ...base,
      url: this.resolveTemplate((resolved.url ?? '').trim(), values),
      mcpProtocolVersion: resolved.mcpProtocolVersion ?? '',
      mcpMethod: overrides.method ?? resolved.mcpMethod ?? '',
      mcpName: this.resolveTemplate(overrides.name ?? resolved.mcpName ?? '', values),
      mcpArguments: this.resolveTemplate(overrides.args ?? resolved.mcpArguments ?? '', values),
      mcpCursor: overrides.cursor ?? '',
      mcpInputResponses: '',
      mcpRequestState: '',
      mcpInputSchema: overrides.inputSchema ?? '',
      mcpOutputSchema: overrides.outputSchema ?? '',
      ...(normalizeMcpTransport(resolved.mcpTransport) === 'stdio' ? {
        mcpTransport: 'stdio',
        mcpRequestId: req.id,
        mcpCommand: this.resolveTemplate((resolved.mcpCommand ?? '').trim(), values),
        mcpEnv: (resolved.mcpEnv ?? [])
          .filter(row => row.enabled && row.key.trim())
          .map(row => ({ key: row.key.trim(), value: this.resolveTemplate(row.value, values), enabled: true, isFile: false, fileName: '', contentType: '' })),
      } : {}),
    };
  },

  savedRequestToRunnableAiRequest(
    this: RequestSerializationHost,
    req: SavedRequest,
    messages: AiMessage[],
    envValues = this.activeEnvironmentValues(),
    secretEnvironmentValues = this.activeSecretEnvironmentValues(),
    secretEnvironmentKeys = this.activeSecretEnvironmentKeys(),
    requestId = req.id,
  ): AiRequest {
    const usesConnection = req.aiProvider === 'kurlo';
    const source = usesConnection ? { ...req, url: '', auth: { ...req.auth, type: 'none' as const } } : req;
    const base = this.savedRequestToRunnableHttpRequest(source, envValues, secretEnvironmentValues, secretEnvironmentKeys, requestId);
    const resolved = this.requestWithCollectionDefaults(req);
    const values = this.environmentValuesForRequest(req, envValues);
    const resolve = (value: string) => this.resolveTemplate(value, values);
    const toolServers = (resolved.aiToolRequestIds ?? [])
      .map(id => this.requestsById.get(id))
      .filter((server): server is SavedRequest => Boolean(server) && server!.requestType === 'mcp')
      .map(server => ({
        name: server.name,
        request: this.savedRequestToRunnableMcpRequest(server, envValues, secretEnvironmentValues, secretEnvironmentKeys, `${requestId}-tool-${server.id}`),
      }));
    const temperature = aiOptionalNumber(resolved.aiTemperature);
    const topP = aiOptionalNumber(resolved.aiTopP);
    return {
      http: {
        ...base,
        method: 'POST',
        url: usesConnection ? '' : resolve((resolved.url ?? '').trim()),
        auth: usesConnection ? { ...clearedAuth(base.auth), type: 'none' } : base.auth,
        bodyType: 'none',
        body: '',
        formData: [],
        bodyFilePath: '',
      },
      provider: resolved.aiProvider || 'openai',
      model: usesConnection ? '' : resolve((resolved.aiModel ?? '').trim()),
      system: resolve(resolved.aiSystem ?? ''),
      messages: messages.map(message => message.role === 'user'
        ? { ...message, blocks: message.blocks.map(block => block.type === 'text' ? { ...block, text: resolve(block.text ?? '') } : block) }
        : message),
      settings: {
        ...(temperature !== undefined ? { temperature } : {}),
        ...(topP !== undefined ? { topP } : {}),
        maxTokens: aiOptionalNumber(resolved.aiMaxTokens) ?? 0,
        stream: resolved.aiStream ?? true,
        thinking: resolved.aiProvider === 'anthropic' ? (resolved.aiThinking ?? '') : '',
        idleTimeoutSec: aiOptionalNumber(resolved.aiIdleTimeoutSec) ?? 0,
      },
      toolServers,
      maxSteps: aiOptionalNumber(resolved.aiMaxSteps) ?? 0,
      ...(usesConnection && resolved.aiConnectionId ? { connectionId: resolved.aiConnectionId } : {}),
      ...(resolved.aiKurloTools ? { kurloTools: true, kurloEnvironment: this.activeEnvironment?.name ?? '' } : {}),
    };
  },

  savedRequestToRunnableGrpcRequest(
    this: RequestSerializationHost,
    req: SavedRequest,
    envValues = this.activeEnvironmentValues(),
    secretEnvironmentValues = this.activeSecretEnvironmentValues(),
    secretEnvironmentKeys = this.activeSecretEnvironmentKeys(),
    requestId = req.id,
    globals?: Record<string, string>,
    run: RunnableIteration = {},
  ): GrpcRequest {
    const scriptEnvironment = { ...envValues };
    const scriptVariables = { ...(globals ?? this.globalVariableValues?.() ?? {}) };
    req = this.requestWithCollectionDefaults(req);
    envValues = this.environmentValuesForRequest(req, envValues, globals, run.iterationData);
    secretEnvironmentValues = this.secretEnvironmentValuesForRequest(req, secretEnvironmentValues);
    secretEnvironmentKeys = this.secretEnvironmentKeysForRequest(req, secretEnvironmentKeys);
    const auth = req.auth;
    return {
      requestId,
      workspaceId: this.activeWorkspaceId,
      ...specFieldsForSend(this, req, value => this.resolveTemplate(value, envValues)),
      target: this.resolveTemplate(req.url.trim(), envValues),
      fullMethod: this.resolveTemplate(req.grpcMethod ?? '', envValues),
      message: this.resolveTemplate(req.bodyContent || DEFAULT_GRPC_MESSAGE, envValues),
      metadata: this.resolveRows(req.grpcMetadata ?? [], envValues).filter(r => r.enabled && r.key).map(({ key, value, enabled }) => ({ key, value, enabled, isFile: false, fileName: '', contentType: '' })),
      auth: {
        ...emptyAuthConfig(),
        type: auth.type === 'inherit' ? 'none' : auth.type,
        token: this.resolveTemplate(auth.type === 'oauth2' ? auth.oauth2Token : auth.bearerToken, envValues),
        username: this.resolveTemplate(auth.basicUser, envValues),
        password: this.resolveTemplate(auth.basicPass, envValues),
        keyName: this.resolveTemplate(auth.apiKeyName, envValues),
        keyValue: this.resolveTemplate(auth.apiKeyValue, envValues),
        keyIn: 'header',
        ...oauth2RequestFields(auth, value => this.resolveTemplate(value, envValues)),
        awsAccessKey: '',
        awsSecretKey: '',
        awsRegion: '',
        awsService: '',
      },
      useReflection: req.settings.grpcUseReflection ?? req.grpcUseReflection ?? true,
      protoFilePath: this.resolveTemplate(req.grpcProtoFilePath ?? '', envValues),
      protoImportPaths: (req.grpcProtoImportPaths ?? []).map(path => this.resolveTemplate(path, envValues)).filter(Boolean),
      useTls: req.settings.grpcUseTls,
      enableSSLVerification: req.settings.enableSSLVerification,
      serverName: this.resolveTemplate(req.settings.grpcServerName, envValues),
      clientCertPath: this.resolveTemplate(req.settings.clientCertPath ?? '', envValues),
      clientKeyPath: this.resolveTemplate(req.settings.clientKeyPath ?? '', envValues),
      clientKeyPassword: this.resolveTemplate(req.settings.clientKeyPassword ?? '', envValues),
      includeDefaultValues: req.settings.grpcIncludeDefaultValues,
      maxResponseMessageSizeMb: req.settings.grpcMaxResponseMessageSizeMb,
      timeoutMs: req.settings.timeoutMs,
      name: req.name,
      scriptTimeoutMs: req.settings.scriptTimeoutMs,
      allowSendRequest: req.settings.allowSendRequest,
      ...scriptFieldsForSend(req),
      collectionVariables: collectionVariableValues(this.collectionForRequest(req)),
      scriptEnvironment,
      scriptVariables,
      secretEnvironmentKeys,
      secretEnvironmentValues,
      ...requestVariablesForSend(req, envValues),
      ...iterationFieldsForSend(run),
    };
  },

  normalizeRequestUrlForSend(rawUrl: string) {
    const v = rawUrl.trim(); if (!v || v.startsWith('{{')) return v;
    if (v.startsWith('//')) return `http:${v}`; if (!v.includes('://')) return `http://${v}`; return v;
  },

  normalizeWebSocketUrlForSend(rawUrl: string) {
    const v = rawUrl.trim(); if (!v || v.startsWith('{{')) return v;
    if (v.startsWith('//')) return `ws:${v}`;
    if (!v.includes('://')) return `ws://${v}`;
    if (/^http:\/\//i.test(v)) return v.replace(/^http/i, 'ws');
    return v;
  },
};

function isRawBodyType(type: string): type is (typeof RAW_BODY_TYPES)[number] {
  return (RAW_BODY_TYPES as readonly string[]).includes(type);
}

function bodyContentForSend(host: RequestSerializationHost, req: SavedRequest): string {
  return isRawBodyType(req.bodyType) ? host.stripBodyComments(req.bodyContent, req.bodyType) : req.bodyContent;
}

function clearedAuth<T extends object>(auth: T): T {
  return Object.fromEntries(Object.entries(auth).map(([key, value]) => [key, typeof value === 'string' ? '' : value])) as T;
}
