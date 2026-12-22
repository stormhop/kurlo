<script lang="ts">
  import { editorVm } from '../stores/editorVm';
  import { schemaExample } from '../openapi';
  import { prettyJson } from '../utils';
  import { isSchemaFile, type KafkaSchemaDetails } from '../kafka';
  import { resolveFilePathTemplate } from '../filePathField';
  import SchemaPathField from './SchemaPathField.svelte';
  import { specReferenceId } from '../apiSpecs';
  import { describeSchemaFile } from '../schemaFile';
  import Select from './Select.svelte';
  import VariableInput from './VariableInput.svelte';

  let { forKey = false }: { forKey?: boolean } = $props();


  const vm = editorVm();
  const FORMATS: Record<string, string> = { AVRO: 'avro', PROTOBUF: 'protobuf', JSON: 'jsonschema' };

  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let active = $state(false);
  let busy = $state(false);
  let error = $state('');
  let subjects = $state<string[]>([]);
  let details = $state<KafkaSchemaDetails>();

  let subject = $derived(forKey ? vm.kafka.keySchemaSubject : vm.kafka.schemaSubject);
  let version = $derived(forKey ? vm.kafka.keySchemaVersion : vm.kafka.schemaVersion);
  let message = $derived(forKey ? vm.kafka.keySchemaMessage : vm.kafka.schemaMessage);
  let format = $derived(forKey ? vm.kafka.keyFormat : vm.kafka.format);
  let path = $derived(forKey ? vm.kafka.keySchemaPath : vm.kafka.schemaPath);
  let fromFile = $derived((forKey ? vm.kafka.keySchemaSource : vm.kafka.schemaSource) === 'file' && format !== 'jsonschema');
  let part = $derived(forKey ? 'Key' : 'Message');
  let registryUrl = $derived(vm.schemaRegistryUrl.trim() || (vm.collectionSettingIsInherited('schemaRegistryUrl') ? vm.activeRequestCollection()?.defaults.settings.schemaRegistryUrl ?? '' : ''));
  let ready = $derived(fromFile ? Boolean(path.trim()) : Boolean(registryUrl && (subject || vm.kafka.topic.trim())));
  let registry = $derived([vm.activeRequestId, vm.activeEnvironmentId, registryUrl, vm.schemaRegistryAuth, vm.schemaRegistryUser, vm.schemaRegistryPassword, vm.enableSSLVerification].join('\n'));
  let versionOptions = $derived([
    { value: '', label: details && !version ? `Latest (v${details.version})` : 'Latest' },
    ...[...new Set([...(details?.versions ?? []).map(String).reverse(), ...(version ? [version] : [])])].map(value => ({ value, label: /^\d+$/.test(value) ? `v${value}` : value })),
  ]);
  let messageOptions = $derived([
    { value: '', label: fromFile ? 'Choose a type' : details?.messages?.[0] ? `First (${shortName(details.messages[0])})` : 'First message' },
    ...[...new Set([...(details?.messages ?? []), ...(message ? [message] : [])])].map(value => ({ value, label: value })),
  ]);
  let mismatch = $derived(details && FORMATS[details.type] !== format ? FORMATS[details.type] : '');

  function shortName(name: string) {
    return name.split('.').pop() ?? name;
  }

  function setSource(value: string) {
    if (forKey) vm.kafka.keySchemaSource = value;
    else vm.kafka.schemaSource = value;
    update('Message', '');
  }

  function setPath(value: string) {
    if (value !== path) update('Message', '');
    if (forKey) vm.kafka.keySchemaPath = value;
    else vm.kafka.schemaPath = value;
  }

  function update(field: 'Subject' | 'Version' | 'Message', value: string) {
    if (field === 'Subject' && value !== subject) {
      update('Version', '');
      update('Message', '');
    }
    if (forKey) vm.kafka[`keySchema${field}`] = value;
    else vm.kafka[`schema${field}`] = value;
  }

  $effect(() => {
    void [registry, fromFile, path];
    active = fromFile;
    subjects = [];
    details = undefined;
    error = '';
    busy = false;
    return () => { generation++; };
  });

  $effect(() => {
    void [subject, version, message, format, vm.kafka.topic, registry, fromFile, path];
    if (!active || !ready) return;
    clearTimeout(timer);
    timer = setTimeout(() => void load(), 350);
    return () => clearTimeout(timer);
  });

  function bridge() {
    const app = window.go?.api?.App;
    if (!app?.DescribeKafkaSchema || !app.ListSchemaSubjects) throw new Error('Schema Registry connections require the desktop app');
    return { describe: app.DescribeKafkaSchema, subjects: app.ListSchemaSubjects };
  }

  function wire() {
    const req = vm.snapshotActiveRequest();
    return vm.savedRequestToRunnableHttpRequest(req, vm.activeEnvironmentValues(), undefined, undefined, req.id, { deferTemplates: true });
  }

  async function activate() {
    if (active || fromFile || !registryUrl) return;
    active = true;
    const token = registry;
    try {
      const found = await bridge().subjects(wire());
      if (token === registry) subjects = found ?? [];
    } catch { subjects = []; }
  }

  async function load() {
    const token = ++generation;
    if (!ready) return undefined;
    busy = true;
    try {
      const found: KafkaSchemaDetails = fromFile ? await readFile() : await bridge().describe(wire(), forKey);
      if (generation !== token) return undefined;
      details = found;
      error = '';
      return found;
    } catch (cause) {
      if (generation === token) {
        details = undefined;
        error = String(cause).replace(/^Error: /, '');
      }
      return undefined;
    } finally {
      if (generation === token) busy = false;
    }
  }

  async function readFile() {
    const resolved = resolveFilePathTemplate(path, vm.variableSuggestions);
    if (resolved.unresolved) throw new Error('A variable in the file path has no value.');
    return describeSchemaFile(resolved.path, message, resolveFilePathTemplate(vm.kafka.topic, vm.variableSuggestions).path) as Promise<KafkaSchemaDetails>;
  }

  function exampleOf(found: KafkaSchemaDetails) {
    if (found.example) return found.example;
    const schema = JSON.parse(found.schema || '{}');
    return JSON.stringify(schemaExample(schema, schema));
  }

  async function insertExample() {
    clearTimeout(timer);
    const requestId = vm.activeRequestId;
    const found = await load();
    if (!found || vm.activeRequestId !== requestId) return;
    if (fromFile && !found.example) {
      error = 'Choose the message type first.';
      return;
    }
    const example = exampleOf(found);
    const current = forKey ? vm.kafka.key : vm.bodyContent;
    if (current.trim() && !await vm.openConfirmDialog(`Replace the ${forKey ? 'key' : 'message'}?`, `The example takes the place of the current ${forKey ? 'key' : 'message'}.`, 'Replace')) return;
    if (vm.activeRequestId !== requestId) return;
    if (forKey) vm.kafka.key = example;
    else vm.bodyContent = prettyJson(example);
  }
</script>

<div class="schema-picker" role="group" aria-label={`${part} schema`} onfocusin={activate} onpointerdown={activate}>
  <span class="picker-label">{forKey ? 'Key schema' : 'Schema'}</span>
  {#if format !== 'jsonschema'}
    <Select size="md" floating ariaLabel={`${part} schema source`} value={fromFile ? 'file' : ''} options={[{ value: '', label: 'Registry' }, { value: 'file', label: 'File' }]} onChange={setSource} />
  {/if}
  {#if fromFile}
    <div class="picker-subject">
      <SchemaPathField kinds={format === 'avro' ? ['asyncapi'] : forKey ? ['proto'] : ['proto', 'asyncapi']} value={path} onchange={setPath} ariaLabel={`${part} schema file`} dialogTitle={format === 'avro' ? 'Choose an .avsc file' : 'Choose a .proto file'} placeholder={format === 'avro' ? 'Link .avsc file' : 'Link .proto file'} suggestions={vm.variableSuggestions} />
    </div>
  {:else if registryUrl}
    <div class="picker-subject">
      <VariableInput ariaLabel={`${part} schema subject`} className="field field-md" placeholder={`${vm.kafka.topic.trim() || 'topic'}-${forKey ? 'key' : 'value'}`}
        pickerOptions={subjects} pickerLabel="Registry subjects" suggestions={vm.variableSuggestions} bind:value={() => subject, next => update('Subject', next)} />
    </div>
    <Select size="md" floating ariaLabel={`${part} schema version`} value={version} options={versionOptions} onChange={next => update('Version', next)} />
  {:else}
    <span class="picker-hint">Add a Schema Registry to send this format{format === 'jsonschema' ? '' : ', or choose a file'}.</span>
    <button type="button" class="btn btn-secondary btn-sm" onclick={() => (vm.requestTab = 'settings')}>Open Settings</button>
  {/if}
  {#if fromFile || registryUrl}
    {#if (format === 'protobuf' || (fromFile && specReferenceId(path))) && (!fromFile || (details?.messages?.length ?? 0) > 1 || message)}
      <Select size="md" floating ariaLabel={`${part} type`} value={message} options={messageOptions} onChange={next => update('Message', next)} />
    {/if}
    <button type="button" class="btn btn-ghost btn-sm" disabled={busy || !ready} onclick={insertExample}>Insert example</button>
    {#if fromFile && path && !path.includes('{{') && !specReferenceId(path) && !isSchemaFile(path)}
      <p class="picker-problem" role="status">Choose {format === 'avro' ? 'an .avsc' : 'a .proto'} file.</p>
    {:else if error}
      <p class="picker-problem" role="status">{error}</p>
    {:else if mismatch}
      <p class="picker-problem" role="status">This {fromFile ? 'file' : 'subject'} holds a different schema type. Choose {mismatch === 'jsonschema' ? 'JSON Schema' : mismatch === 'avro' ? 'Avro' : 'Protobuf'} as the format.</p>
    {/if}
  {/if}
</div>

<style>
  .schema-picker {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-2);
    padding: var(--space-2) var(--space-3);
    border-bottom: 0.0625rem solid var(--border-subtle);
  }

  .picker-label,
  .picker-hint {
    color: var(--text-2);
    font-size: var(--text-caption);
  }

  .picker-subject {
    flex: 1 1 12rem;
    min-width: 0;
    max-width: 24rem;
  }

  .picker-subject :global(.variable-input-wrap),
  .picker-subject :global(input) {
    width: 100%;
  }

  .picker-problem {
    flex: 1 0 100%;
    margin: 0;
    color: var(--danger);
    font-size: var(--text-caption);
    overflow-wrap: anywhere;
  }
</style>
