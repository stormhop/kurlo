import { describe, expect, it } from 'vitest';
import { natsConfig, natsReturnsMessages, savedNatsSchema } from '../lib/nats';
import { buildRequestTabs, requestTabIds } from '../lib/requestEditorTabs';
import { TestApp } from './support/appIntegration';

describe('NATS requests', () => {
  it('normalizes partial YAML', () => {
    expect(natsConfig()).toMatchObject({ mode: 'request', format: 'json', replies: 'first', source: 'live', subjects: [], stopAfter: 'records', stopValue: '100' });
    expect(natsConfig({ subjects: ['a', 5, null] as unknown as string[], savedMessages: [{ name: 'x' }, 'bad'] }).subjects).toEqual(['a']);
    expect(natsConfig({ savedMessages: [{ name: 'x' }, 'bad'] }).savedMessages).toEqual([{ id: 'nats-msg-1', name: 'x', subject: '', value: '', format: 'json' }]);
  });

  it('keeps the Protobuf schema of the request and its saved messages', () => {
    const schema = { schemaPath: 'order.proto', schemaMessage: 'shop.GetOrder', replyMessage: 'shop.Order' };
    expect(natsConfig()).toMatchObject({ schemaPath: '', schemaMessage: '', replyMessage: '' });
    expect(natsConfig({ format: 'protobuf', ...schema })).toMatchObject(schema);
    expect(savedNatsSchema({ format: 'protobuf', ...schema, replyMessage: '' })).toEqual({ schemaPath: 'order.proto', schemaMessage: 'shop.GetOrder' });
    expect(savedNatsSchema({ format: 'json', ...schema })).toEqual({});
    expect(natsConfig({ savedMessages: [{ id: 'm', name: 'x', format: 'protobuf', ...schema }] }).savedMessages).toEqual([{ id: 'm', name: 'x', subject: '', value: '', format: 'protobuf', ...schema }]);
  });

  it('knows which modes return a list', () => {
    expect(natsReturnsMessages({ mode: 'request', replies: 'first' })).toBe(false);
    expect(natsReturnsMessages({ mode: 'request', replies: 'all' })).toBe(true);
    expect(natsReturnsMessages({ mode: 'publish', replies: 'all' })).toBe(false);
    expect(natsReturnsMessages({ mode: 'subscribe' })).toBe(true);
    expect(natsReturnsMessages(undefined)).toBe(false);
  });

  it('shows headers only when sending', () => {
    const tabs = (consuming: boolean) => requestTabIds({ requestType: 'nats', method: 'GET', consuming });
    expect(tabs(false)).toContain('headers');
    expect(tabs(true)).not.toContain('headers');
    const labels = buildRequestTabs({ requestType: 'nats', method: 'GET', consuming: true, payloadHasContent: true, payloadFormat: 'JSON' } as Parameters<typeof buildRequestTabs>[0]);
    expect(labels.find(tab => tab.id === 'body')).toEqual({ id: 'body', label: 'Subjects' });
  });

  it('sends the config, body and NKey seed of a saved request', () => {
    const app = new TestApp() as TestApp & Record<string, any>;
    const request = app.blankSavedRequest('', 'nats');
    const wire = app.savedRequestToRunnableHttpRequest({ ...request, url: 'nats://localhost:4222', bodyContent: '{"id":17}', auth: { ...request.auth, type: 'nkey', natsSeed: '{{seed}}' }, nats: { ...natsConfig(), subject: 'orders.get' } }, { seed: 'SUABC' });
    expect(wire).toMatchObject({ method: 'NATS', url: 'nats://localhost:4222', body: '{"id":17}', auth: { type: 'nkey', natsSeed: 'SUABC' }, nats: { mode: 'request', subject: 'orders.get' } });
    expect(wire.kafka).toBeUndefined();
  });
});
