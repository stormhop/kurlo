import { graphQLOperationType, parseGraphQLPayload } from './graphql';
import type { SavedRequest } from './types/models';

const READING_METHODS = new Set(['GET', 'HEAD', 'OPTIONS', 'QUERY', 'TRACE', 'SSE']);

export function requestCanChangeData(req: SavedRequest): boolean {
  switch (req.requestType ?? 'http') {
    case 'http': return !READING_METHODS.has(req.method.toUpperCase());
    case 'graphql': return graphQLOperationType(parseGraphQLPayload(req.bodyContent)) === 'mutation';
    case 'grpc':
    case 'mcp': return true;
    case 'kafka': return req.kafka?.mode !== 'consume';
    case 'nats': return req.nats?.mode !== 'subscribe';
    case 'amqp': return req.amqp?.mode !== 'consume' || (req.amqp.source === 'queue' && req.amqp.read !== 'browse');
    default: return false;
  }
}

export function isLoopbackHost(host: string): boolean {
  const clean = host.trim().toLowerCase().replace(/^\[|\]$/g, '');
  return clean === 'localhost' || clean.endsWith('.localhost') || clean === '::1' || /^127(\.\d{1,3}){3}$/.test(clean);
}

export function addressHost(address: string): string {
  const value = address.trim();
  if (!value || value.includes('{{') || value.includes(',')) return '';
  try {
    return new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `http://${value}`).hostname;
  } catch {
    return '';
  }
}
