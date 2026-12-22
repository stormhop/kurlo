<script lang="ts">
  import { editorVm } from '../stores/editorVm';
  import { kafkaDiscovery } from '../stores/kafka.svelte';
  import BrokerConnection from './BrokerConnection.svelte';

  const vm = editorVm();

  let { disabled = false }: { disabled?: boolean } = $props();
  let generation = 0;
  $effect(() => {
    vm.activeRequestId;
    vm.url;
    vm.activeEnvironmentId;
    vm.kafka.tls;
    vm.kafka.mechanism;
    vm.authType;
    vm.basicUser;
    vm.basicPass;
    vm.bearerToken;
    generation++;
    Object.assign(kafkaDiscovery, { topics: [], busy: false, tested: false, error: '' });
    return () => { generation++; };
  });

  async function inspect() {
    const token = ++generation;
    kafkaDiscovery.busy = true;
    kafkaDiscovery.error = '';
    try {
      const snapshot = vm.snapshotActiveRequest();
      const env = vm.activeEnvironmentValues();
      const req = await vm.ensureValidOAuth2TokenForRequest(snapshot, env);
      const wire = vm.savedRequestToRunnableHttpRequest(req, env, undefined, undefined, req.id, { deferTemplates: true });
      const bridge = window.go?.api?.App;
      if (!bridge?.ListKafkaTopics) throw new Error('Kafka connections require the desktop app');
      const topics = await bridge.ListKafkaTopics(wire);
      if (generation === token) Object.assign(kafkaDiscovery, { topics, tested: true });
    } catch (error) {
      if (generation === token) Object.assign(kafkaDiscovery, { topics: [], tested: false, error: String(error) });
    } finally {
      if (generation === token) kafkaDiscovery.busy = false;
    }
  }
</script>

<BrokerConnection discovery={kafkaDiscovery} disabled={disabled || !vm.url.trim()} {inspect} />
