<script lang="ts">
  import { untrack } from 'svelte';
  import { inspectNats } from '../backend';
  import { clearDiscoveryError, showDiscoveryError } from '../brokerDiscovery';
  import { editorVm } from '../stores/editorVm';
  import { emptyNatsDiscovery, natsDiscovery } from '../stores/nats.svelte';
  import BrokerConnection from './BrokerConnection.svelte';
  import NatsContextPicker from './NatsContextPicker.svelte';

  const vm = editorVm();

  let { disabled = false }: { disabled?: boolean } = $props();
  let generation = 0;
  $effect(() => {
    vm.activeRequestId;
    vm.url;
    vm.activeEnvironmentId;
    vm.nats.handshakeFirst;
    vm.authType;
    vm.basicUser;
    vm.basicPass;
    vm.bearerToken;
    vm.natsSeed;
    vm.natsCredentials;
    generation++;
    untrack(() => clearDiscoveryError(vm, natsDiscovery));
    Object.assign(natsDiscovery, { found: emptyNatsDiscovery(), busy: false, tested: false, error: '' });
    return () => { generation++; };
  });

  async function inspect() {
    const token = ++generation;
    clearDiscoveryError(vm, natsDiscovery);
    natsDiscovery.busy = true;
    natsDiscovery.error = '';
    try {
      const snapshot = vm.snapshotActiveRequest();
      const env = vm.activeEnvironmentValues();
      const req = await vm.ensureValidOAuth2TokenForRequest(snapshot, env);
      const wire = vm.savedRequestToRunnableHttpRequest(req, env, undefined, undefined, req.id, { deferTemplates: true });
      const found = await inspectNats(wire);
      if (generation === token) Object.assign(natsDiscovery, { found, tested: true });
    } catch (error) {
      if (generation === token) {
        Object.assign(natsDiscovery, { found: emptyNatsDiscovery(), tested: false });
        showDiscoveryError(vm, natsDiscovery, error);
      }
    } finally {
      if (generation === token) natsDiscovery.busy = false;
    }
  }
</script>

{#snippet test()}
  <BrokerConnection discovery={natsDiscovery} disabled={disabled || !vm.url.trim()} {inspect} />
{/snippet}

{#if vm.url.trim()}{@render test()}{:else}<NatsContextPicker {disabled} fallback={test} />{/if}
