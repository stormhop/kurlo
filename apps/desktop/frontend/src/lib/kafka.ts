import { specReferenceId } from './apiSpecs';
import type { HttpRequest } from './wire';

type KafkaWire = NonNullable<HttpRequest['kafka']>;
export type KafkaTopic = NonNullable<KafkaWire['topics']>[number];
export type KafkaSavedMessage = { id: string; name: string; topic: string; key: string; keyFormat: string; value: string; format: string; schemaPath?: string } & Partial<KafkaSchemaSelection>;
export type KafkaConfig = Required<Omit<KafkaWire, 'topics'>> & { topics: KafkaTopic[]; savedMessages: KafkaSavedMessage[] };
export const KAFKA_SCHEMA_KEYS = ['schemaSource', 'keySchemaSource', 'keySchemaPath', 'schemaSubject', 'schemaVersion', 'schemaMessage', 'keySchemaSubject', 'keySchemaVersion', 'keySchemaMessage'] as const;
export type KafkaSchemaSelection = Record<(typeof KAFKA_SCHEMA_KEYS)[number], string>;
export const KAFKA_REGISTRY_FORMATS = [{ value: 'avro', label: 'Avro' }, { value: 'protobuf', label: 'Protobuf' }, { value: 'jsonschema', label: 'JSON Schema' }];

export function isRegistryFormat(format: string): boolean {
  return KAFKA_REGISTRY_FORMATS.some(item => item.value === format);
}

export function kafkaSchemaSelection(input: Partial<Record<keyof KafkaSchemaSelection, unknown>> | undefined): KafkaSchemaSelection {
  return Object.fromEntries(KAFKA_SCHEMA_KEYS.map(key => [key, text(input?.[key])])) as KafkaSchemaSelection;
}

export function savedSchemaSelection(input: (Partial<Record<keyof KafkaSchemaSelection, unknown>> & { schemaPath?: unknown }) | undefined): Partial<KafkaSchemaSelection> & { schemaPath?: string } {
  const selection: Partial<KafkaSchemaSelection> & { schemaPath?: string } = Object.fromEntries(Object.entries(kafkaSchemaSelection(input)).filter(([, value]) => value));
  if (selection.schemaSource === 'file' && input?.schemaPath) selection.schemaPath = text(input.schemaPath);
  return selection;
}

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
      ...savedSchemaSelection(item),
    };
  });
}

export function kafkaConfig(input?: KafkaInput): KafkaConfig {
  return {
    timestamp: input?.timestamp ?? '',
    schemaPath: input?.schemaPath ?? '',
    ...kafkaSchemaSelection(input),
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
    stopField: input?.stopField ?? '',
    savedMessages: kafkaSavedMessages(input?.savedMessages),
  };
}

export function isSchemaFile(path: string | undefined): boolean {
  if (specReferenceId(path)) return true;
  return /\.(avsc|proto)$/i.test(path?.trim() ?? '');
}

export type KafkaSchemaDetails = { type: string; version: number; versions?: number[]; messages?: string[]; example: string; schema?: string };
export type KafkaSchemaInfo = { file?: string; id?: number; guid?: string; subject?: string; version?: number; type: string; message?: string };

const SCHEMA_TYPES: Record<string, string> = { AVRO: 'Avro', PROTOBUF: 'Protobuf', JSON: 'JSON' };

export function kafkaSchemaLabel(record: Pick<KafkaRecord, 'validation' | 'valueSchema'>): string {
  const schema = record.valueSchema;
  if (!schema || (record.validation && record.validation !== 'Valid')) return record.validation ?? '';
  const version = schema.version ? `v${schema.version}` : schema.id ? `#${schema.id}` : '';
  return [SCHEMA_TYPES[schema.type] ?? schema.type, version].filter(Boolean).join(' · ');
}

export type KafkaRecord = {
  keySchema?: KafkaSchemaInfo;
  valueSchema?: KafkaSchemaInfo;
  keyIssue?: string;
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
