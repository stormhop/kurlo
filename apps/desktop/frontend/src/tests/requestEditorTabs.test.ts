import { describe, expect, it } from 'vitest';
import { buildRequestTabs, payloadFormatLabel, type RequestTabsInput } from '../lib/requestEditorTabs';
import type { RequestType } from '../lib/types/models';

const base: RequestTabsInput = {
  requestType: 'http',
  method: 'GET',
  payloadHasContent: false,
  payloadFormat: '',
  paramsCount: 0,
  authConfigured: false,
  headerCount: 0,
  metadataCount: 0,
  varCount: 0,
  scriptLineCount: 0,
  assertionCount: 0,
  exampleCount: 0,
  eventCount: 0,
  topicCount: 0,
  toolCount: 0,
  grpcMethodSelected: false,
  willEnabled: false,
  kafkaConsume: false,
};

function labels(input: Partial<RequestTabsInput>) {
  return buildRequestTabs({ ...base, ...input }).map(tab => tab.short ?? tab.label);
}

describe('request editor tabs', () => {
  it('puts the payload second and the shared tabs in one order for every protocol but HTTP', () => {
    const expected: Record<Exclude<RequestType, 'http'>, string[]> = {
      graphql: ['Docs', 'Query', 'Schema', 'Auth', 'Headers', 'Vars', 'Scripts', 'Examples', 'File', 'Settings'],
      ws: ['Docs', 'Message', 'Params', 'Auth', 'Headers', 'Vars', 'File', 'Settings'],
      socketio: ['Docs', 'Message', 'Events', 'Params', 'Auth', 'Headers', 'Vars', 'File', 'Settings'],
      grpc: ['Docs', 'Message', 'Service definition', 'Auth', 'Metadata', 'Vars', 'Scripts', 'File', 'Settings'],
      mcp: ['Docs', 'Arguments', 'Auth', 'Headers', 'Vars', 'Scripts', 'Examples', 'File', 'Settings'],
      ai: ['Docs', 'Prompt', 'Tools', 'Auth', 'Headers', 'Vars', 'Scripts', 'File', 'Settings'],
      kafka: ['Docs', 'Message', 'Auth', 'Headers', 'Vars', 'Scripts', 'File', 'Settings'],
      mqtt: ['Docs', 'Message', 'Topics', 'Properties', 'Last Will', 'Auth', 'Vars', 'File', 'Settings'],
    };
    for (const [requestType, tabs] of Object.entries(expected)) {
      expect({ requestType, tabs: labels({ requestType: requestType as RequestType }) }).toEqual({ requestType, tabs });
    }
  });

  it('keeps the Postman order for HTTP and SSE, with the body after Vars', () => {
    expect(labels({})).toEqual(['Docs', 'Params', 'Auth', 'Headers', 'Vars', 'Body', 'Scripts', 'Examples', 'File', 'Settings']);
    expect(labels({ method: 'SSE' })).toEqual(['Docs', 'Params', 'Auth', 'Headers', 'Vars', 'Body', 'File', 'Settings']);
  });

  it('turns the Kafka payload into Topics without Headers for a consumer', () => {
    expect(labels({ requestType: 'kafka', kafkaConsume: true })).toEqual(['Docs', 'Topics', 'Auth', 'Vars', 'Scripts', 'File', 'Settings']);
  });

  it('marks a filled payload with its format, or On when it has none', () => {
    const payload = (input: Partial<RequestTabsInput>) => buildRequestTabs({ ...base, payloadHasContent: true, ...input })
      .find(tab => tab.id === 'body' || tab.id === 'query');
    expect(payload({ payloadFormat: 'JSON' })).toMatchObject({ badge: 'JSON', badgeKind: 'on' });
    expect(payload({ requestType: 'kafka', payloadFormat: 'Text' })).toMatchObject({ badge: 'Text', badgeKind: 'on' });
    expect(payload({ requestType: 'mcp' })).toMatchObject({ badge: 'On', badgeKind: 'on' });
    expect(payload({ requestType: 'graphql' })).toMatchObject({ badge: 'On', badgeKind: 'on' });
    expect(payload({ requestType: 'kafka', kafkaConsume: true })?.badge).toBeUndefined();
    expect(buildRequestTabs(base).find(tab => tab.id === 'body')?.badge).toBeUndefined();
  });

  it('shows counts as numbers in every protocol', () => {
    const badge = (input: Partial<RequestTabsInput>, id: string) => buildRequestTabs({ ...base, ...input }).find(tab => tab.id === id);
    expect(badge({ requestType: 'socketio', eventCount: 3 }, 'events')).toEqual({ id: 'events', label: 'Events', badge: '3' });
    expect(badge({ requestType: 'mqtt', topicCount: 2 }, 'events')).toEqual({ id: 'events', label: 'Topics', badge: '2' });
    expect(badge({ requestType: 'kafka', headerCount: 1 }, 'headers')).toEqual({ id: 'headers', label: 'Headers', badge: '1' });
  });

  it('names payload formats the same way in every protocol', () => {
    expect(['json', 'text', 'hex', 'base64', 'binary', 'urlencoded', 'nope'].map(payloadFormatLabel))
      .toEqual(['JSON', 'Text', 'Hex', 'Base64', 'Binary', 'URL-encoded', '']);
  });
});
