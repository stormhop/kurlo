<script lang="ts">
  import { messagePlaceholder } from '../bodyTemplates';
  import SettingRow from './SettingRow.svelte';
  import Switch from './Switch.svelte';
  import CodeEditor from '../CodeEditor.svelte';
  import { editorVm } from '../stores/editorVm';
  import { networkStore } from '../stores/network.svelte';
  import { sslVerificationNote } from '../network';
  import { kafkaDiscovery } from '../stores/kafka.svelte';
  import StopMatchFields from './StopMatchFields.svelte';
  import Select from './Select.svelte';
  import VariableInput from './VariableInput.svelte';
  import SchemaPathField from './SchemaPathField.svelte';
  import { specReferenceId } from '../apiSpecs';
  import ClientCertSetting from './ClientCertSetting.svelte';
  import SchemaRegistryRequestSetting from './SchemaRegistryRequestSetting.svelte';
  import Chevron from './Chevron.svelte';
  import AddCloseIcon from './AddCloseIcon.svelte';
  import VirtualList from './VirtualList.svelte';
  import BeautifyButton from './BeautifyButton.svelte';
  import { FormatFlash } from '../formatFlash.svelte';
  const formatFlash = new FormatFlash();
  import SavedPayloadMenu from './SavedPayloadMenu.svelte';
  import { SAVED_MESSAGES_MAX, SAVED_MESSAGES_SEARCH_FROM, savedMessageProblem, uniqueSavedMessageName } from '../savedMessages';
  import { isRegistryFormat, isSchemaFile, KAFKA_REGISTRY_FORMATS, kafkaSchemaSelection, savedSchemaSelection, type KafkaSavedMessage, type KafkaTopic } from '../kafka';
  import KafkaSchemaPicker from './KafkaSchemaPicker.svelte';
  import KafkaMessageType from './KafkaMessageType.svelte';

  const vm = editorVm();

  let filter = $state('');
  let editorRef = $state<CodeEditor>();

  $effect(() => {
    vm.activeRequestId;
    filter = '';
    newTopic = '';
    expanded = '';
  });

  function savedSummary(message: KafkaSavedMessage) {
    if (message.format === 'tombstone') return `${message.topic || 'No topic'} · tombstone`;
    const preview = message.value.replace(/\s+/g, ' ').trim();
    const value = preview.length > 60 ? `${preview.slice(0, 59)}…` : preview || 'Empty message';
    return message.topic ? `${message.topic} · ${value}` : value;
  }

  function suggestName() {
    return uniqueSavedMessageName(`Message ${vm.kafka.savedMessages.length + 1}`, vm.kafka.savedMessages.map(({ id, name }) => ({ id, name })));
  }

  function saveProblem(name: string) {
    const problem = savedMessageProblem(vm.kafka.savedMessages.length, new TextEncoder().encode(vm.bodyContent).length);
    if (problem) return problem;
    return vm.kafka.savedMessages.some(item => item.name.toLowerCase() === name.toLowerCase()) ? 'A saved message with this name already exists.' : '';
  }

  function saveMessage(name: string) {
    const message: KafkaSavedMessage = { id: `kafka-msg-${Date.now().toString(36)}`, name, topic: vm.kafka.topic, key: vm.kafka.key, keyFormat: vm.kafka.keyFormat, value: vm.kafka.format === 'tombstone' ? '' : vm.bodyContent, format: vm.kafka.format, ...savedSchemaSelection(vm.kafka) };
    vm.kafka.savedMessages = [...vm.kafka.savedMessages, message];
    return message.id;
  }

  function loadMessage(id: string) {
    const message = vm.kafka.savedMessages.find(item => item.id === id);
    if (!message) return;
    Object.assign(vm.kafka, { topic: message.topic, key: message.key, keyFormat: message.keyFormat, format: message.format, ...kafkaSchemaSelection(message) });
    if (message.schemaPath) vm.kafka.schemaPath = message.schemaPath;
    vm.bodyContent = message.value;
  }

  function removeMessage(id: string) {
    vm.kafka.savedMessages = vm.kafka.savedMessages.filter(item => item.id !== id);
  }

  async function sendSaved(id: string) {
    if (vm.loading) return;
    loadMessage(id);
    await vm.runActiveRequest();
  }

  function filterSaved(items: KafkaSavedMessage[], query: string) {
    const needle = query.trim().toLowerCase();
    return needle ? items.filter(item => [item.name, item.topic, item.key, item.value].join('\n').toLowerCase().includes(needle)) : items;
  }
  let verifiesRegistry = $derived(!(vm.schemaRegistryUrl || vm.activeRequestCollection()?.defaults.settings.schemaRegistryUrl || '').trim().startsWith('http://') && Boolean(vm.schemaRegistryUrl || vm.activeRequestCollection()?.defaults.settings.schemaRegistryUrl));
  let jsonMessage = $derived(vm.kafka.format === 'json' || isRegistryFormat(vm.kafka.format));
  let newTopic = $state('');
  let expanded = $state('');
  let visible = $derived(kafkaDiscovery.topics.filter(name => name.toLowerCase().includes(filter.toLowerCase())).map(name => ({ key: name, height: 30, name })));
  let chosen = $derived(new Set(vm.kafka.topics.map(t => t.name)));
  const choices = (values: string[]) => values.map(value => ({ value, label: value[0].toUpperCase() + value.slice(1) }));
  function toggle(name: string) {
    const rows = vm.kafka.topics;
    vm.kafka.topics = rows.some(t => t.name === name) ? rows.filter(t => t.name !== name) : [...rows, { name }];
    if (expanded === name) expanded = '';
  }
  function linkTopicSchema(topic: KafkaTopic, path: string) {
    if (topic.schemaPath !== path) topic.schemaMessage = '';
    topic.schemaPath = path;
    if (/\.proto$/i.test(path.trim()) || specReferenceId(path)) expanded = topic.name;
  }
  function addTopic() {
    const name = newTopic.trim();
    if (!name) return;
    if (!vm.kafka.topics.some(t => t.name === name)) toggle(name);
    newTopic = '';
  }
  function changeStop(value: string) {
    vm.kafka.stopValue = value === 'records' ? '1000' : value === 'timestamp' || value === 'match' ? '' : '5000';
  }
</script>

{#if vm.requestTab === 'settings'}
  <div class="settings-section">
    <div class="settings-header">
      <div>
        <span class="settings-title">Broker connection</span>
        <span class="settings-subtitle">How Kurlo connects to the brokers for this request.</span>
      </div>
      <div class="settings-actions">
        <button class="btn btn-ghost" type="button" onclick={vm.resetRequestSettings}>Reset</button>
        <button class="btn btn-secondary" class:feedback-ok={vm.settingsSaved} type="button" onclick={vm.saveRequestSettings}>
          {vm.settingsSaved ? 'Saved as default' : 'Save as default'}
        </button>
      </div>
    </div>
    <div class="settings-list">
      <SettingRow title="Secure connection (TLS)" description="Connect to the brokers over TLS.">
        <Switch bind:checked={vm.kafka.tls} />
      </SettingRow>
      {#if vm.kafka.tls || verifiesRegistry}
        <SettingRow title="Verify server certificate" description={vm.kafka.tls ? 'Check the broker and Schema Registry certificates against trusted authorities.' : 'Check the Schema Registry certificate against trusted authorities.'} note={sslVerificationNote(networkStore.skipTLSVerification, vm.collectionSettingDefaultNote('enableSSLVerification'))} noteMuted={!networkStore.skipTLSVerification && !vm.collectionSettingIsInherited('enableSSLVerification')}>
          <Switch bind:checked={vm.enableSSLVerification} onchange={() => vm.markRequestSettingOverride('enableSSLVerification')} />
        </SettingRow>
      {/if}
      {#if vm.kafka.tls}
        <ClientCertSetting description="Present a client certificate when the broker requires mutual TLS." />
      {/if}
      <SchemaRegistryRequestSetting />
      {#if vm.kafka.mode !== 'consume'}
        <SettingRow title="Compression" description="Codec for produced record batches." element="div">
          <Select ariaLabel="Compression" bind:value={vm.kafka.compression} options={choices(['none', 'gzip', 'snappy', 'lz4', 'zstd'])} className="setting-select" />
        </SettingRow>
      {/if}
      <SettingRow title="Request timeout" description="How long to wait for the brokers to connect and acknowledge. Consume then streams until its stop condition. 0 waits indefinitely." note={vm.collectionSettingDefaultNote('timeoutMs')} noteMuted={!vm.collectionSettingIsInherited('timeoutMs')}>
        <span class="setting-inline-number">
          <input class="field setting-number" type="number" min="0" step="1000" bind:value={vm.timeoutMs} oninput={() => vm.markRequestSettingOverride('timeoutMs')} />
          <span>ms</span>
        </span>
      </SettingRow>
    </div>
  </div>
{:else if vm.kafka.mode === 'consume'}
  <div class="kafka-consume">
    <section class="broker-topics" aria-label="Broker topics">
      <div class="pane-head"><strong>Broker topics</strong>{#if kafkaDiscovery.tested}<span class="pane-meta">{kafkaDiscovery.topics.length}</span>{/if}</div>
      <input autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" class="field field-md" aria-label="Filter topics" placeholder="Filter topics…" bind:value={filter} disabled={!kafkaDiscovery.tested} />
      {#if visible.length}
        <VirtualList rows={visible} rowHeight={30} className="topic-list" ariaLabel="Topics on the broker">
          {#snippet row({ name })}
            <label class="topic-option"><input type="checkbox" class="check" checked={chosen.has(name)} onchange={() => toggle(name)} /><span>{name}</span></label>
          {/snippet}
        </VirtualList>
      {:else}
        <p class="pane-empty">{kafkaDiscovery.tested ? (kafkaDiscovery.topics.length ? 'No matching topics.' : 'The cluster has no topics yet.') : 'Test the connection to list the cluster topics, or add a topic by name.'}</p>
      {/if}
    </section>
    <section class="subscription" aria-label="Consume settings">
      <div class="pane-head"><strong>Topics to stream</strong><span class="pane-meta">{vm.kafka.topics.length}</span></div>
      {#if vm.kafka.topics.length}
        <div class="sub-table">
          <div class="sub-row sub-head" aria-hidden="true"><span>Topic</span><span>Schema</span><span></span></div>
          {#each vm.kafka.topics as topic (topic.name)}
            <div class="sub-row">
              <button class="kafka-topic-name" type="button" aria-expanded={expanded === topic.name} aria-label={'Partitions and offsets for ' + topic.name} onclick={() => expanded = expanded === topic.name ? '' : topic.name}>
                <Chevron direction="right" open={expanded === topic.name} /><span>{topic.name}</span>{#if topic.partitions || topic.startOffset || topic.endOffset || topic.keySchemaPath}<span class="topic-bounds-dot" aria-hidden="true"></span>{/if}
              </button>
              <SchemaPathField kinds={['asyncapi', 'proto']} value={topic.schemaPath ?? ''} onchange={value => linkTopicSchema(topic, value)} ariaLabel={'Schema for ' + topic.name} dialogTitle="Choose an AsyncAPI, JSON Schema, Avro or Protobuf file" placeholder="Link schema" suggestions={vm.variableSuggestions} />
              <button class="btn btn-ghost btn-icon btn-sm" type="button" aria-label={'Remove ' + topic.name} onclick={() => toggle(topic.name)}><AddCloseIcon /></button>
            </div>
            {#if expanded === topic.name}
              <div class="bounds">
                <label><span>Partitions</span><input autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" class="field field-md" placeholder="All, or 0,1" bind:value={topic.partitions} /></label>
                <label><span>Start offset</span><input autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" class="field field-md" placeholder="From “Start from”" bind:value={topic.startOffset} /></label>
                <label><span>End offset (exclusive)</span><input autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" class="field field-md" placeholder="Unbounded" bind:value={topic.endOffset} /></label>
                {#if isSchemaFile(topic.schemaPath)}
                  <KafkaMessageType label="Message type" path={topic.schemaPath ?? ''} topic={topic.name} value={topic.schemaMessage ?? ''} onchange={value => topic.schemaMessage = value} />
                {/if}
                <div class="bounds-field"><span>Key schema</span><SchemaPathField kinds={['proto']} value={topic.keySchemaPath ?? ''} onchange={value => { topic.keySchemaPath = value; topic.keySchemaMessage = ''; }} ariaLabel={'Key schema for ' + topic.name} dialogTitle="Choose an Avro or Protobuf file" placeholder="Link .avsc or .proto" suggestions={vm.variableSuggestions} /></div>
                {#if isSchemaFile(topic.keySchemaPath)}
                  <KafkaMessageType label="Key type" path={topic.keySchemaPath ?? ''} value={topic.keySchemaMessage ?? ''} onchange={value => topic.keySchemaMessage = value} />
                {/if}
              </div>
            {/if}
          {/each}
        </div>
      {/if}
      <form class="add-topic" onsubmit={e => { e.preventDefault(); addTopic(); }}>
        <input autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" aria-label="Topic name or pattern" class="field field-md" placeholder="Add topic name or ^pattern" bind:value={newTopic} />
        <button class="btn btn-secondary btn-sm" type="submit" disabled={!newTopic.trim()}>Add</button>
      </form>
      <div class="pane-head options-head"><strong>Consumer options</strong></div>
      <div class="options">
        <span class="option-label">Start from</span>
        <div class="option-controls">
          <Select ariaLabel="Start from" size="md" floating bind:value={vm.kafka.startFrom} options={choices(['earliest', 'latest', 'offset', 'timestamp'])} />
          {#if vm.kafka.startFrom === 'offset' || vm.kafka.startFrom === 'timestamp'}
            <input autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" class="field field-md" aria-label="Start value" placeholder={vm.kafka.startFrom === 'offset' ? 'Offset' : 'RFC 3339 or Unix ms'} bind:value={vm.kafka.startValue} />
          {/if}
        </div>
        <span class="option-label">Stop after</span>
        <div class="option-controls">
          <Select ariaLabel="Stop after" size="md" floating bind:value={vm.kafka.stopAfter} onChange={changeStop} options={[{ value: 'records', label: 'Record count' }, { value: 'duration', label: 'Duration' }, { value: 'idle', label: 'Idle time' }, { value: 'match', label: 'Matching record' }, { value: 'timestamp', label: 'Timestamp' }]} />
          {#if vm.kafka.stopAfter !== 'match'}<input autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" class="field field-md stop-value" aria-label="Stop value" placeholder={vm.kafka.stopAfter === 'timestamp' ? 'RFC 3339 or Unix ms' : ''} bind:value={vm.kafka.stopValue} />{/if}
          {#if vm.kafka.stopAfter !== 'timestamp' && vm.kafka.stopAfter !== 'match'}<span class="option-unit">{vm.kafka.stopAfter === 'records' ? 'records' : 'ms'}</span>{/if}
        </div>
      </div>
      {#if vm.kafka.stopAfter === 'match'}<StopMatchFields example="key" bind:stopField={vm.kafka.stopField} bind:stopValue={vm.kafka.stopValue} />{/if}
    </section>
  </div>
{:else}
  <div class="kafka-producer">
    <div class="producer-fields">
      <label class="topic-field"><span>Topic</span><VariableInput ariaLabel="Producer topic" pickerOptions={kafkaDiscovery.topics} pickerLabel="Broker topics" className="field field-input" bind:value={vm.kafka.topic} suggestions={vm.variableSuggestions} placeholder="Topic name" /></label>
      <label><span>Partition</span><input autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" class="field field-input" aria-label="Producer partition" bind:value={vm.kafka.partition} placeholder="Auto" /></label>
      <label><span>Timestamp</span><VariableInput ariaLabel="Producer timestamp" className="field field-input" bind:value={vm.kafka.timestamp} suggestions={vm.variableSuggestions} placeholder="Broker time" /></label>
      <div class="field-group"><span>Acks</span><Select ariaLabel="Acknowledgements" floating bind:value={vm.kafka.acks} options={[{ value: 'all', label: 'All replicas' }, { value: 'leader', label: 'Leader only' }, { value: 'none', label: 'None' }]} /></div>
      <div class="field-group key-field"><span>Key</span>
        <div class="key-controls">
          <Select ariaLabel="Key format" floating bind:value={vm.kafka.keyFormat} options={[{ value: 'text', label: 'Text' }, { value: 'json', label: 'JSON' }, { value: 'hex', label: 'Hex' }, { value: 'base64', label: 'Base64' }, ...KAFKA_REGISTRY_FORMATS]} />
          <VariableInput ariaLabel="Message key" className="field field-input" bind:value={vm.kafka.key} suggestions={vm.variableSuggestions} placeholder="No key" />
        </div>
      </div>
    </div>
    {#if isRegistryFormat(vm.kafka.keyFormat)}<KafkaSchemaPicker forKey />{/if}
    <div class="body-editor-toolbar message-tools">
      <Select size="sm" floating ariaLabel="Message format" bind:value={vm.kafka.format} options={[{ value: 'json', label: 'JSON' }, { value: 'text', label: 'Text' }, { value: 'hex', label: 'Hex' }, { value: 'base64', label: 'Base64' }, ...KAFKA_REGISTRY_FORMATS, { value: 'tombstone', label: 'Tombstone (null)' }]} />
      <BeautifyButton onbeautify={() => editorRef?.format()} beautified={formatFlash.active} disabled={!jsonMessage} title="Beautify message" />
      <div class="message-actions">
        {#key vm.activeRequestId}
          <SavedPayloadMenu noun="message" items={vm.kafka.savedMessages} summary={savedSummary} {suggestName} {saveProblem}
            onSave={saveMessage} onLoad={loadMessage} onSend={id => void sendSaved(id)} onRemove={removeMessage} canSend={Boolean(vm.url.trim()) && !vm.loading}
            search={filterSaved} searchFrom={SAVED_MESSAGES_SEARCH_FROM} maxShown={SAVED_MESSAGES_MAX} />
        {/key}
        {#if !isRegistryFormat(vm.kafka.format)}
          <span class="schema-label">Schema</span>
          <SchemaPathField kinds={['asyncapi']} bind:value={vm.kafka.schemaPath} ariaLabel="Message schema" dialogTitle="Choose AsyncAPI or JSON Schema" placeholder="Link schema" suggestions={vm.variableSuggestions} />
        {/if}
      </div>
    </div>
    {#if isRegistryFormat(vm.kafka.format)}<KafkaSchemaPicker />{/if}
    <div class="message-value">
      {#if vm.kafka.format === 'tombstone'}<p class="tombstone-note">The record is sent with a null value. Compacted topics delete the key.</p>{:else}
      <CodeEditor bind:this={editorRef} viewStateKey={vm.activeRequestId ? `kafka-msg:${vm.activeRequestId}` : ''} onformat={formatFlash.show} bind:value={vm.bodyContent} placeholder={messagePlaceholder(jsonMessage ? 'json' : vm.kafka.format)} language={jsonMessage ? 'json' : 'text'} fillHeight compact testId="kafka-message-editor" ariaLabel="Kafka message value" variableSuggestions={vm.variableSuggestions} />
      {/if}
    </div>
  </div>
{/if}

<style>
  .kafka-producer, .kafka-consume { width: 100%; height: 100%; min-height: 0; color: var(--text); }
  .kafka-producer { display: flex; flex-direction: column; overflow: auto; }
  .producer-fields { display: grid; grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr)); align-items: start; gap: var(--space-2) var(--space-3); padding: var(--space-3); }
  .producer-fields > label, .field-group { display: grid; gap: var(--space-1); min-width: 0; }
  .topic-field, .key-field { grid-column: span 2; }
  .producer-fields > label > span, .field-group > span, .bounds label > span, .bounds-field > span, .option-label, .schema-label { color: var(--text-2); font-size: var(--text-caption); }
  .producer-fields input, .bounds input { width: 100%; min-width: 0; }
  .key-controls { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: var(--space-1-5); }
  .tombstone-note { margin: var(--space-3); color: var(--text-2); font-size: var(--text-label); }
  .message-tools { justify-content: flex-start; gap: var(--space-2); }
  .message-actions { display: flex; align-items: center; gap: var(--space-2); min-width: 0; margin-inline-start: auto; }
  .message-value { display: flex; flex: 1; flex-direction: column; min-height: 4rem; }
  .kafka-consume { display: grid; grid-template-columns: minmax(12rem, 2fr) minmax(0, 3fr); container-type: size; }
  section { display: flex; flex-direction: column; gap: var(--space-2); min-width: 0; min-height: 0; padding: var(--space-2-5) var(--space-3); overflow: auto; }
  section > :global(*) { flex-shrink: 0; }
  .broker-topics { overflow: hidden; }
  .broker-topics > :global(.topic-list) { flex: 1 1 0; min-height: 4rem; }
  section + section { border-inline-start: 0.0625rem solid var(--border); }
  .pane-head { display: flex; align-items: center; gap: var(--space-2); font-size: var(--text-label); }
  .pane-meta { padding: 0 var(--space-1-5); border-radius: var(--radius-sm); background: var(--elevated); color: var(--text-3); font-size: var(--text-micro); }
  .pane-empty { margin: 0; padding: var(--space-2) 0; color: var(--text-3); font-size: var(--text-caption); }
  .topic-option { display: flex; align-items: center; gap: var(--space-2); height: 1.875rem; padding-inline: var(--space-1); border-radius: var(--radius-sm); font-size: var(--text-label); cursor: pointer; }
  .topic-option > span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .topic-option:hover { background: var(--hover); }
  .sub-table { display: flex; flex-direction: column; border: 0.0625rem solid var(--border-subtle); border-radius: var(--radius-md); }
  .sub-row { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) 1.75rem; align-items: center; gap: var(--space-2); min-height: 2rem; padding-inline: var(--space-1-5); font-size: var(--text-label); }
  .sub-row + .sub-row, .bounds + .sub-row, .bounds { border-top: 0.0625rem solid var(--border-subtle); }
  .bounds:last-child { border-radius: 0 0 calc(var(--radius-md) - 0.0625rem) calc(var(--radius-md) - 0.0625rem); }
  .sub-head { min-height: 1.625rem; color: var(--text-3); font-size: var(--text-micro); font-weight: var(--weight-medium); }
  .kafka-topic-name { display: flex; align-items: center; gap: var(--space-1-5); min-width: 0; height: 1.75rem; padding: 0 var(--space-1); border: none; border-radius: var(--radius-sm); background: transparent; color: var(--text); font: inherit; text-align: start; cursor: pointer; }
  .kafka-topic-name:hover { background: var(--hover); }
  .kafka-topic-name > span:not(.topic-bounds-dot) { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .kafka-topic-name :global(.chevron) { flex: none; color: var(--text-3); transition: transform var(--dur-fast); }
  .kafka-topic-name :global(.chevron.open) { transform: rotate(90deg); }
  .topic-bounds-dot { flex: none; width: 0.375rem; height: 0.375rem; border-radius: 50%; background: var(--accent); }
  .bounds { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-2); padding: var(--space-2) var(--space-2-5); background: var(--surface); }
  .bounds label, .bounds-field { display: grid; align-content: start; gap: var(--space-1); min-width: 0; }
  .add-topic { display: flex; gap: var(--space-2); align-items: center; }
  .add-topic input { flex: 1; min-width: 0; }
  .options-head { margin-top: var(--space-2); }
  .options { display: grid; grid-template-columns: auto minmax(0, 1fr); align-items: center; gap: var(--space-2) var(--space-3); }
  .option-controls { display: flex; align-items: center; gap: var(--space-2); min-width: 0; }
  .option-controls input { flex: 1; min-width: 0; max-width: 14rem; }
  .option-unit { color: var(--text-3); font-size: var(--text-caption); }
  @container (max-width: 40rem) {
    .kafka-consume { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(9rem, 2fr) minmax(0, 3fr); }
    section + section { border-inline-start: none; border-top: 0.0625rem solid var(--border); }
  }
</style>
