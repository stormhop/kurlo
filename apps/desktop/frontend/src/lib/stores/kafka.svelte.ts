import type { KafkaRecord } from '../kafka';
import { createRecordStreams } from './recordStreams.svelte';

export const kafkaDiscovery = $state({ topics: [] as string[], busy: false, tested: false, error: '' });

const records = createRecordStreams<KafkaRecord>('kafka:records:');
export const kafkaStreams = records.streams;
export const openKafkaStream = records.open;
