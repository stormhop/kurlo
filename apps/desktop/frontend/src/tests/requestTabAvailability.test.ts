import { describe, expect, it } from 'vitest';
import { normalizeSavedRequest } from '../lib/normalizers';
import { resolveFormRequestTab } from '../lib/requestTabPreferences';
import { buildRequestTabs, type RequestTabsInput } from '../lib/requestEditorTabs';

const TAB_INPUT: RequestTabsInput = {
  requestType: 'http', method: 'GET', payloadHasContent: false, payloadFormat: '', paramsCount: 0, authConfigured: false,
  headerCount: 0, metadataCount: 0, varCount: 0, scriptLineCount: 0, assertionCount: 0, exampleCount: 0, eventCount: 0,
  topicCount: 0, toolCount: 0, grpcMethodSelected: false, willEnabled: false, kafkaConsume: false,
};

describe('restoring a request section', () => {
  it('accepts available legacy sections when normalizing a saved request', () => {
    expect(normalizeSavedRequest({ requestType: 'graphql', requestTab: 'examples' }, [], 'w').requestTab).toBe('examples');
    expect(normalizeSavedRequest({ requestType: 'ws', requestTab: 'auth' }, [], 'w').requestTab).toBe('auth');
  });

  it('falls back to a visible section for the protocol and method', () => {
    expect(resolveFormRequestTab('http', 'SSE', 'scripts', 'headers')).toBe('headers');
    expect(resolveFormRequestTab('http', 'SSE', 'examples')).toBe('params');
    expect(resolveFormRequestTab('graphql', 'POST', 'settings')).toBe('settings');
    expect(resolveFormRequestTab('graphql', 'POST', 'params')).toBe('query');
    expect(resolveFormRequestTab('mqtt', 'GET', 'scripts')).toBe('body');
    expect(resolveFormRequestTab('grpc', 'POST', 'params')).toBe('body');
    expect(resolveFormRequestTab('grpc', 'POST', 'metadata')).toBe('metadata');
    expect(resolveFormRequestTab('http', 'GET', 'file', 'headers')).toBe('headers');
  });
});

describe('sections the editor shows', () => {
  it('opens every tab the tab bar offers, for every protocol', () => {
    const types = ['http', 'graphql', 'ws', 'socketio', 'kafka', 'mqtt', 'grpc', 'mcp', 'ai'] as const;
    for (const requestType of types) {
      for (const method of requestType === 'http' ? ['GET', 'SSE'] : ['POST']) {
        const offered = buildRequestTabs({ ...TAB_INPUT, requestType, method }).map(tab => tab.id).filter(id => id !== 'file');
        expect({ requestType, method, opens: offered.filter(id => resolveFormRequestTab(requestType, method, id) !== id) }).toEqual({ requestType, method, opens: [] });
      }
    }
  });
});

