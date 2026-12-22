import type { HttpRequest } from './wire';

type AmqpWire = NonNullable<HttpRequest['amqp']>;
export type AmqpSavedMessage = { id: string; name: string; exchange: string; routingKey: string; value: string; format: string };
export type AmqpConfig = Required<AmqpWire> & { savedMessages: AmqpSavedMessage[] };
type AmqpInput = AmqpWire & { savedMessages?: unknown };

export type AmqpMessage = {
  exchange: string;
  routingKey: string;
  value: string | null;
  encoding?: string;
  headers: { key: string; value: string }[];
  properties: Record<string, unknown>;
  redelivered?: boolean;
  timestamp: string;
  size: number;
};

const PROPERTY_KEYS = ['contentType', 'messageId', 'correlationId', 'messageType', 'expiration', 'priority', 'appId'] as const;

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function amqpSavedMessages(input: unknown): AmqpSavedMessage[] {
  if (!Array.isArray(input)) return [];
  return input.filter(item => item && typeof item === 'object' && !Array.isArray(item)).map((raw, index) => {
    const item = raw as Record<string, unknown>;
    return {
      id: text(item.id) || `amqp-msg-${index + 1}`,
      name: text(item.name) || `Message ${index + 1}`,
      exchange: text(item.exchange),
      routingKey: text(item.routingKey),
      value: text(item.value),
      format: text(item.format) || 'json',
    };
  });
}

export function amqpConfig(input?: AmqpInput): AmqpConfig {
  return {
    mode: input?.mode || 'publish',
    exchange: input?.exchange ?? '',
    routingKey: input?.routingKey ?? '',
    format: input?.format || 'json',
    transient: input?.transient ?? false,
    contentType: input?.contentType ?? '',
    messageId: input?.messageId ?? '',
    correlationId: input?.correlationId ?? '',
    messageType: input?.messageType ?? '',
    expiration: input?.expiration ?? '',
    priority: input?.priority ?? '',
    appId: input?.appId ?? '',
    source: input?.source || 'exchange',
    bindingKeys: (Array.isArray(input?.bindingKeys) ? input.bindingKeys : []).filter(key => typeof key === 'string'),
    queue: input?.queue ?? '',
    read: input?.read || 'browse',
    stopAfter: input?.stopAfter || 'records',
    stopValue: input?.stopValue ?? '100',
    stopField: input?.stopField ?? '',
    queuePrefix: input?.queuePrefix ?? '',
    onMessage: input?.onMessage ?? '',
    savedMessages: amqpSavedMessages(input?.savedMessages),
  };
}

export function amqpPropertyCount(config: AmqpConfig): number {
  return PROPERTY_KEYS.filter(key => config[key].trim()).length + (config.transient ? 1 : 0);
}
