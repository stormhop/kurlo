import { SvelteMap } from 'svelte/reactivity';
import { listenRuntime } from '../runtimeEvents';

export function createRecordStreams<T>(eventPrefix: string) {
  const streams = new SvelteMap<string, T[]>();
  const owners = new SvelteMap<string, object>();

  function open(id: string, eventId: string) {
    streams.set(id, []);
    const stream = {};
    owners.set(id, stream);
    const off = listenRuntime<T[]>(eventPrefix + eventId, records => {
      const current = streams.get(id);
      if (current && owners.get(id) === stream) streams.set(id, current.concat(records));
    });
    return () => {
      off();
      if (owners.get(id) === stream) {
        owners.delete(id);
        streams.delete(id);
      }
    };
  }

  return { streams, open };
}
