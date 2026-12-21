<script lang="ts">
  import { editorVm } from '../stores/editorVm';
  import type { RequestSettings } from '../types/models';
  import SchemaRegistrySetting from './SchemaRegistrySetting.svelte';

  const vm = editorVm();

  let generation = 0;
  let busy = $state(false);
  let result = $state('');
  let failed = $state(false);
  let inherited = $derived(vm.collectionSettingIsInherited('schemaRegistryUrl'));
  let configured = $derived(Boolean(vm.schemaRegistryUrl.trim()) || inherited);
  let value = $derived({
    schemaRegistryUrl: vm.schemaRegistryUrl,
    schemaRegistryAuth: vm.schemaRegistryAuth,
    schemaRegistryUser: vm.schemaRegistryUser,
    schemaRegistryPassword: vm.schemaRegistryPassword,
  });

  $effect(() => {
    void [vm.activeRequestId, vm.activeEnvironmentId, vm.enableSSLVerification, value];
    generation++;
    busy = false;
    result = '';
    failed = false;
    return () => { generation++; };
  });

  async function check() {
    const token = ++generation;
    busy = true;
    result = '';
    failed = false;
    try {
      const env = vm.activeEnvironmentValues();
      const req = vm.snapshotActiveRequest();
      const wire = vm.savedRequestToRunnableHttpRequest(req, env, undefined, undefined, req.id, { deferTemplates: true });
      const bridge = window.go?.api?.App;
      if (!bridge?.ListSchemaSubjects) throw new Error('Schema Registry connections require the desktop app');
      const subjects = (await bridge.ListSchemaSubjects(wire))?.length ?? 0;
      if (generation === token) result = `Connected · ${subjects} ${subjects === 1 ? 'subject' : 'subjects'}`;
    } catch (error) {
      if (generation === token) {
        result = String(error).replace(/^Error: /, '');
        failed = true;
      }
    } finally {
      if (generation === token) busy = false;
    }
  }
</script>

<SchemaRegistrySetting
  description="Decode Avro, Protobuf and JSON Schema messages. Set it on a collection to reuse it across requests."
  note={vm.collectionSettingDefaultNote('schemaRegistryUrl')}
  noteMuted={!inherited}
  suggestions={vm.variableSuggestions}
  idPrefix="request-registry"
  {value}
  onchange={(field, next) => vm.setSchemaRegistryField(field, next as RequestSettings[typeof field])}
>
  <div class="registry-check">
    <button type="button" class="btn btn-secondary btn-sm" disabled={!configured || busy} onclick={check}>{busy ? 'Connecting…' : 'Test registry'}</button>
    {#if result}<span class="registry-result" class:failed role="status">{result}</span>{/if}
  </div>
</SchemaRegistrySetting>

<style>
  .registry-check {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
  }

  .registry-result {
    min-width: 0;
    color: var(--success);
    font-size: var(--text-label);
    overflow-wrap: anywhere;
  }

  .registry-result.failed {
    color: var(--danger);
  }
</style>
