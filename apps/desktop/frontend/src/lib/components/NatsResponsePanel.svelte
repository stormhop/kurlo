<script lang="ts">
  import type { NatsMessage } from '../nats';
  import { editorVm } from '../stores/editorVm';
  import { natsStreams } from '../stores/nats.svelte';
  import BrokerResponsePanel from './BrokerResponsePanel.svelte';

  const vm = editorVm();
  let subscribing = $derived(vm.nats.mode === 'subscribe');
</script>

<BrokerResponsePanel broker="NATS" address="subject" addressOf={(message: NatsMessage) => message.subject} streamed={natsStreams.get(vm.activeRequestId)}
  idleKind={subscribing ? 'nats-subscribe' : 'nats-replies'} listening={subscribing} waitingLabel={subscribing ? 'Listening' : 'Collecting replies'} endLabel="end of stream" stopReason={vm.response?.natsStopReason} />
