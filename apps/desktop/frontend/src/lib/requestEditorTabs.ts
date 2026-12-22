import type { RequestSection } from './stores/requestFiles.svelte';
import type { RequestType } from './types/models';

export type RequestTabBadgeKind = 'default' | 'on';

export type RequestTabItem = {
  id: RequestSection;
  label: string;
  short?: string;
  badge?: string;
  badgeKind?: RequestTabBadgeKind;
};

export type RequestTabsInput = {
  requestType: RequestType;
  method: string;
  payloadHasContent: boolean;
  payloadFormat: string;
  paramsCount: number;
  authConfigured: boolean;
  headerCount: number;
  metadataCount: number;
  varCount: number;
  scriptLineCount: number;
  assertionCount: number;
  exampleCount: number;
  eventCount: number;
  topicCount: number;
  toolCount: number;
  grpcMethodSelected: boolean;
  willEnabled: boolean;
  consuming: boolean;
  mcpStdio?: boolean;
  environmentCount?: number;
  propertyCount?: number;
};

export const PAYLOAD_TAB_IDS: RequestSection[] = ['body', 'query'];

export const PROTOCOL_TAB_IDS: RequestSection[] = ['events', 'schema', 'service', 'tools', 'properties', 'will'];

export const REQUEST_TAB_ORDER: RequestSection[] = [
  'docs',
  ...PAYLOAD_TAB_IDS,
  ...PROTOCOL_TAB_IDS,
  'params',
  'auth',
  'headers',
  'metadata',
  'environment',
  'vars',
  'scripts',
  'examples',
  'file',
  'settings',
];

export const HTTP_TAB_ORDER: RequestSection[] = ['docs', 'params', 'auth', 'headers', 'vars', 'body', 'scripts', 'examples', 'file', 'settings'];

export function usesHttpTabOrder(requestType: RequestType): boolean {
  return requestType === 'http';
}

function count(value: number): string | undefined {
  return value > 0 ? String(value) : undefined;
}

function on(active: boolean, label = 'On'): Pick<RequestTabItem, 'badge' | 'badgeKind'> {
  return active ? { badge: label, badgeKind: 'on' } : {};
}

export function payloadBadgeLabel(format: string): string {
  return format.trim() || 'On';
}

export function payloadTabLabel(requestType: RequestType, consuming: boolean): string {
  if (requestType === 'graphql') return 'Query';
  if (requestType === 'mcp') return 'Arguments';
  if (requestType === 'ai') return 'Prompt';
  if (requestType === 'kafka' && consuming) return 'Topics';
  if (requestType === 'nats' && consuming) return 'Subjects';
  if (requestType === 'amqp' && consuming) return 'Source';
  if (requestType === 'http') return 'Body';
  return 'Message';
}

export function buildRequestTabs(input: RequestTabsInput): RequestTabItem[] {
  const { requestType } = input;
  const payloadId: RequestSection = requestType === 'graphql' ? 'query' : 'body';
  const payload: RequestTabItem = {
    id: payloadId,
    label: payloadTabLabel(requestType, input.consuming),
    ...on(input.payloadHasContent && !((requestType === 'kafka' || requestType === 'nats' || requestType === 'amqp') && input.consuming), payloadBadgeLabel(input.payloadFormat)),
  };
  const scriptsBadge = input.scriptLineCount > 0
    ? `${input.scriptLineCount} lines`
    : input.assertionCount > 0 ? `${input.assertionCount} ${input.assertionCount === 1 ? 'assertion' : 'assertions'}` : '';
  const tabs: Partial<Record<RequestSection, RequestTabItem>> = {
    docs: { id: 'docs', label: 'Docs' },
    [payloadId]: payload,
    params: { id: 'params', label: 'Params', badge: count(input.paramsCount) },
    auth: { id: 'auth', label: 'Authorization', short: 'Auth', ...on(input.authConfigured) },
    headers: { id: 'headers', label: 'Headers', badge: count(input.headerCount) },
    metadata: { id: 'metadata', label: 'Metadata', badge: count(input.metadataCount) },
    environment: { id: 'environment', label: 'Environment', short: 'Env', badge: count(input.environmentCount ?? 0) },
    vars: { id: 'vars', label: 'Vars', badge: count(input.varCount) },
    scripts: { id: 'scripts', label: 'Scripts', ...on(Boolean(scriptsBadge), scriptsBadge) },
    examples: { id: 'examples', label: 'Examples', badge: count(input.exampleCount) },
    events: { id: 'events', label: requestType === 'mqtt' ? 'Topics' : 'Events', badge: count(requestType === 'mqtt' ? input.topicCount : input.eventCount) },
    schema: { id: 'schema', label: 'Schema' },
    service: { id: 'service', label: 'Service definition', ...on(input.grpcMethodSelected) },
    tools: { id: 'tools', label: 'Tools', badge: count(input.toolCount) },
    properties: { id: 'properties', label: 'Properties', badge: count(requestType === 'amqp' ? input.propertyCount ?? 0 : 0) },
    will: { id: 'will', label: 'Last Will', ...on(input.willEnabled) },
    file: { id: 'file', label: 'File' },
    settings: { id: 'settings', label: 'Settings' },
  };
  const order = usesHttpTabOrder(requestType) ? HTTP_TAB_ORDER : REQUEST_TAB_ORDER;
  const present = requestTabIds(input);
  return order.filter(id => present.includes(id)).map(id => tabs[id]!);
}

export function requestConsumes(request: { requestType?: string; kafka?: { mode?: string }; nats?: { mode?: string }; amqp?: { mode?: string } }): boolean {
  if (request.requestType === 'nats') return request.nats?.mode === 'subscribe';
  if (request.requestType === 'amqp') return request.amqp?.mode === 'consume';
  return request.requestType === 'kafka' && request.kafka?.mode === 'consume';
}

export function requestTabIds({ requestType, method, consuming, mcpStdio = false }: Pick<RequestTabsInput, 'requestType' | 'method' | 'consuming' | 'mcpStdio'>): RequestSection[] {
  const common: RequestSection[] = ['docs', 'auth', 'vars', 'file', 'settings'];
  switch (requestType) {
    case 'graphql': return [...common, 'query', 'schema', 'headers', 'scripts', 'examples'];
    case 'mqtt': return [...common, 'body', 'events', 'properties', 'will'];
    case 'amqp': return [...common, 'body', 'scripts', ...(consuming ? [] : ['headers' as const, 'properties' as const])];
    case 'nats':
    case 'kafka': return [...common, 'body', 'scripts', ...(consuming ? [] : ['headers' as const])];
    case 'mcp': return mcpStdio
      ? [...common.filter(id => id !== 'auth'), 'body', 'environment', 'scripts', 'examples']
      : [...common, 'body', 'headers', 'scripts', 'examples'];
    case 'ai': return [...common, 'body', 'tools', 'headers', 'scripts'];
    case 'grpc': return [...common, 'body', 'service', 'metadata', 'scripts'];
    case 'socketio': return [...common, 'body', 'events', 'params', 'headers'];
    case 'ws': return [...common, 'body', 'params', 'headers'];
    default: return method === 'SSE'
      ? [...common, 'body', 'params', 'headers']
      : [...common, 'body', 'params', 'headers', 'scripts', 'examples'];
  }
}

const FORMAT_LABELS: Record<string, string> = {
  text: 'Text',
  json: 'JSON',
  xml: 'XML',
  html: 'HTML',
  base64: 'Base64',
  hex: 'Hex',
  binary: 'Binary',
  tombstone: 'Tombstone',
  avro: 'Avro',
  protobuf: 'Protobuf',
  jsonschema: 'JSON Schema',
  form: 'Form data',
  urlencoded: 'URL-encoded',
};

export function payloadFormatLabel(format: string): string {
  return FORMAT_LABELS[format] ?? '';
}
