import type { HttpRequest } from './wire';

type NatsWire = NonNullable<HttpRequest['nats']>;
const NATS_SCHEMA_KEYS = ['schemaPath', 'schemaMessage', 'replyMessage'] as const;
type NatsSchemaSelection = Record<(typeof NATS_SCHEMA_KEYS)[number], string>;
export type NatsSavedMessage = { id: string; name: string; subject: string; value: string; format: string } & Partial<NatsSchemaSelection>;
export type NatsConfig = Required<NatsWire> & { savedMessages: NatsSavedMessage[] };
type NatsInput = NatsWire & { savedMessages?: unknown };

export type NatsMessage = {
  subject: string;
  value: string | null;
  encoding?: string;
  headers: { key: string; value: string }[];
  reply?: string;
  stream?: string;
  sequence?: string;
  timestamp: string;
  size: number;
  schema?: string;
  issue?: string;
};

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

export function natsSchemaSelection(input: Partial<Record<keyof NatsSchemaSelection, unknown>> | undefined): NatsSchemaSelection {
  return Object.fromEntries(NATS_SCHEMA_KEYS.map(key => [key, text(input?.[key])])) as NatsSchemaSelection;
}

export function savedNatsSchema(input: Partial<Record<keyof NatsSchemaSelection | 'format', unknown>>): Partial<NatsSchemaSelection> {
  if (input.format !== 'protobuf') return {};
  return Object.fromEntries(Object.entries(natsSchemaSelection(input)).filter(([, value]) => value));
}

function natsSavedMessages(input: unknown): NatsSavedMessage[] {
  if (!Array.isArray(input)) return [];
  return input.filter(item => item && typeof item === 'object' && !Array.isArray(item)).map((raw, index) => {
    const item = raw as Record<string, unknown>;
    return {
      id: text(item.id) || `nats-msg-${index + 1}`,
      name: text(item.name) || `Message ${index + 1}`,
      subject: text(item.subject),
      value: text(item.value),
      format: text(item.format) || 'json',
      ...savedNatsSchema(item),
    };
  });
}

export function natsConfig(input?: NatsInput): NatsConfig {
  return {
    mode: input?.mode || 'request',
    subject: input?.subject ?? '',
    format: input?.format || 'json',
    ...natsSchemaSelection(input),
    replies: input?.replies || 'first',
    replyWaitMs: input?.replyWaitMs || '1000',
    jetstream: input?.jetstream ?? false,
    messageId: input?.messageId ?? '',
    source: input?.source || 'live',
    subjects: (Array.isArray(input?.subjects) ? input.subjects : []).filter(subject => typeof subject === 'string'),
    queueGroup: input?.queueGroup ?? '',
    stream: input?.stream ?? '',
    startFrom: input?.startFrom || 'all',
    startValue: input?.startValue ?? '',
    stopAfter: input?.stopAfter || 'records',
    stopValue: input?.stopValue ?? '100',
    stopField: input?.stopField ?? '',
    inboxPrefix: input?.inboxPrefix ?? '',
    handshakeFirst: input?.handshakeFirst ?? false,
    onMessage: input?.onMessage ?? '',
    savedMessages: natsSavedMessages(input?.savedMessages),
  };
}

export function natsReturnsMessages(config: Pick<NatsWire, 'mode' | 'replies'> | undefined): boolean {
  return config?.mode === 'subscribe' || (config?.mode !== 'publish' && config?.replies === 'all');
}
