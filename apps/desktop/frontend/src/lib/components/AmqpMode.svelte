<script lang="ts">
  import BrokerMode from './BrokerMode.svelte';
  import { editorVm } from '../stores/editorVm';

  const vm = editorVm();

  let { disabled }: { disabled: boolean } = $props();
</script>

<BrokerMode {disabled} ariaLabel="RabbitMQ operation" bind:value={vm.amqp.mode}
  options={[{ value: 'publish', label: 'Publish' }, { value: 'request', label: 'Request' }, { value: 'consume', label: 'Consume' }]}
  onChange={() => { if (['headers', 'properties'].includes(vm.requestTab) && vm.amqp.mode === 'consume') vm.requestTab = 'body'; }} />
