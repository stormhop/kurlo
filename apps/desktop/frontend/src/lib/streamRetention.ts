export type RetainedLog<T> = { items: T[]; received: number };

export function receivedTotal(items: readonly unknown[], received?: number): number {
  return Math.max(items.length, received ?? 0);
}

export function appendRetained<T>(items: T[], received: number | undefined, incoming: T[], arrived: number, max: number): RetainedLog<T> {
  let next = [...items, ...incoming];
  if (next.length > max) next = next.slice(next.length - max);
  return { items: next, received: receivedTotal(items, received) + Math.max(arrived, incoming.length) };
}

export function mergeRetained<T>(older: T[], olderReceived: number | undefined, newer: T[], newerReceived: number | undefined, max: number): RetainedLog<T> {
  let next = [...older, ...newer];
  if (next.length > max) next = next.slice(next.length - max);
  return { items: next, received: receivedTotal(older, olderReceived) + receivedTotal(newer, newerReceived) };
}

export function droppedCount(items: readonly unknown[], received?: number): number {
  return receivedTotal(items, received) - items.length;
}

export function droppedSummary(kept: number, total: number, noun: string): string {
  return `Showing the latest ${kept.toLocaleString('en-US')} of ${total.toLocaleString('en-US')} ${noun}s. Older ones are dropped to save memory.`;
}
