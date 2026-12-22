<script lang="ts">
  import type { AmqpMessage } from '../amqp';
  import { amqpStreams } from '../stores/amqp.svelte';
  import { editorVm } from '../stores/editorVm';
  import BrokerResponsePanel from './BrokerResponsePanel.svelte';

  const vm = editorVm();
</script>

<BrokerResponsePanel broker="RabbitMQ" address="routing key" addressOf={(message: AmqpMessage) => message.routingKey} streamed={amqpStreams.get(vm.activeRequestId)}
  idleKind="amqp-consume" listening waitingLabel="Listening" endLabel="end of queue" stopReason={vm.response?.amqpStopReason} />
