import { kafkaConfig } from './kafka';
import { amqpConfig } from './amqp';
import { natsConfig } from './nats';
import { mqttConfig } from './mqtt';
import { normalizeBodyVariants } from './bodyVariants';
import { resolveFormRequestTab } from './requestTabPreferences';
import type {
    Collection,
    Environment,
    KVRow,
    Method,
    RequestHistoryEntry,
    RequestType,
    SavedRequest,
    SIOArg,
    Workspace,
    RequestSettingsOverrides,
} from './types/models';
import {
    DEFAULT_COLLECTION,
    DEFAULT_REQUEST_SETTINGS,
    DEFAULT_WORKSPACE,
    mkRow,
} from './constants';
import { emptyCollectionDefaults, normalizeCollectionDefaults, normalizeFolderDefaultsList, normalizeRequestSettingsOverrides } from './collectionDefaults';
import { normalizeRequestExamples } from './examples';
import { normalizeSavedMessages } from './savedMessages';
import { normalizeAssertions, requestTypeSupportsAssertions } from './assertions';
import { normalizeLoadTests } from './loadTests';
import { normalizeCollectionFolderPaths } from './collections';
import { normalizeCollectionEnvironmentPins } from './collectionEnvironments';
import { normalizeEnvironmentColor } from './environmentColors';
import { normalizeOpenApiSource } from './openapiSource';
import { normalizeWorkspaceApiSpecs } from './apiSpecs';
import { normalizeOAuth2Profiles } from './oauth2Profiles';
import { normalizeSecretSources } from './linkedSecrets';
import { requestBodyDefaultsFor } from './requestBodyDefaults';
import {
    asText,
    cloneRowsForStore,
    emptyAuthState,
    finiteNumber,
    newEntityId,
    newRequestId,
    normalizeBodyTypeForUi,
    normalizeRawBodyTypeForUi,
    requestTitleFrom,
    restoreRows,
    sanitizeLike,
} from './utils';

type FieldTypes = { strings?: string[]; booleans?: string[]; arrays?: string[]; objects?: string[] };

function sanitizeFields<T>(input: Partial<T> | null | undefined, fields: FieldTypes): Partial<T> {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
    const clean: Record<string, unknown> = { ...(input as Record<string, unknown>) };
    for (const key of fields.strings ?? []) {
        const value = clean[key];
        if (typeof value === 'number' || typeof value === 'boolean') clean[key] = String(value);
        else if (value !== undefined && typeof value !== 'string') delete clean[key];
    }
    for (const key of fields.booleans ?? []) {
        if (clean[key] !== undefined && typeof clean[key] !== 'boolean') delete clean[key];
    }
    for (const key of fields.arrays ?? []) {
        if (clean[key] !== undefined && !Array.isArray(clean[key])) delete clean[key];
    }
    for (const key of fields.objects ?? []) {
        const value = clean[key];
        if (value !== undefined && (!value || typeof value !== 'object' || Array.isArray(value))) delete clean[key];
    }
    return clean as Partial<T>;
}

const EMPTY_AUTH_NONE = Object.freeze(emptyAuthState());
const EMPTY_AUTH_INHERIT = Object.freeze({ ...EMPTY_AUTH_NONE, type: 'inherit' as const });
const DEFAULT_SETTINGS_FROZEN = Object.freeze({ ...DEFAULT_REQUEST_SETTINGS });
const EMPTY_SETTINGS_OVERRIDES = Object.freeze({}) as RequestSettingsOverrides;
const EMPTY_KV_ROWS = Object.freeze([]) as unknown as KVRow[];
const EMPTY_STRINGS = Object.freeze([]) as unknown as string[];
const EMPTY_SAVED_MESSAGES = Object.freeze([]) as unknown as NonNullable<SavedRequest['savedMessages']>;
const DEFAULT_SIO_ARGS_FROZEN = Object.freeze([
    Object.freeze({ id: '1', content: '', bodyType: 'json' as const, encoding: 'base64' as const }),
]) as unknown as SIOArg[];

function hasAnyKey(obj: Record<string, unknown> | undefined): boolean {
    if (!obj) return false;
    for (const _ in obj) return true;
    return false;
}

function normalizedAuthState(raw: unknown) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return EMPTY_AUTH_NONE;
    const patch = sanitizeLike(raw, EMPTY_AUTH_NONE);
    let differsFromNone = false;
    let differsFromInherit = false;
    for (const key in patch) {
        const val = (patch as Record<string, unknown>)[key];
        if (val !== (EMPTY_AUTH_NONE as Record<string, unknown>)[key]) differsFromNone = true;
        if (val !== (EMPTY_AUTH_INHERIT as Record<string, unknown>)[key]) differsFromInherit = true;
        if (differsFromNone && differsFromInherit) break;
    }
    if (!differsFromNone) return EMPTY_AUTH_NONE;
    if (!differsFromInherit && (patch as Record<string, unknown>).type === 'inherit') return EMPTY_AUTH_INHERIT;
    return { ...EMPTY_AUTH_NONE, ...patch };
}

function normalizedRequestSettings(raw: unknown, legacyGrpcUseReflection: unknown) {
    const patch = sanitizeLike(raw, DEFAULT_SETTINGS_FROZEN);
    const hasLegacy = typeof legacyGrpcUseReflection === 'boolean'
        && !Object.prototype.hasOwnProperty.call(raw ?? {}, 'grpcUseReflection');
    let differs = false;
    for (const key in patch) {
        if ((patch as Record<string, unknown>)[key] !== (DEFAULT_SETTINGS_FROZEN as Record<string, unknown>)[key]) {
            differs = true;
            break;
        }
    }
    if (!differs && (!hasLegacy || legacyGrpcUseReflection === DEFAULT_SETTINGS_FROZEN.grpcUseReflection)) {
        return DEFAULT_SETTINGS_FROZEN;
    }
    const settings = { ...DEFAULT_SETTINGS_FROZEN, ...patch };
    if (hasLegacy) settings.grpcUseReflection = legacyGrpcUseReflection;
    return settings;
}

function normalizedRows(rows: KVRow[] | undefined): KVRow[] {
    if (!rows || !rows.length) return EMPTY_KV_ROWS;
    const cloned = cloneRowsForStore(rows);
    return cloned.length ? cloned : EMPTY_KV_ROWS;
}

function normalizedStringList(values: unknown): string[] {
    if (!Array.isArray(values) || !values.length) return EMPTY_STRINGS;
    const out = values.map(asText).filter(Boolean);
    return out.length ? out : EMPTY_STRINGS;
}

function optionalRows<K extends 'vars' | 'postResponseVars'>(key: K, rows: KVRow[] | undefined): Partial<Record<K, KVRow[]>> {
    if (!rows || !rows.length) return {};
    const cleaned = cloneRowsForStore(rows);
    return cleaned.length ? { [key]: cleaned } as Partial<Record<K, KVRow[]>> : {};
}

export function normalizeMcpTransport(value: unknown): '' | 'stdio' {
    return typeof value === 'string' && value.trim().toLowerCase() === 'stdio' ? 'stdio' : '';
}

const ENTITY_STRINGS = ['id', 'name', 'filesystemName', 'description', 'workspaceId'];

const REQUEST_FIELDS: FieldTypes = {
    strings: [
        ...ENTITY_STRINGS, 'collectionId', 'collection', 'method', 'url', 'requestTab', 'requestType', 'bodyType', 'rawBodyType',
        'bodyContent', 'bodyFilePath', 'bodyFileName', 'activeBodyVariant', 'graphqlSchema',
        'preRequestScriptJs', 'testScriptJs', 'requestNotes', 'sioEventName', 'grpcMethod', 'grpcProtoFilePath',
        'grpcProtoFileName', 'mcpMethod', 'mcpName', 'mcpArguments', 'mcpProtocolVersion', 'mcpTransport', 'mcpCommand',
        'aiProvider', 'aiModel', 'aiSystem', 'aiPrompt', 'aiTemperature', 'aiTopP', 'aiMaxTokens', 'aiMaxSteps', 'aiIdleTimeoutSec', 'aiThinking', 'aiConnectionId', 'openapi',
    ],
    booleans: ['nameAuto', 'isDraft', 'sioAck', 'grpcUseReflection', 'aiStream', 'aiKurloTools'],
    arrays: ['folderPath', 'params', 'pathParams', 'vars', 'postResponseVars', 'headers', 'formRows', 'sioEvents', 'sioArgs', 'bodyVariants', 'savedMessages', 'assertions', 'grpcMetadata', 'grpcProtoImportPaths', 'aiToolRequestIds', 'examples', 'mcpEnv'],
    objects: ['auth', 'settings', 'settingsOverrides', 'kafka', 'mqtt', 'nats', 'amqp'],
};

const managedRequestFields = new Set([
    ...Object.values(REQUEST_FIELDS).flat(),
    'preRequestScript', 'testScript',
    'exampleCount', 'workspaceDiagnostics', 'isInvalid', 'isPinned', '__proto__', 'prototype', 'constructor',
]);

export function extraRequestFileFields(request?: Partial<SavedRequest>): Record<string, unknown> {
    if (!request) return {};
    let extra: Record<string, unknown> | null = null;
    for (const key in request) {
        if (!Object.prototype.hasOwnProperty.call(request, key) || managedRequestFields.has(key)) continue;
        if (!extra) extra = {};
        extra[key] = (request as Record<string, unknown>)[key];
    }
    return extra ?? {};
}

export function normalizeRequestType(input: { requestType?: string; bodyType?: string; url?: string }): RequestType {
    if (input.requestType === 'kafka') return 'kafka';
    if (input.requestType === 'mqtt') return 'mqtt';
    if (input.requestType === 'nats') return 'nats';
    if (input.requestType === 'amqp') return 'amqp';
    if (input.requestType === 'mcp') return 'mcp';
    if (input.requestType === 'ai') return 'ai';
    if (input.requestType === 'grpc') return 'grpc';
    if (input.requestType === 'socketio') return 'socketio';
    if (input.requestType === 'ws') return 'ws';
    if (input.requestType === 'graphql' || input.bodyType === 'graphql') return 'graphql';
    if (input.requestType === 'http') return 'http';
    return /^wss?:\/\//i.test(input.url || '') ? 'ws' : 'http';
}

export function normalizeSioArgs(input: Partial<SIOArg>[] | undefined): SIOArg[] {
    if (!Array.isArray(input) || !input.length) return DEFAULT_SIO_ARGS_FROZEN;
    const valid = input.filter(arg => Boolean(arg) && typeof arg === 'object' && !Array.isArray(arg));
    if (!valid.length) return DEFAULT_SIO_ARGS_FROZEN;
    const source = valid;
    const seen = new Set<string>();
    return source.map((arg, index) => {
        const fallbackId = String(index + 1);
        let id = asText(arg.id).trim() || fallbackId;
        if (seen.has(id)) {
            const base = id;
            let suffix = 2;
            while (seen.has(`${base}-${suffix}`)) suffix += 1;
            id = `${base}-${suffix}`;
        }
        seen.add(id);
        return {
            id,
            content: asText(arg.content),
            bodyType: arg.bodyType === 'binary' ? 'binary' : normalizeRawBodyTypeForUi(arg.bodyType),
            encoding: arg.encoding === 'hex' ? 'hex' : 'base64',
        };
    });
}

export function filesystemNameFromName(name: string, fallback: string): string {
    let value = String(name || fallback || '').trim();
    if (!value) value = 'item';
    value = value.replace(/\s+/g, '-').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-').replace(/^[._-]+|[._-]+$/g, '');
    if (!value) value = 'item';
    if (value.length > 80) value = value.slice(0, 80).replace(/[._-]+$/g, '');
    return value || 'item';
}

export function makeWorkspace(name = DEFAULT_WORKSPACE): Workspace {
    const id = newEntityId('workspace');
    return {
        id,
        name,
        filesystemName: filesystemNameFromName(name, id),
        description: '',
    };
}

export function makeCollection(workspaceId: string, name = DEFAULT_COLLECTION): Collection {
    const id = newEntityId('collection');
    return {
        id,
        workspaceId,
        name,
        filesystemName: filesystemNameFromName(name, id),
        description: '',
        collapsed: false,
        folderPaths: [],
        defaults: emptyCollectionDefaults(),
    };
}

export function makeEnvironment(workspaceId: string, name = 'Local'): Environment {
    const id = newEntityId('environment');
    return {id, workspaceId, name, filesystemName: filesystemNameFromName(name, id), values: [mkRow()]};
}

export function normalizeWorkspace(raw: Partial<Workspace>): Workspace {
    const input = sanitizeFields(raw, { strings: ENTITY_STRINGS });
    const id = input.id || newEntityId('workspace');
    const name = input.name || DEFAULT_WORKSPACE;
    const apiSpecs = normalizeWorkspaceApiSpecs(raw.apiSpecs);
    const oauth2Profiles = normalizeOAuth2Profiles(raw.oauth2Profiles);
    return {
        id,
        name,
        filesystemName: filesystemNameFromName(input.filesystemName || name, id),
        description: input.description || '',
        ...(apiSpecs ? { apiSpecs } : {}),
        ...(oauth2Profiles.length ? { oauth2Profiles } : {}),
        ...(typeof raw.readmeIssue === 'string' && raw.readmeIssue ? { readmeIssue: raw.readmeIssue } : {}),
    };
}

export function normalizeCollection(raw: Partial<Collection>, workspaceId: string): Collection {
    const input = sanitizeFields(raw, { strings: ENTITY_STRINGS, booleans: ['collapsed'], arrays: ['folderPaths', 'loadTests', 'folderDefaults', 'specs'], objects: ['defaults', 'openapi'] });
    const id = input.id || newEntityId('collection');
    const name = input.name || DEFAULT_COLLECTION;
    const loadTests = normalizeLoadTests(input.loadTests);
    const folderDefaults = normalizeFolderDefaultsList(input.folderDefaults);
    const openapi = normalizeOpenApiSource(input.openapi);
    const specs = normalizedStringList(input.specs);
    return {
        id,
        workspaceId: input.workspaceId || workspaceId,
        name,
        filesystemName: filesystemNameFromName(input.filesystemName || name, id),
        description: input.description || '',
        collapsed: input.collapsed ?? false,
        folderPaths: normalizeCollectionFolderPaths(input.folderPaths),
        defaults: normalizeCollectionDefaults(input.defaults),
        ...(folderDefaults.length ? { folderDefaults } : {}),
        ...normalizeCollectionEnvironmentPins(input),
        ...(loadTests ? { loadTests } : {}),
        ...(openapi ? { openapi } : {}),
        ...(specs.length ? { specs } : {}),
    };
}

export function normalizeEnvironment(raw: Partial<Environment>, workspaceId: string): Environment {
    const input = sanitizeFields(raw, { strings: [...ENTITY_STRINGS, 'parentId'], booleans: ['protected', 'sandbox', 'confirmSend'], arrays: ['values', 'secretSources'] });
    const secretSources = normalizeSecretSources(input.secretSources);
    const id = input.id || newEntityId('environment');
    const parentId = input.parentId?.trim() ?? '';
    const color = normalizeEnvironmentColor(input.color);
    const name = input.name || 'Local';
    return {
        id,
        workspaceId: input.workspaceId || workspaceId,
        name,
        filesystemName: filesystemNameFromName(input.filesystemName || name, id),
        values: restoreRows(input.values),
        ...(input.protected ? { protected: true } : {}),
        ...(input.sandbox ? { sandbox: true } : {}),
        ...(input.confirmSend ? { confirmSend: true } : {}),
        ...(parentId && parentId !== id ? { parentId } : {}),
        ...(color ? { color } : {}),
        ...(secretSources.length ? { secretSources } : {}),
    };
}

export function normalizeSavedRequest(
    raw: Partial<SavedRequest>,
    collections: Collection[],
    defaultWorkspaceId: string,
    collectionsById?: Map<string, Collection>,
): SavedRequest {
    const input = sanitizeFields(raw, REQUEST_FIELDS);
    const isDraft = input.isDraft ?? false;
    const matchedCollection = isDraft
        ? undefined
        : (input.collectionId ? (collectionsById?.get(input.collectionId) ?? collections.find(c => c.id === input.collectionId)) : undefined)
            ?? (input.collection ? collections.find(c => c.name === input.collection) : undefined)
            ?? collections.find(c => c.workspaceId === defaultWorkspaceId)
            ?? collections[0];
    const collectionId = isDraft ? '' : input.collectionId || matchedCollection?.id || '';
    const collectionByResolvedId = isDraft ? undefined : (matchedCollection?.id === collectionId ? matchedCollection : (collectionsById?.get(collectionId) ?? collections.find(c => c.id === collectionId)));
    const collectionName = collectionByResolvedId?.name || DEFAULT_COLLECTION;
    const normalizedRequestType = normalizeRequestType(input);
    const isGraphQL = normalizedRequestType === 'graphql';
    const isGrpc = normalizedRequestType === 'grpc';
    const isMcp = normalizedRequestType === 'mcp';
    const isAi = normalizedRequestType === 'ai';
    const bodyDefaults = requestBodyDefaultsFor(normalizedRequestType);
    const realtimeLabel = normalizedRequestType === 'mqtt' ? 'MQTT' : normalizedRequestType === 'nats' ? 'NATS' : normalizedRequestType === 'amqp' ? 'RabbitMQ' : normalizedRequestType === 'kafka' ? 'Kafka' : normalizedRequestType === 'ai' ? 'AI' : normalizedRequestType === 'mcp' ? 'MCP' : normalizedRequestType === 'grpc' ? 'gRPC' : normalizedRequestType === 'socketio' ? 'Socket.IO' : normalizedRequestType === 'ws' ? 'WS' : normalizedRequestType === 'graphql' ? 'GraphQL' : '';
    const normalizedName = input.name || requestTitleFrom(realtimeLabel || (input.method || 'GET'), input.url || '');
    const folderPath = normalizedStringList(input.folderPath);
    const id = input.id || newRequestId();
    const settings = normalizedRequestSettings(input.settings, input.grpcUseReflection);
    const inheritedSettings = collectionByResolvedId?.defaults?.settings;
    const rawOverrides = normalizeRequestSettingsOverrides(input.settingsOverrides as RequestSettingsOverrides | undefined, settings, inheritedSettings);
    const settingsOverrides = hasAnyKey(rawOverrides as Record<string, unknown>) ? rawOverrides : EMPTY_SETTINGS_OVERRIDES;
    const normalizedExamples = normalizeRequestExamples(input.examples, id);
    const savedMessages = input.savedMessages?.length ? normalizeSavedMessages(input.savedMessages, normalizedRequestType) : EMPTY_SAVED_MESSAGES;
    const extraFields = extraRequestFileFields(input);
    return {
        ...(hasAnyKey(extraFields) ? extraFields : {}),
        id,
        name: normalizedName,
        filesystemName: filesystemNameFromName(input.filesystemName || normalizedName, id),
        nameAuto: input.nameAuto ?? false,
        requestType: normalizedRequestType,
        ...(normalizedRequestType === 'kafka' ? { kafka: kafkaConfig(input.kafka), } : {}),
        ...(normalizedRequestType === 'nats' ? { nats: natsConfig(input.nats) } : {}),
        ...(normalizedRequestType === 'amqp' ? { amqp: amqpConfig(input.amqp) } : {}),
        ...(normalizedRequestType === 'mqtt' ? { mqtt: mqttConfig(input.mqtt) } : {}),
        isDraft,
        collectionId,
        collection: isDraft ? '' : input.collection || collectionName,
        ...(!isDraft && input.openapi?.trim() ? { openapi: input.openapi.trim() } : {}),
        folderPath,
        method: (isGraphQL || isGrpc || isAi ? 'POST' : input.method || 'GET') as Method,
        url: input.url || '',
        requestTab: resolveFormRequestTab(normalizedRequestType, input.method, input.requestTab, undefined, normalizeMcpTransport(input.mcpTransport) === 'stdio'),
        params: normalizedRows(input.params),
        pathParams: normalizedRows(input.pathParams),
        headers: normalizedRows(input.headers),
        ...optionalRows('vars', input.vars),
        ...optionalRows('postResponseVars', input.postResponseVars),
        auth: normalizedAuthState(input.auth),
        bodyType: isGraphQL || isGrpc ? bodyDefaults.bodyType : normalizeBodyTypeForUi(input.bodyType ?? bodyDefaults.bodyType),
        rawBodyType: isGraphQL || isGrpc ? bodyDefaults.rawBodyType : normalizeRawBodyTypeForUi(input.rawBodyType ?? bodyDefaults.rawBodyType),
        bodyContent: isGraphQL || isGrpc ? (input.bodyContent || bodyDefaults.bodyContent) : input.bodyContent ?? bodyDefaults.bodyContent,
        bodyFilePath: input.bodyFilePath || bodyDefaults.bodyFilePath,
        bodyFileName: input.bodyFileName || bodyDefaults.bodyFileName,
        formRows: normalizedRows(input.formRows ?? bodyDefaults.formRows),
        ...(normalizedRequestType === 'http' ? normalizeBodyVariants(input) : {}),
        graphqlSchema: input.graphqlSchema || '',
        preRequestScriptJs: input.preRequestScriptJs || '',
        testScriptJs: input.testScriptJs || '',
        requestNotes: input.requestNotes || '',
        settings,
        settingsOverrides,
        sioEvents: normalizedRows(input.sioEvents),
        sioEventName: input.sioEventName || '',
        sioArgs: normalizeSioArgs(input.sioArgs),
        sioAck: input.sioAck ?? false,
        savedMessages,
        ...(requestTypeSupportsAssertions(normalizedRequestType) && Array.isArray(input.assertions) && input.assertions.length ? { assertions: normalizeAssertions(input.assertions) } : {}),
        grpcMethod: input.grpcMethod || '',
        grpcMetadata: normalizedRows(input.grpcMetadata),
        grpcUseReflection: settings.grpcUseReflection,
        grpcProtoFilePath: input.grpcProtoFilePath || '',
        grpcProtoFileName: input.grpcProtoFileName || '',
        grpcProtoImportPaths: normalizedStringList(input.grpcProtoImportPaths),
        mcpMethod: input.mcpMethod || (isMcp ? 'tools/list' : ''),
        mcpName: input.mcpName || '',
        mcpArguments: input.mcpArguments || '',
        mcpProtocolVersion: input.mcpProtocolVersion || '',
        mcpTransport: normalizeMcpTransport(input.mcpTransport),
        mcpCommand: input.mcpCommand || '',
        mcpEnv: normalizedRows(input.mcpEnv),
        aiProvider: input.aiProvider || (isAi ? 'openai' : ''),
        aiModel: input.aiModel || '',
        aiSystem: input.aiSystem || '',
        aiPrompt: input.aiPrompt || '',
        aiTemperature: input.aiTemperature || '',
        aiTopP: input.aiTopP || '',
        aiMaxTokens: input.aiMaxTokens || '',
        aiMaxSteps: input.aiMaxSteps || '',
        aiIdleTimeoutSec: input.aiIdleTimeoutSec || '',
        aiThinking: input.aiThinking || '',
        aiStream: input.aiStream ?? true,
        aiToolRequestIds: normalizedStringList(input.aiToolRequestIds),
        aiKurloTools: input.aiKurloTools === true,
        aiConnectionId: input.aiConnectionId || '',
        ...(normalizedExamples ? { examples: normalizedExamples } : {}),
        ...(!normalizedExamples && typeof input.exampleCount === 'number' && input.exampleCount > 0 ? { exampleCount: input.exampleCount } : {}),
    };
}

export function withStoredHistoryResponses(entries: RequestHistoryEntry[], storedIds: Iterable<string>): RequestHistoryEntry[] {
    const stored = new Set(storedIds);
    return entries.map(entry => !entry.responseStored && stored.has(entry.id) ? { ...entry, responseStored: true } : entry);
}

export function normalizeHistoryEntry(
    input: Partial<RequestHistoryEntry>,
    collections: Collection[],
    defaultWorkspaceId: string,
    collectionsById?: Map<string, Collection>,
): RequestHistoryEntry | null {
    if (!input.request) return null;
    const createdAt = finiteNumber(input.createdAt, Date.now());
    return {
        id: input.id || newEntityId('history'),
        request: normalizeSavedRequest(input.request, collections, defaultWorkspaceId, collectionsById),
        ...(typeof input.sourceRequestId === 'string' && input.sourceRequestId ? { sourceRequestId: input.sourceRequestId } : {}),
        statusCode: finiteNumber(input.statusCode),
        status: input.status || '',
        duration: finiteNumber(input.duration),
        createdAt,
        ...(input.responseStored === true ? { responseStored: true } : {}),
        ...(input.responseSize !== undefined ? { responseSize: finiteNumber(input.responseSize) } : {}),
        ...(typeof input.responseContentType === 'string' && input.responseContentType ? { responseContentType: input.responseContentType } : {}),
        ...(input.responseTruncated === true ? { responseTruncated: true } : {}),
    };
}
