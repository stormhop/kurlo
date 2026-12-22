import { describe, expect, it } from 'vitest';
import { amqpConfig, amqpPropertyCount } from '../lib/amqp';
import { buildRequestTabs, requestConsumes, requestTabIds } from '../lib/requestEditorTabs';
import { resolveFormRequestTab } from '../lib/requestTabPreferences';
import { authForPersistence, authStateHasData, emptyAuthState, requestTitleFrom } from '../lib/utils';

describe('RabbitMQ requests', () => {
  it('fills defaults and drops malformed saved data', () => {
    expect(amqpConfig()).toMatchObject({ mode: 'publish', format: 'json', source: 'exchange', read: 'browse', stopAfter: 'records', stopValue: '100', transient: false, bindingKeys: [], savedMessages: [] });
    const config = amqpConfig({ stopAfter: 'end', stopValue: '', bindingKeys: ['a', 5] as string[], savedMessages: [null, { routingKey: 'orders' }] });
    expect(config).toMatchObject({ stopValue: '', bindingKeys: ['a'], savedMessages: [{ id: 'amqp-msg-1', name: 'Message 1', exchange: '', routingKey: 'orders', value: '', format: 'json' }] });
  });

  it('counts the message properties that are set', () => {
    expect(amqpPropertyCount(amqpConfig())).toBe(0);
    expect(amqpPropertyCount(amqpConfig({ messageId: '1', priority: ' ', transient: true }))).toBe(2);
  });

  it('shows headers and properties only when sending', () => {
    expect(requestTabIds({ requestType: 'amqp', method: 'GET', consuming: false })).toEqual(expect.arrayContaining(['headers', 'properties']));
    const consuming = requestTabIds({ requestType: 'amqp', method: 'GET', consuming: true });
    expect(consuming).not.toContain('headers');
    expect(consuming).not.toContain('properties');
    const tabs = buildRequestTabs({ requestType: 'amqp', method: 'GET', consuming: false, payloadHasContent: true, payloadFormat: 'JSON', propertyCount: 2 } as Parameters<typeof buildRequestTabs>[0]);
    expect(tabs.find(tab => tab.id === 'properties')?.badge).toBe('2');
  });

  it('opens a saved consumer on a tab it has', () => {
    for (const [type, mode] of [['kafka', 'consume'], ['nats', 'subscribe'], ['amqp', 'consume']] as const) {
      const consuming = requestConsumes({ requestType: type, [type]: { mode } });
      expect(resolveFormRequestTab(type, 'GET', 'headers', undefined, false, consuming)).toBe('body');
      expect(resolveFormRequestTab(type, 'GET', 'headers', undefined, false, requestConsumes({ requestType: type }))).toBe('headers');
    }
  });

  it('keeps client certificate sign-in, which has no fields of its own', () => {
    const auth = { ...emptyAuthState(), type: 'clientcert' as const };
    expect(authStateHasData(auth, 'clientcert')).toBe(true);
    expect(authForPersistence(auth)).toEqual(auth);
  });

  it('names a request after its broker', () => {
    expect(requestTitleFrom('RabbitMQ', 'amqp://localhost:5672')).toBe('RabbitMQ localhost:5672');
    expect(requestTitleFrom('RabbitMQ', 'localhost:5672/shop')).toBe('RabbitMQ localhost:5672');
  });
});
