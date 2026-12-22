<script lang="ts">
  import BrokerMode from './BrokerMode.svelte';
  import { editorVm } from '../stores/editorVm';

  const vm = editorVm();

  let { disabled }: { disabled: boolean } = $props();
</script>

<BrokerMode {disabled} ariaLabel="Kafka operation" bind:value={vm.kafka.mode}
  options={[{ value: 'produce', label: 'Produce' }, { value: 'consume', label: 'Consume' }]}
  onChange={() => { if (vm.requestTab === 'headers' && vm.kafka.mode === 'consume') vm.requestTab = 'body'; }} />
