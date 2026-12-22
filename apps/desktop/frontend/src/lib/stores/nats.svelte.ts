import type { NatsMessage } from '../nats';
import type { NatsDiscovery } from '../wire';
import { createRecordStreams } from './recordStreams.svelte';

export const emptyNatsDiscovery = (): NatsDiscovery => ({ server: '', version: '', endpoints: [], streams: [] });

export const natsDiscovery = $state({ found: emptyNatsDiscovery(), busy: false, tested: false, error: '' });

export const natsImport = $state({ requestId: '', name: '', notes: [] as string[], error: '' });

const messages = createRecordStreams<NatsMessage>('nats:messages:');
export const natsStreams = messages.streams;
export const openNatsStream = messages.open;
