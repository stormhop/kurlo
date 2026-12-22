import { deref, openApiOperationKey, schemaExample } from './openapi';
import type { ApiSpecKind, SavedRequest } from './types/models';
import { API_SPEC_OPERATION_METHODS } from './apiSpecs';
import { amqpConfig } from './amqp';
import { kafkaConfig } from './kafka';
import { mqttConfig } from './mqtt';
import { natsConfig } from './nats';
import { asyncApiReferenceOperations } from './asyncapi';

export const MAX_SCHEMA_ROWS = 400;
export const MAX_ENUM_VALUES = 40;
const MAX_EXAMPLE_CHARS = 20000;
const MAX_SCHEMA_DEPTH = 8;

export type SchemaRow = {
  key: string;
  depth: number;
  name: string;
  type: string;
  refName: string;
  required: boolean;
  description: string;
  constraints: string[];
  enumValues: string[];
  deprecated: boolean;
  cyclic: boolean;
};

export type RefContent = { mediaType: string; schemaName: string; rows: SchemaRow[]; example: string };
export type RefParameter = { name: string; location: string; required: boolean; deprecated: boolean; description: string; type: string; example: string; rows: SchemaRow[] };
export type RefResponse = { status: string; description: string; contents: RefContent[]; headers: RefParameter[] };
export type RefSection = { title: string; description: string; contents: RefContent[]; headers: RefParameter[] };
export type RefOperation = {
  key: string;
  method: string;
  path: string;
  summary: string;
  operationId: string;
  tags: string[];
  deprecated: boolean;
  webhook: boolean;
};
export type RefOperationDetail = RefOperation & {
  description: string;
  parameters: RefParameter[];
  requestBody: { required: boolean; description: string; contents: RefContent[] } | null;
  responses: RefResponse[];
  security: string[];
  note: string;
  sections: RefSection[];
};
export type RefTag = { name: string; description: string; operations: RefOperation[] };
export type RefSchema = { name: string; description: string; rows: SchemaRow[]; example: string };
export type ApiReferenceModel = {
  kind: ApiSpecKind;
  title: string;
  version: string;
  formatVersion: string;
  description: string;
  servers: string[];
  tags: RefTag[];
  operations: RefOperation[];
  webhooks: RefOperation[];
  schemaNames: string[];
};

type OperationSource = { method: string; path: string; pathItem: Record<string, unknown>; operation: Record<string, unknown>; webhook: boolean; detail?: (summary: RefOperation) => RefOperationDetail };
type ModelState = {
  spec: Record<string, unknown>;
  swagger: boolean;
  sources: Map<string, OperationSource>;
  details: Map<string, RefOperationDetail>;
  schemas: Map<string, RefSchema>;
  usedBy: Map<string, Set<string>> | null;
  usage: Map<string, string[]>;
};

const modelState = new WeakMap<ApiReferenceModel, ModelState>();

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function str(value: unknown) {
  return typeof value === 'string' ? value : typeof value === 'number' || typeof value === 'boolean' ? String(value) : '';
}

function arr(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function refName(ref: string) {
  const parts = ref.split('/');
  return (parts[parts.length - 1] ?? ref).replace(/~1/g, '/').replace(/~0/g, '~');
}

function isSchemaRef(ref: string) {
  return ref.startsWith('#/components/schemas/') || ref.startsWith('#/definitions/');
}

function schemaTypeLabel(schemaValue: unknown, root: unknown, depth = 0): string {
  if (depth > 4) return 'object';
  if (isRecord(schemaValue) && typeof schemaValue.$ref === 'string') return refName(schemaValue.$ref);
  const schema = deref(root, schemaValue);
  if (!isRecord(schema)) return '';
  if (Array.isArray(schema.oneOf)) return `one of ${schema.oneOf.map(item => schemaTypeLabel(item, root, depth + 1)).filter(Boolean).join(' | ')}`;
  if (Array.isArray(schema.anyOf)) return `any of ${schema.anyOf.map(item => schemaTypeLabel(item, root, depth + 1)).filter(Boolean).join(' | ')}`;
  if (Array.isArray(schema.allOf)) {
    const names = schema.allOf.map(item => schemaTypeLabel(item, root, depth + 1)).filter(Boolean);
    return names.length === 1 ? names[0] : `all of ${names.join(' & ')}`;
  }
  const types = Array.isArray(schema.type) ? schema.type.map(str).filter(Boolean) : [str(schema.type)].filter(Boolean);
  let type = types.filter(item => item !== 'null').join(' | ');
  if (!type) type = isRecord(schema.properties) ? 'object' : schema.items ? 'array' : '';
  if (type === 'array') {
    const item = schemaTypeLabel(schema.items, root, depth + 1);
    type = item ? `array of ${item}` : 'array';
  } else if (type === 'object' && !isRecord(schema.properties) && schema.additionalProperties && schema.additionalProperties !== true) {
    type = `map of ${schemaTypeLabel(schema.additionalProperties, root, depth + 1) || 'any'}`;
  }
  const format = str(schema.format);
  if (format) type = type ? `${type} · ${format}` : format;
  if (schema.nullable === true || types.includes('null')) type = `${type || 'any'} · nullable`;
  return type || 'any';
}

function constraintsOf(schema: Record<string, unknown>): string[] {
  const out: string[] = [];
  const min = schema.minimum;
  const max = schema.maximum;
  const exclusiveMin = schema.exclusiveMinimum;
  const exclusiveMax = schema.exclusiveMaximum;
  if (typeof exclusiveMin === 'number') out.push(`> ${exclusiveMin}`);
  else if (min !== undefined) out.push(`${exclusiveMin === true ? '>' : '≥'} ${str(min)}`);
  if (typeof exclusiveMax === 'number') out.push(`< ${exclusiveMax}`);
  else if (max !== undefined) out.push(`${exclusiveMax === true ? '<' : '≤'} ${str(max)}`);
  if (schema.minLength !== undefined || schema.maxLength !== undefined) out.push(`length ${str(schema.minLength) || '0'}–${str(schema.maxLength) || '∞'}`);
  if (schema.minItems !== undefined || schema.maxItems !== undefined) out.push(`items ${str(schema.minItems) || '0'}–${str(schema.maxItems) || '∞'}`);
  if (schema.uniqueItems === true) out.push('unique items');
  if (str(schema.pattern)) out.push(`pattern ${str(schema.pattern)}`);
  if (schema.multipleOf !== undefined) out.push(`multiple of ${str(schema.multipleOf)}`);
  if (schema.default !== undefined) out.push(`default ${typeof schema.default === 'object' ? JSON.stringify(schema.default) : str(schema.default)}`);
  if (schema.const !== undefined) out.push(`always ${typeof schema.const === 'object' ? JSON.stringify(schema.const) : str(schema.const)}`);
  if (schema.readOnly === true) out.push('read only');
  if (schema.writeOnly === true) out.push('write only');
  if (schema['x-proto-number'] !== undefined) out.push(`field ${str(schema['x-proto-number'])}`);
  if (str(schema['x-proto-name'])) out.push(str(schema['x-proto-name']));
  if (str(schema['x-proto-oneof'])) out.push(`one of ${str(schema['x-proto-oneof'])}`);
  if (schema['x-proto-optional'] === true) out.push('optional');
  return out;
}

function protoFields(property: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(property).filter(([key]) => key.startsWith('x-proto-')));
}

type RowState = { rows: SchemaRow[]; root: unknown; counter: number };

function pushRow(state: RowState, row: Omit<SchemaRow, 'key'>) {
  if (state.rows.length > MAX_SCHEMA_ROWS) return false;
  state.rows.push({ ...row, key: `r${state.counter++}` });
  return true;
}

function mergedAllOf(schema: Record<string, unknown>, root: unknown, seen: Set<string>): Record<string, unknown> {
  if (!Array.isArray(schema.allOf)) return schema;
  const properties: Record<string, unknown> = {};
  const required = new Set<string>(arr(schema.required).map(str));
  let description = str(schema.description);
  for (const part of schema.allOf) {
    const ref = isRecord(part) && typeof part.$ref === 'string' ? part.$ref : '';
    if (ref && seen.has(ref)) continue;
    const resolved = deref(root, part);
    if (!isRecord(resolved)) continue;
    const inner = mergedAllOf(resolved, root, ref ? new Set([...seen, ref]) : seen);
    if (isRecord(inner.properties)) Object.assign(properties, inner.properties);
    for (const name of arr(inner.required)) required.add(str(name));
    if (!description) description = str(inner.description);
  }
  if (isRecord(schema.properties)) Object.assign(properties, schema.properties);
  const { allOf: _allOf, ...rest } = schema;
  return { ...rest, type: rest.type ?? 'object', properties, required: [...required], ...(description ? { description } : {}) };
}

function walkSchema(state: RowState, schemaValue: unknown, depth: number, seen: Set<string>) {
  if (depth > MAX_SCHEMA_DEPTH || state.rows.length > MAX_SCHEMA_ROWS) return;
  const ref = isRecord(schemaValue) && typeof schemaValue.$ref === 'string' ? schemaValue.$ref : '';
  if (ref && seen.has(ref)) return;
  const nextSeen = ref ? new Set([...seen, ref]) : seen;
  let schema = deref(state.root, schemaValue);
  if (!isRecord(schema)) return;
  schema = mergedAllOf(schema, state.root, nextSeen);
  if (!isRecord(schema)) return;
  const required = new Set(arr(schema.required).map(str));
  if (isRecord(schema.properties)) {
    for (const [name, property] of Object.entries(schema.properties)) {
      addPropertyRow(state, name, property, required.has(name), depth, nextSeen);
    }
    return;
  }
  for (const key of ['oneOf', 'anyOf'] as const) {
    if (!Array.isArray(schema[key])) continue;
    schema[key].forEach((variant, index) => {
      const variantRef = isRecord(variant) && typeof variant.$ref === 'string' ? variant.$ref : '';
      const resolved = deref(state.root, variant);
      const label = variantRef ? refName(variantRef) : isRecord(resolved) && str(resolved.title) ? str(resolved.title) : `option ${index + 1}`;
      const cyclic = Boolean(variantRef && nextSeen.has(variantRef));
      if (!pushRow(state, { depth, name: key === 'oneOf' ? `one of: ${label}` : `any of: ${label}`, type: schemaTypeLabel(variant, state.root), refName: variantRef && isSchemaRef(variantRef) ? refName(variantRef) : '', required: false, description: isRecord(resolved) ? str(resolved.description) : '', constraints: [], enumValues: [], deprecated: false, cyclic })) return;
      if (!cyclic) walkSchema(state, variant, depth + 1, nextSeen);
    });
    return;
  }
  if (schema.items) {
    walkSchema(state, schema.items, depth, nextSeen);
    return;
  }
  if (isRecord(schema.additionalProperties)) {
    addPropertyRow(state, '{key}', schema.additionalProperties, false, depth, nextSeen);
  }
}

function addPropertyRow(state: RowState, name: string, property: unknown, required: boolean, depth: number, seen: Set<string>) {
  const ref = isRecord(property) && typeof property.$ref === 'string' ? property.$ref : '';
  const resolved = deref(state.root, property);
  const schema = isRecord(resolved) ? resolved : {};
  const cyclic = Boolean(ref && seen.has(ref));
  const itemsRef = isRecord(schema.items) && typeof schema.items.$ref === 'string' ? schema.items.$ref : '';
  const named = ref || itemsRef;
  if (!pushRow(state, {
    depth,
    name,
    type: schemaTypeLabel(property, state.root),
    refName: named && isSchemaRef(named) ? refName(named) : '',
    required,
    description: (isRecord(property) && 'x-proto-number' in property ? str(property.description) : '') || str(schema.description) || (isRecord(property) ? str(property.description) : ''),
    constraints: constraintsOf(ref && isRecord(property) ? { ...schema, ...protoFields(property) } : schema),
    enumValues: arr(schema.enum).map(value => typeof value === 'object' ? JSON.stringify(value) : str(value)),
    deprecated: schema.deprecated === true || (isRecord(property) && property.deprecated === true),
    cyclic: cyclic || Boolean(itemsRef && seen.has(itemsRef)),
  })) return;
  if (cyclic || (itemsRef && seen.has(itemsRef))) return;
  const nested = mergedAllOf(schema, state.root, seen);
  const hasChildren = isRecord(nested.properties) || Array.isArray(nested.oneOf) || Array.isArray(nested.anyOf) || (isRecord(nested.items) && hasStructure(deref(state.root, nested.items), state.root)) || isRecord(nested.additionalProperties);
  if (hasChildren) walkSchema(state, property, depth + 1, seen);
}

function hasStructure(value: unknown, root: unknown): boolean {
  const schema = deref(root, value);
  return isRecord(schema) && (isRecord(schema.properties) || Array.isArray(schema.allOf) || Array.isArray(schema.oneOf) || Array.isArray(schema.anyOf));
}

export function schemaRows(schemaValue: unknown, root: unknown): SchemaRow[] {
  const state: RowState = { rows: [], root, counter: 0 };
  walkSchema(state, schemaValue, 0, new Set());
  return state.rows;
}

function exampleText(value: unknown) {
  if (value === undefined) return '';
  let text: string;
  if (typeof value === 'string') text = value;
  else {
    try {
      text = JSON.stringify(value, null, 2) ?? '';
    } catch {
      return '';
    }
  }
  return text.length > MAX_EXAMPLE_CHARS ? `${text.slice(0, MAX_EXAMPLE_CHARS)}\n…` : text;
}

function mediaExample(media: Record<string, unknown>, root: unknown) {
  if (media.example !== undefined) return exampleText(media.example);
  if (isRecord(media.examples)) {
    const first = deref(root, Object.values(media.examples)[0]);
    if (isRecord(first) && first.value !== undefined) return exampleText(first.value);
  }
  return media.schema ? exampleText(schemaExample(media.schema, root)) : '';
}

function contentsOf(content: unknown, root: unknown): RefContent[] {
  if (!isRecord(content)) return [];
  return Object.entries(content).map(([mediaType, value]) => {
    const media = isRecord(value) ? value : {};
    const schemaRef = isRecord(media.schema) && typeof media.schema.$ref === 'string' ? media.schema.$ref : '';
    const itemRef = isRecord(media.schema) && isRecord(media.schema.items) && typeof media.schema.items.$ref === 'string' ? media.schema.items.$ref : '';
    return {
      mediaType,
      schemaName: schemaRef ? refName(schemaRef) : itemRef ? `array of ${refName(itemRef)}` : schemaTypeLabel(media.schema, root),
      rows: media.schema ? schemaRows(media.schema, root) : [],
      example: mediaExample(media, root),
    };
  });
}

function parameterOf(raw: Record<string, unknown>, root: unknown): RefParameter {
  const schema = raw.schema ?? (raw.type ? raw : undefined);
  const example = raw.example !== undefined ? exampleText(raw.example) : '';
  return {
    name: str(raw.name),
    location: str(raw.in),
    required: raw.required === true || str(raw.in) === 'path',
    deprecated: raw.deprecated === true,
    description: str(raw.description),
    type: schema ? schemaTypeLabel(schema, root) : isRecord(raw.content) ? Object.keys(raw.content)[0] ?? '' : '',
    example,
    rows: schema && hasStructure(schema, root) ? schemaRows(schema, root) : [],
  };
}

function directRefs(value: unknown, out: Set<string>, depth = 0) {
  if (depth > 64 || !value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const item of value) directRefs(item, out, depth + 1);
    return;
  }
  const record = value as Record<string, unknown>;
  if (typeof record.$ref === 'string') {
    if (isSchemaRef(record.$ref)) out.add(refName(record.$ref));
    else if (record.$ref.startsWith('#/')) out.add(`@${record.$ref}`);
  }
  for (const [key, child] of Object.entries(record)) {
    if (key !== '$ref') directRefs(child, out, depth + 1);
  }
}

function operationDetailOf(spec: Record<string, unknown>, summary: RefOperation, source: OperationSource, swagger: boolean): RefOperationDetail {
  const { pathItem, operation } = source;
  const params = new Map<string, Record<string, unknown>>();
  for (const raw of [...arr(pathItem.parameters), ...arr(operation.parameters)]) {
    const param = deref(spec, raw);
    if (isRecord(param)) params.set(`${str(param.in)}\u0000${str(param.name)}`, param);
  }
  let requestBody: RefOperationDetail['requestBody'] = null;
  const parameters: RefParameter[] = [];
  const consumes = [...arr(operation.consumes), ...arr(spec.consumes)].map(str).filter(Boolean);
  const formRows: Record<string, unknown> = {};
  const formRequired: string[] = [];
  for (const param of params.values()) {
    if (swagger && str(param.in) === 'body') {
      requestBody = { required: param.required === true, description: str(param.description), contents: contentsOf({ [consumes[0] ?? 'application/json']: { schema: param.schema } }, spec) };
      continue;
    }
    if (swagger && str(param.in) === 'formData') {
      formRows[str(param.name)] = { type: param.type, format: param.format, description: param.description, enum: param.enum };
      if (param.required === true) formRequired.push(str(param.name));
      continue;
    }
    parameters.push(parameterOf(param, spec));
  }
  if (swagger && Object.keys(formRows).length) {
    requestBody = { required: formRequired.length > 0, description: '', contents: contentsOf({ [consumes[0] ?? 'application/x-www-form-urlencoded']: { schema: { type: 'object', properties: formRows, required: formRequired } } }, spec) };
  }
  if (!swagger) {
    const body = deref(spec, operation.requestBody);
    if (isRecord(body)) requestBody = { required: body.required === true, description: str(body.description), contents: contentsOf(body.content, spec) };
  }
  const produces = [...arr(operation.produces), ...arr(spec.produces)].map(str).filter(Boolean);
  const responses: RefResponse[] = [];
  if (isRecord(operation.responses)) {
    for (const [status, raw] of Object.entries(operation.responses)) {
      const response = deref(spec, raw);
      if (!isRecord(response)) continue;
      const contents = swagger
        ? response.schema ? contentsOf({ [produces[0] ?? 'application/json']: { schema: response.schema, ...(isRecord(response.examples) ? { example: Object.values(response.examples)[0] } : {}) } }, spec) : []
        : contentsOf(response.content, spec);
      const headers = isRecord(response.headers)
        ? Object.entries(response.headers).map(([name, value]) => {
          const header = deref(spec, value);
          return parameterOf({ ...(isRecord(header) ? header : {}), name, in: 'header' }, spec);
        })
        : [];
      responses.push({ status, description: str(response.description), contents, headers });
    }
  }
  const security = arr(operation.security ?? spec.security).flatMap(item => isRecord(item) ? Object.keys(item) : []);
  return { ...summary, description: str(operation.description), parameters, requestBody, responses, security: [...new Set(security)], note: '', sections: [] };
}

function serversOf(spec: Record<string, unknown>): string[] {
  if (Array.isArray(spec.servers)) {
    return spec.servers.filter(isRecord).map(server => {
      let url = str(server.url);
      if (isRecord(server.variables)) {
        for (const [name, variable] of Object.entries(server.variables)) {
          if (isRecord(variable) && variable.default !== undefined) url = url.split(`{${name}}`).join(str(variable.default));
        }
      }
      return url;
    }).filter(Boolean);
  }
  const host = str(spec.host);
  if (!host) return [];
  const scheme = arr(spec.schemes).map(str)[0] || 'https';
  return [`${scheme}://${host}${str(spec.basePath)}`];
}

function groupedModel(spec: Record<string, unknown>, kind: ApiSpecKind, formatVersion: string, servers: string[], operations: RefOperation[], sources: Map<string, OperationSource>, descriptions: Map<string, string>): ApiReferenceModel {
  const info = isRecord(spec.info) ? spec.info : {};
  const groups = new Map<string, RefOperation[]>();
  for (const operation of operations) groups.set(operation.tags[0], [...(groups.get(operation.tags[0]) ?? []), operation]);
  const schemas = isRecord(spec.components) && isRecord(spec.components.schemas) ? spec.components.schemas : {};
  const model: ApiReferenceModel = {
    kind,
    title: str(info.title) || 'API',
    version: str(info.version),
    formatVersion,
    description: str(info.description),
    servers,
    tags: [...groups].map(([name, list]) => ({ name, description: descriptions.get(name) ?? '', operations: list })),
    operations,
    webhooks: [],
    schemaNames: Object.keys(schemas),
  };
  modelState.set(model, { spec, swagger: false, sources, details: new Map(), schemas: new Map(), usedBy: null, usage: new Map() });
  return model;
}

const emptyDetail = { parameters: [], requestBody: null, responses: [], security: [] };

function schemaSection(title: string, schema: unknown, mediaType: string, root: unknown, extra: Partial<RefSection> & { example?: string } = {}): RefSection {
  const [content] = contentsOf({ [mediaType]: { schema, ...(extra.example ? { example: extra.example } : {}) } }, root);
  return { title, description: extra.description ?? '', headers: extra.headers ?? [], contents: [content] };
}

export function protoMethodLabel(method: Record<string, unknown>): string {
  if (method.clientStreaming && method.serverStreaming) return 'BIDI';
  if (method.clientStreaming) return 'CLIENT';
  return method.serverStreaming ? 'SERVER' : 'UNARY';
}

const PROTO_STREAM_NOTES: Record<string, string> = {
  BIDI: 'Both sides stream messages.',
  CLIENT: 'The client streams messages, and the server answers once.',
  SERVER: 'The server streams its answer.',
};

function buildProtoReference(spec: Record<string, unknown>): ApiReferenceModel {
  const operations: RefOperation[] = [];
  const sources = new Map<string, OperationSource>();
  const descriptions = new Map<string, string>();
  for (const service of arr(spec.services).filter(isRecord)) {
    const tag = str(service.fullName);
    descriptions.set(tag, str(service.description));
    for (const method of arr(service.methods).filter(isRecord)) {
      const key = str(method.fullName);
      const label = protoMethodLabel(method);
      operations.push({ key, method: label, path: key, summary: str(method.name), operationId: '', tags: [tag], deprecated: method.deprecated === true, webhook: false });
      sources.set(key, {
        method: label, path: key, pathItem: {}, webhook: false,
        operation: { requestBody: method.input, responses: method.output },
        detail: summary => ({
          ...summary, ...emptyDetail,
          description: str(method.description),
          note: PROTO_STREAM_NOTES[label] ?? '',
          sections: [schemaSection('Request', method.input, 'message', spec), schemaSection('Response', method.output, 'message', spec)],
        }),
      });
    }
  }
  return groupedModel(spec, 'proto', str(spec.protobuf), [], operations, sources, descriptions);
}

function buildAsyncApiReference(spec: Record<string, unknown>): ApiReferenceModel {
  const { servers, operations: found } = asyncApiReferenceOperations(spec);
  const operations: RefOperation[] = [];
  const sources = new Map<string, OperationSource>();
  const descriptions = new Map<string, string>();
  for (const item of found) {
    descriptions.set(item.channel, item.channelDescription);
    operations.push({ key: item.key, method: item.sends ? 'SEND' : 'RECEIVE', path: item.address, summary: item.title, operationId: item.id, tags: [item.channel], deprecated: false, webhook: false });
    sources.set(item.key, {
      method: item.sends ? 'SEND' : 'RECEIVE', path: item.address, pathItem: {}, webhook: false,
      operation: { responses: item.messages.map(message => [message.payload, message.headers]) },
      detail: summary => ({
        ...summary, ...emptyDetail,
        description: item.description === item.title ? '' : item.description,
        note: item.note,
        sections: item.messages.map(message => ({
          title: message.title,
          description: message.description === message.title ? '' : message.description,
          contents: message.schemaText
            ? [{ mediaType: message.mediaType, schemaName: '', rows: [], example: message.schemaText }]
            : schemaSection(message.title, message.payload, message.mediaType, spec, { example: message.example }).contents,
          headers: isRecord(message.headers) && isRecord(message.headers.properties)
            ? Object.entries(message.headers.properties).map(([name, schema]) => parameterOf({ name, in: 'header', schema, description: isRecord(schema) ? schema.description : '' }, spec))
            : [],
        })),
      }),
    });
  }
  return groupedModel(spec, 'asyncapi', str(spec.asyncapi), servers, operations, sources, descriptions);
}

export function buildApiReference(specValue: unknown): ApiReferenceModel {
  const spec = isRecord(specValue) ? specValue : {};
  if (spec.protobuf) return buildProtoReference(spec);
  if (spec.asyncapi) return buildAsyncApiReference(spec);
  const swagger = Boolean(spec.swagger);
  const info = isRecord(spec.info) ? spec.info : {};
  const operations: RefOperation[] = [];
  const webhooks: RefOperation[] = [];
  const sources = new Map<string, OperationSource>();
  const add = (list: RefOperation[], path: string, rawItem: unknown, webhook: boolean) => {
    const pathItem = deref(spec, rawItem);
    if (!isRecord(pathItem)) return;
    for (const method of API_SPEC_OPERATION_METHODS) {
      const operation = deref(spec, pathItem[method]);
      if (!isRecord(operation)) continue;
      const key = webhook ? `WEBHOOK ${path}` : openApiOperationKey(method, path);
      list.push({
        key,
        method: method.toUpperCase(),
        path,
        summary: str(operation.summary),
        operationId: str(operation.operationId),
        tags: arr(operation.tags).map(str).filter(Boolean),
        deprecated: operation.deprecated === true,
        webhook,
      });
      sources.set(key, { method, path, pathItem, operation, webhook });
    }
  };
  for (const [path, rawItem] of Object.entries(isRecord(spec.paths) ? spec.paths : {})) add(operations, path, rawItem, false);
  for (const [name, rawItem] of Object.entries(isRecord(spec.webhooks) ? spec.webhooks : {})) add(webhooks, name, rawItem, true);
  const declaredTags = arr(spec.tags).filter(isRecord);
  const tagDescriptions = new Map(declaredTags.map(tag => [str(tag.name), str(tag.description)]));
  const groups = new Map<string, RefOperation[]>();
  for (const tag of declaredTags) if (str(tag.name)) groups.set(str(tag.name), []);
  for (const operation of operations) {
    const tag = operation.tags[0] || 'Other';
    if (!groups.has(tag)) groups.set(tag, []);
    groups.get(tag)!.push(operation);
  }
  const tags = [...groups.entries()].filter(([, list]) => list.length).map(([name, list]) => ({ name, description: tagDescriptions.get(name) ?? '', operations: list }));
  const schemaSource = swagger ? spec.definitions : isRecord(spec.components) ? spec.components.schemas : undefined;
  const model: ApiReferenceModel = {
    kind: 'openapi',
    title: str(info.title) || 'API',
    version: str(info.version),
    formatVersion: str(spec.openapi) || str(spec.swagger),
    description: str(info.description),
    servers: serversOf(spec),
    tags,
    operations,
    webhooks,
    schemaNames: isRecord(schemaSource) ? Object.keys(schemaSource) : [],
  };
  modelState.set(model, { spec, swagger, sources, details: new Map(), schemas: new Map(), usedBy: null, usage: new Map() });
  return model;
}

export function operationDetail(model: ApiReferenceModel, key: string): RefOperationDetail | null {
  const state = modelState.get(model);
  const summary = [...model.operations, ...model.webhooks].find(operation => operation.key === key);
  const source = state?.sources.get(key);
  if (!state || !summary || !source) return null;
  const cached = state.details.get(key);
  if (cached) return cached;
  const detail = source.detail?.(summary) ?? operationDetailOf(state.spec, summary, source, state.swagger);
  state.details.set(key, detail);
  return detail;
}

export function schemaDetail(model: ApiReferenceModel, name: string): RefSchema | null {
  const state = modelState.get(model);
  if (!state || !model.schemaNames.includes(name)) return null;
  const cached = state.schemas.get(name);
  if (cached) return cached;
  const ref = `${state.swagger ? '#/definitions/' : '#/components/schemas/'}${name.replace(/~/g, '~0').replace(/\//g, '~1')}`;
  const schema = deref(state.spec, { $ref: ref });
  const detail = {
    name,
    description: isRecord(schema) ? str(schema.description) : '',
    rows: schemaRows({ $ref: ref }, state.spec),
    example: exampleText(schemaExample({ $ref: ref }, state.spec)),
  };
  state.schemas.set(name, detail);
  return detail;
}

export function schemaUsage(model: ApiReferenceModel, name: string): string[] {
  const state = modelState.get(model);
  if (!state) return [];
  const cached = state.usage.get(name);
  if (cached) return cached;
  if (!state.usedBy) {
    const spec = state.spec;
    const schemaSource = state.swagger ? spec.definitions : isRecord(spec.components) ? spec.components.schemas : undefined;
    const usedBy = new Map<string, Set<string>>();
    const link = (from: string, refs: Set<string>) => {
      for (const target of refs) {
        if (!usedBy.has(target)) usedBy.set(target, new Set());
        usedBy.get(target)!.add(from);
      }
    };
    if (isRecord(schemaSource)) {
      for (const [schemaName, raw] of Object.entries(schemaSource)) {
        const refs = new Set<string>();
        directRefs(raw, refs);
        link(`schema:${schemaName}`, refs);
      }
    }
    for (const kind of ['parameters', 'responses', 'requestBodies', 'headers', 'pathItems']) {
      const group = state.swagger ? spec[kind] : isRecord(spec.components) ? spec.components[kind] : undefined;
      if (!isRecord(group)) continue;
      for (const [componentName, raw] of Object.entries(group)) {
        const refs = new Set<string>();
        directRefs(raw, refs);
        link(`@#/${state.swagger ? '' : 'components/'}${kind}/${componentName}`, refs);
      }
    }
    for (const [key, source] of state.sources) {
      const refs = new Set<string>();
      directRefs([source.pathItem.parameters, source.operation.parameters, source.operation.requestBody, source.operation.responses], refs);
      link(`op:${key}`, refs);
    }
    state.usedBy = usedBy;
  }
  const usedBy = state.usedBy;
  const ops = new Set<string>();
  const seen = new Set<string>([name]);
  const queue = [name];
  for (let index = 0; index < queue.length; index++) {
    for (const user of usedBy.get(queue[index]) ?? []) {
      if (user.startsWith('op:')) {
        ops.add(user.slice(3));
        continue;
      }
      const next = user.startsWith('schema:') ? user.slice(7) : user;
      if (!seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  const usage = [...model.operations, ...model.webhooks].map(operation => operation.key).filter(key => ops.has(key));
  state.usage.set(name, usage);
  return usage;
}

export function requestOperationKeys(model: ApiReferenceModel, request: SavedRequest): string[] {
  if (model.kind === 'proto') {
    const method = (request.grpcMethod ?? '').trim().replace(/^\//, '').replace(/\.([^./]+)$/, '/$1');
    return request.requestType === 'grpc' ? model.operations.filter(operation => operation.key === method).map(operation => operation.key) : [];
  }
  if (model.kind !== 'asyncapi') return request.openapi ? [request.openapi] : [];
  const { produce, consume } = requestAddresses(request);
  return model.operations.filter(operation => (operation.method === 'RECEIVE' ? produce : consume).some(address => addressMatches(operation.path, address))).map(operation => operation.key);
}

function requestAddresses(request: SavedRequest): { produce: string[]; consume: string[] } {
  const kafka = kafkaConfig(request.kafka);
  const nats = natsConfig(request.nats);
  const mqtt = mqttConfig(request.mqtt);
  const amqp = amqpConfig(request.amqp);
  if (request.requestType === 'kafka') return kafka.mode === 'consume' ? { produce: [], consume: kafka.topics.map(topic => topic.name) } : { produce: [kafka.topic], consume: [] };
  if (request.requestType === 'nats') return nats.mode === 'subscribe' ? { produce: [], consume: nats.subjects } : { produce: [nats.subject], consume: [] };
  if (request.requestType === 'mqtt') return { produce: [mqtt.topic, ...mqtt.savedMessages.map(message => message.topic)], consume: mqtt.topics.map(topic => topic.name) };
  if (request.requestType === 'amqp') {
    if (amqp.mode === 'consume') return { produce: [], consume: amqp.source === 'queue' ? [amqp.queue] : [...amqp.bindingKeys, amqp.exchange] };
    return { produce: [amqp.routingKey, amqp.exchange], consume: [] };
  }
  return { produce: [], consume: [] };
}

function addressMatches(template: string, address: string): boolean {
  if (!template || !address) return false;
  const shape = (value: string) => value.trim().replace(/\{\{[^{}]+\}\}|\{[^{}]+\}/g, '*').split(/([./])/).map(part => (part === '+' ? '*' : part)).join('');
  return shape(template) === shape(address);
}

export function referenceCoverage(model: ApiReferenceModel, requests: SavedRequest[], collectionId: string): Map<string, SavedRequest[]> {
  const coverage = new Map<string, SavedRequest[]>();
  if (model.kind !== 'openapi') {
    for (const request of requests) {
      if (request.collectionId !== collectionId) continue;
      for (const key of requestOperationKeys(model, request)) coverage.set(key, [...(coverage.get(key) ?? []), request]);
    }
    return coverage;
  }
  const keys = new Set(model.operations.map(operation => operation.key));
  for (const request of requests) {
    if (request.collectionId !== collectionId || !request.openapi || !keys.has(request.openapi)) continue;
    if (!coverage.has(request.openapi)) coverage.set(request.openapi, []);
    coverage.get(request.openapi)!.push(request);
  }
  return coverage;
}

export function filterReferenceOperations(operations: RefOperation[], query: string): RefOperation[] {
  const needle = query.trim().toLowerCase();
  if (!needle) return operations;
  return operations.filter(operation => [operation.method, operation.path, operation.summary, operation.operationId, ...operation.tags].some(value => value.toLowerCase().includes(needle)));
}

export function operationTitle(operation: RefOperation) {
  return operation.summary || operation.operationId || `${operation.method} ${operation.path}`;
}
