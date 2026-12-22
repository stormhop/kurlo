import { describe, it, expect } from 'vitest';
import { TestApp } from './support/appIntegration';

describe('collection runner skipped requests', () => {
  const app = new TestApp() as TestApp & Record<string, any>;
  const skipped = (req: Record<string, string>) => app.savedRequestIsRunnerSkipped({ url: '', method: 'POST', bodyContent: '', ...req });

  it('skips MQTT requests and GraphQL subscriptions', () => {
    expect(skipped({ requestType: 'mqtt', url: 'mqtt://localhost:1883' })).toBe(true);
    expect(skipped({ requestType: 'graphql', url: 'http://api.test/graphql', bodyContent: JSON.stringify({ query: 'subscription OnTick { tick }' }) })).toBe(true);
    expect(skipped({ requestType: 'graphql', url: 'http://api.test/graphql', bodyContent: JSON.stringify({ query: 'query A { a } subscription B { b }', operationName: 'B' }) })).toBe(true);
  });

  it('runs GraphQL queries, Kafka, NATS, RabbitMQ and gRPC requests', () => {
    expect(skipped({ requestType: 'graphql', url: 'http://api.test/graphql', bodyContent: JSON.stringify({ query: 'query A { a } subscription B { b }', operationName: 'A' }) })).toBe(false);
    expect(skipped({ requestType: 'kafka', url: 'localhost:9092' })).toBe(false);
    expect(skipped({ requestType: 'nats', url: 'nats://localhost:4222' })).toBe(false);
    expect(skipped({ requestType: 'amqp', url: 'amqp://localhost' })).toBe(false);
    expect(skipped({ requestType: 'grpc', url: 'localhost:50051' })).toBe(false);
  });
});
