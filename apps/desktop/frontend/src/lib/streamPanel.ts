export type ResponseIdleKind =
  | 'http'
  | 'ws'
  | 'graphql-subscription'
  | 'socketio'
  | 'sse'
  | 'mqtt'
  | 'grpc'
  | 'kafka-produce'
  | 'kafka-consume'
  | 'nats-subscribe'
  | 'nats-replies'
  | 'amqp-consume'
  | 'mcp'
  | 'ai';

export type ResponseIdleState = { title: string; hint: string };

const IDLE_STATES: Record<ResponseIdleKind, ResponseIdleState> = {
  http: { title: 'Send a request to see the response', hint: 'to send' },
  ws: { title: 'Connect to see messages', hint: 'to connect' },
  'graphql-subscription': { title: 'Subscribe to see events', hint: 'to subscribe' },
  socketio: { title: 'Connect to see events', hint: 'to connect' },
  sse: { title: 'Connect to see events', hint: 'to connect' },
  mqtt: { title: 'Connect to the broker to see messages', hint: 'to connect' },
  grpc: { title: 'Invoke a method to see the response', hint: 'to invoke' },
  'kafka-produce': { title: 'Produce a record to see what the broker stored', hint: 'to produce' },
  'kafka-consume': { title: 'Consume the selected topics to see their records', hint: 'to consume' },
  'nats-subscribe': { title: 'Subscribe to see messages', hint: 'to subscribe' },
  'nats-replies': { title: 'Send a request to see every reply', hint: 'to send' },
  'amqp-consume': { title: 'Consume to see messages', hint: 'to consume' },
  mcp: { title: 'Send a call to see what the server answers', hint: 'to send' },
  ai: { title: 'Send the prompt to see the reply', hint: 'to send' },
};

export function responseIdleState(kind: ResponseIdleKind): ResponseIdleState {
  return IDLE_STATES[kind];
}

export type StreamDirection = 'incoming' | 'outgoing' | 'system';
export type StreamFilter = 'all' | 'received' | 'sent' | 'system';
export type StreamFilterOption = { value: StreamFilter; label: string; icon?: string };

export function streamFilterOptions(noun: string, { sent = true, system = true }: { sent?: boolean; system?: boolean } = {}): StreamFilterOption[] {
  const options: StreamFilterOption[] = [{ value: 'all', label: `All ${noun}s`, icon: '' }];
  options.push({ value: 'received', label: 'Received', icon: '↓' });
  if (sent) options.push({ value: 'sent', label: 'Sent', icon: '↑' });
  if (system) options.push({ value: 'system', label: 'Connection events', icon: '' });
  return options;
}

export function matchesStreamFilter(filter: StreamFilter, direction: StreamDirection): boolean {
  if (filter === 'received') return direction === 'incoming';
  if (filter === 'sent') return direction === 'outgoing';
  if (filter === 'system') return direction === 'system';
  return true;
}

export function streamCountLabel(count: number, noun: string): string {
  return `${count.toLocaleString('en-US')} ${count === 1 ? noun : `${noun}s`}`;
}

export function streamEmptyLabel(noun: string, filter: StreamFilter, query: string): string {
  const q = query.trim();
  if (q) return `No ${noun}s match “${q}”`;
  if (filter === 'received') return `No received ${noun}s`;
  if (filter === 'sent') return `No sent ${noun}s`;
  if (filter === 'system') return 'No connection events';
  return `No ${noun}s`;
}

export function hideCleared<T>(items: T[], cleared: number): T[] {
  return cleared > 0 ? items.slice(Math.min(cleared, items.length)) : items;
}

export const MESSAGE_SHOWN_CHARS = 256 * 1024;
const PREVIEW_CHARS = 500;

export function messagePreview(text: string): string {
  return text.slice(0, PREVIEW_CHARS).replace(/\s+/g, ' ');
}
