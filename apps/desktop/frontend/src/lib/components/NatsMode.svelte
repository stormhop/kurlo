<script lang="ts">
  import BrokerMode from './BrokerMode.svelte';
  import { editorVm } from '../stores/editorVm';

  const vm = editorVm();

  let { disabled }: { disabled: boolean } = $props();
</script>

<BrokerMode {disabled} ariaLabel="NATS operation" bind:value={vm.nats.mode}
  options={[{ value: 'request', label: 'Request' }, { value: 'publish', label: 'Publish' }, { value: 'subscribe', label: 'Subscribe' }]}
  onChange={() => { if (vm.requestTab === 'headers' && vm.nats.mode === 'subscribe') vm.requestTab = 'body'; }} />
