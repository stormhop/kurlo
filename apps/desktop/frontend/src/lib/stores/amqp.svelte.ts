import type { AmqpMessage } from '../amqp';
import { createRecordStreams } from './recordStreams.svelte';

export const amqpDiscovery = $state({ busy: false, tested: false, error: '' });

const messages = createRecordStreams<AmqpMessage>('amqp:messages:');
export const amqpStreams = messages.streams;
export const openAmqpStream = messages.open;
