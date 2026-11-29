import type { HttpRequest } from './wire';

type KafkaWire = NonNullable<HttpRequest['kafka']>;
export type KafkaTopic = NonNullable<KafkaWire['topics']>[number];
export type KafkaSavedMessage = { id: string; name: string; topic: string; key: string; keyFormat: string; value: string; format: string };
export type KafkaConfig = Required<Omit<KafkaWire, 'topics'>> & { topics: KafkaTopic[]; savedMessages: KafkaSavedMessage[] };
type KafkaInput = KafkaWire & { savedMessages?: unknown };

function text(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function kafkaSavedMessages(input: unknown): KafkaSavedMessage[] {
  if (!Array.isArray(input)) return [];
  return input.filter(item => item && typeof item === 'object' && !Array.isArray(item)).map((raw, index) => {
    const item = raw as Record<string, unknown>;
    return {
      id: text(item.id) || `kafka-msg-${index + 1}`,
      name: text(item.name) || `Message ${index + 1}`,
      topic: text(item.topic),
      key: text(item.key),
      keyFormat: text(item.keyFormat) || 'text',
      value: text(item.value),
      format: text(item.format) || 'json',
    };
  });
}

export function kafkaConfig(input?: KafkaInput): KafkaConfig {
  return {
    timestamp: input?.timestamp ?? '',
    schemaPath: input?.schemaPath ?? '',
    onMessage: input?.onMessage ?? '',
    mode: input?.mode || 'produce',
    topic: input?.topic ?? '',
    topics: (Array.isArray(input?.topics) ? input.topics : []).filter(t => typeof t?.name === 'string').map(t => ({ ...t })),
    key: input?.key ?? '',
    keyFormat: input?.keyFormat || 'text',
    partition: input?.partition ?? '',
    format: input?.format || 'json',
    acks: input?.acks || 'all',
    compression: input?.compression || 'none',
    tls: input?.tls ?? false,
    mechanism: input?.mechanism || 'PLAIN',
    startFrom: input?.startFrom || 'latest',
    startValue: input?.startValue ?? '',
    stopAfter: input?.stopAfter || 'records',
    stopValue: input?.stopValue ?? '1000',
    savedMessages: kafkaSavedMessages(input?.savedMessages),
  };
}

export type KafkaRecord = {
  topic: string;
  partition: number;
  offset?: string;
  timestamp: string;
  key: string | null;
  keyEncoding?: string;
  value: string | null;
  encoding?: string;
  validation?: string;
  schemaIssue?: string;
  headers: { key: string; value: string | null; encoding?: string }[];
};
