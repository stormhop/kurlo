import { describe, expect, it } from 'vitest';
import { mergeCollectionSettings } from '../lib/collectionDefaults';
import { DEFAULT_REQUEST_SETTINGS } from '../lib/constants';
import { isRegistryFormat, isSchemaFile, kafkaConfig, kafkaSchemaLabel, savedSchemaSelection } from '../lib/kafka';
import { safeExportSettings } from '../lib/secretExport';
import { storableRequestSettings } from '../lib/stores/features/preferences';
import { prettyJson } from '../lib/utils';

const shared = { ...DEFAULT_REQUEST_SETTINGS, schemaRegistryUrl: 'https://shared', schemaRegistryAuth: 'basic' as const, schemaRegistryUser: 'key', schemaRegistryPassword: 'secret' };

describe('Schema Registry settings', () => {
  it('are inherited from the collection', () => {
    expect(mergeCollectionSettings(shared, DEFAULT_REQUEST_SETTINGS, {})).toMatchObject({ schemaRegistryUrl: 'https://shared', schemaRegistryPassword: 'secret' });
  });

  it('never send the collection credentials to another registry', () => {
    const own = { ...DEFAULT_REQUEST_SETTINGS, schemaRegistryUrl: 'https://own' };
    expect(mergeCollectionSettings(shared, own)).toMatchObject({ schemaRegistryUrl: 'https://own', schemaRegistryAuth: 'none', schemaRegistryUser: '', schemaRegistryPassword: '' });
  });

  it('keep the password out of exports and saved defaults', () => {
    expect(JSON.stringify(safeExportSettings(shared))).not.toContain('secret');
    expect(storableRequestSettings(shared)).not.toHaveProperty('schemaRegistryPassword');
  });
});

describe('Kafka record details', () => {
  it('name the schema or the problem', () => {
    expect(kafkaSchemaLabel({ validation: 'Valid', valueSchema: { type: 'AVRO', id: 7, version: 3 } })).toBe('Avro · v3');
    expect(kafkaSchemaLabel({ validation: 'Valid', valueSchema: { type: 'PROTOBUF', id: 7 } })).toBe('Protobuf · #7');
    expect(kafkaSchemaLabel({ validation: 'Invalid', valueSchema: { type: 'JSON', id: 7, version: 1 } })).toBe('Invalid');
    expect(kafkaSchemaLabel({ validation: 'Not decoded' })).toBe('Not decoded');
    expect(kafkaSchemaLabel({})).toBe('');
  });

  it('keep the digits of large numbers', () => {
    expect(prettyJson('{"id":9007199254740993}')).toContain('9007199254740993');
  });
});

describe('Kafka registry formats', () => {
  it('keep the schema selection with the request and its saved messages', () => {
    const config = kafkaConfig({ format: 'avro', schemaSubject: 'orders-value', schemaVersion: '4', savedMessages: [{ name: 'Paid', format: 'protobuf', schemaMessage: 'shop.Order' }] });
    expect(config).toMatchObject({ schemaSubject: 'orders-value', schemaVersion: '4', keySchemaSubject: '' });
    expect(config.savedMessages[0]).toMatchObject({ format: 'protobuf', schemaMessage: 'shop.Order' });
    expect(config.savedMessages[0]).not.toHaveProperty('schemaSubject');
    expect(isRegistryFormat('jsonschema')).toBe(true);
    expect(isRegistryFormat('json')).toBe(false);
  });
});

describe('Kafka schema files', () => {
  it('stay with a saved message only when it uses a file', () => {
    expect(savedSchemaSelection({ schemaSource: 'file', schemaPath: 'order.proto', schemaMessage: 'Order' })).toEqual({ schemaSource: 'file', schemaPath: 'order.proto', schemaMessage: 'Order' });
    expect(savedSchemaSelection({ schemaPath: 'order.json' })).toEqual({});
    expect(isSchemaFile('schemas/order.PROTO')).toBe(true);
    expect(isSchemaFile('order.json')).toBe(false);
  });
});
