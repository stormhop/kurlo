<script lang="ts">
  import { onMount, type Snippet } from 'svelte';
  import { listNatsContexts, readNatsContext } from '../backend';
  import { editorVm } from '../stores/editorVm';
  import { natsImport } from '../stores/nats.svelte';
  import type { NatsContext } from '../wire';
  import Select from './Select.svelte';
  import SettingRow from './SettingRow.svelte';

  const vm = editorVm();

  let { setting = false, disabled = false, fallback }: { setting?: boolean; disabled?: boolean; fallback?: Snippet } = $props();
  let contexts = $state<NatsContext[]>([]);
  let options = $derived([
    { value: '', label: 'Choose a context' },
    ...contexts.map(({ name, description }) => ({ value: name, label: description && description !== name ? `${name} · ${description}` : name })),
  ]);

  onMount(() => {
    listNatsContexts().then(found => { contexts = found; }, () => {});
  });

  async function apply(name: string) {
    if (!name) return;
    const requestId = vm.activeRequestId;
    try {
      const found = await readNatsContext(name);
      if (vm.activeRequestId !== requestId) return;
      vm.url = found.url;
      vm.selectAuthType(found.authType as typeof vm.authType);
      if (found.authType === 'basic') Object.assign(vm, { basicUser: found.username ?? '', basicPass: found.password ?? '' });
      if (found.authType === 'bearer') vm.bearerToken = found.token ?? '';
      if (found.authType === 'nkey') vm.natsSeed = found.seed ?? '';
      if (found.authType === 'natscreds') vm.natsCredentials = found.credentials ?? '';
      Object.assign(vm.nats, { inboxPrefix: found.inboxPrefix ?? '', handshakeFirst: found.handshakeFirst ?? false });
      if (found.certPath || vm.clientCertPath) {
        vm.setClientCertField('clientCertPath', found.certPath ?? '');
        vm.setClientCertField('clientKeyPath', found.keyPath ?? '');
        vm.clearClientCertField('clientKeyPassword');
      }
      Object.assign(natsImport, { requestId, name, notes: found.notes ?? [], error: '' });
    } catch (error) {
      if (vm.activeRequestId === requestId) Object.assign(natsImport, { requestId, name, notes: [], error: String(error).replace(/^Error: /, '') });
    }
  }
</script>

{#snippet picker()}
  <Select size={setting ? 'lg' : 'sm'} floating ariaLabel="nats CLI context" className={setting ? 'setting-select' : ''} {disabled} bind:value={() => '', () => {}} {options} onChange={name => void apply(name)} />
{/snippet}

{#if setting}
  {#if contexts.length}
    <SettingRow title="nats CLI context" description="Fill in the server, sign-in and TLS settings from a context saved by the nats CLI. This replaces the current ones." element="div">
      {@render picker()}
    </SettingRow>
  {/if}
{:else if contexts.length}
  <div class="url-contexts broker-connection">{@render picker()}</div>
{:else}
  {@render fallback?.()}
{/if}

<style>
  .url-contexts {
    display: flex;
    flex: 0 0 auto;
    align-items: center;
    height: 2.125rem;
    padding-inline: var(--space-1);
  }

  @container composer (max-width: 37.5rem) {
    .url-contexts {
      position: absolute;
      bottom: 0;
      left: 0;
      height: var(--control-xl);
      padding-inline: 0;
    }
  }

  @container composer (max-width: 14rem) {
    .url-contexts {
      position: static;
      width: 100%;
    }
  }
</style>
