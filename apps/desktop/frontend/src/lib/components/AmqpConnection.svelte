<script lang="ts">
  import { untrack } from 'svelte';
  import { inspectAmqp } from '../backend';
  import { clearDiscoveryError, showDiscoveryError } from '../brokerDiscovery';
  import { amqpDiscovery } from '../stores/amqp.svelte';
  import { editorVm } from '../stores/editorVm';
  import BrokerConnection from './BrokerConnection.svelte';

  const vm = editorVm();

  let { disabled = false }: { disabled?: boolean } = $props();
  let generation = 0;
  $effect(() => {
    vm.activeRequestId;
    vm.url;
    vm.activeEnvironmentId;
    vm.authType;
    vm.basicUser;
    vm.basicPass;
    vm.bearerToken;
    generation++;
    untrack(() => clearDiscoveryError(vm, amqpDiscovery));
    Object.assign(amqpDiscovery, { busy: false, tested: false, error: '' });
    return () => { generation++; };
  });

  async function inspect() {
    const token = ++generation;
    clearDiscoveryError(vm, amqpDiscovery);
    Object.assign(amqpDiscovery, { busy: true, error: '' });
    try {
      const snapshot = vm.snapshotActiveRequest();
      const env = vm.activeEnvironmentValues();
      const req = await vm.ensureValidOAuth2TokenForRequest(snapshot, env);
      await inspectAmqp(vm.savedRequestToRunnableHttpRequest(req, env, undefined, undefined, req.id, { deferTemplates: true }));
      if (generation === token) amqpDiscovery.tested = true;
    } catch (error) {
      if (generation === token) {
        amqpDiscovery.tested = false;
        showDiscoveryError(vm, amqpDiscovery, error);
      }
    } finally {
      if (generation === token) amqpDiscovery.busy = false;
    }
  }
</script>

<BrokerConnection discovery={amqpDiscovery} disabled={disabled || !vm.url.trim()} {inspect} />
