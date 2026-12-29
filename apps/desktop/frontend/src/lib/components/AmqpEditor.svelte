<script lang="ts">
  import type { AmqpSavedMessage } from '../amqp';
  import { messagePlaceholder } from '../bodyTemplates';
  import CodeEditor from '../CodeEditor.svelte';
  import { FormatFlash } from '../formatFlash.svelte';
  import { SAVED_MESSAGES_MAX, SAVED_MESSAGES_SEARCH_FROM, savedMessageProblem, uniqueSavedMessageName } from '../savedMessages';
  import { editorVm } from '../stores/editorVm';
  import { networkStore } from '../stores/network.svelte';
  import { sslVerificationNote } from '../network';
  import { tabListKeyboard } from '../a11y';
  import AddCloseIcon from './AddCloseIcon.svelte';
  import BeautifyButton from './BeautifyButton.svelte';
  import ClientCertSetting from './ClientCertSetting.svelte';
  import SavedPayloadMenu from './SavedPayloadMenu.svelte';
  import Select from './Select.svelte';
  import SettingRow from './SettingRow.svelte';
  import StopMatchFields from './StopMatchFields.svelte';
  import Switch from './Switch.svelte';
  import VariableInput from './VariableInput.svelte';

  const vm = editorVm();
  const formatFlash = new FormatFlash();

  const PROPERTIES = [
    { key: 'contentType', label: 'Content type', placeholder: 'From the message format' },
    { key: 'messageId', label: 'Message ID', placeholder: 'None' },
    { key: 'correlationId', label: 'Correlation ID', placeholder: 'None' },
    { key: 'messageType', label: 'Type', placeholder: 'None' },
    { key: 'appId', label: 'App ID', placeholder: 'None' },
    { key: 'expiration', label: 'Expiration, ms', placeholder: 'Never' },
    { key: 'priority', label: 'Priority', placeholder: '0' },
  ] as const;

  let editorRef = $state<CodeEditor>();
  let newKey = $state('');

  $effect(() => {
    vm.activeRequestId;
    newKey = '';
  });

  let fromQueue = $derived(vm.amqp.source === 'queue');
  let browsing = $derived(fromQueue && vm.amqp.read !== 'take');
  let stopOptions = $derived(browsing
    ? [{ value: 'records', label: 'Message count' }, { value: 'match', label: 'Matching message' }, { value: 'end', label: 'End of queue' }]
    : [{ value: 'records', label: 'Message count' }, { value: 'duration', label: 'Duration' }, { value: 'idle', label: 'Idle time' }, { value: 'match', label: 'Matching message' }]);

  function resetStop() {
    if (vm.amqp.stopAfter === 'match') return;
    vm.amqp.stopAfter = 'records';
    vm.amqp.stopValue = '100';
  }

  function setSource(source: string) {
    if (vm.amqp.source === source) return;
    vm.amqp.source = source;
    resetStop();
  }

  function changeStop(value: string) {
    vm.amqp.stopValue = value === 'records' ? '100' : value === 'end' || value === 'match' ? '' : '5000';
  }

  function addKey() {
    const key = newKey.trim();
    newKey = '';
    if (key && !vm.amqp.bindingKeys.includes(key)) vm.amqp.bindingKeys = [...vm.amqp.bindingKeys, key];
  }

  function removeKey(index: number) {
    vm.amqp.bindingKeys = vm.amqp.bindingKeys.filter((_, i) => i !== index);
  }

  function savedSummary(message: AmqpSavedMessage) {
    const preview = message.value.replace(/\s+/g, ' ').trim();
    const value = preview.length > 60 ? `${preview.slice(0, 59)}…` : preview || 'Empty message';
    return [message.exchange, message.routingKey, value].filter(Boolean).join(' · ');
  }

  function suggestName() {
    return uniqueSavedMessageName(`Message ${vm.amqp.savedMessages.length + 1}`, vm.amqp.savedMessages.map(({ id, name }) => ({ id, name })));
  }

  function saveProblem(name: string) {
    const problem = savedMessageProblem(vm.amqp.savedMessages.length, new TextEncoder().encode(vm.bodyContent).length);
    if (problem) return problem;
    return vm.amqp.savedMessages.some(item => item.name.toLowerCase() === name.toLowerCase()) ? 'A saved message with this name already exists.' : '';
  }

  function saveMessage(name: string) {
    const { exchange, routingKey, format } = vm.amqp;
    const message: AmqpSavedMessage = { id: `amqp-msg-${Date.now().toString(36)}`, name, exchange, routingKey, value: vm.bodyContent, format };
    vm.amqp.savedMessages = [...vm.amqp.savedMessages, message];
    return message.id;
  }

  function loadMessage(id: string) {
    const message = vm.amqp.savedMessages.find(item => item.id === id);
    if (!message) return;
    Object.assign(vm.amqp, { exchange: message.exchange, routingKey: message.routingKey, format: message.format });
    vm.bodyContent = message.value;
  }

  async function sendSaved(id: string) {
    if (vm.loading) return;
    loadMessage(id);
    await vm.runActiveRequest();
  }

  function filterSaved(items: AmqpSavedMessage[], query: string) {
    const needle = query.trim().toLowerCase();
    return needle ? items.filter(item => [item.name, item.exchange, item.routingKey, item.value].join('\n').toLowerCase().includes(needle)) : items;
  }
</script>

{#if vm.requestTab === 'settings'}
  <div class="settings-section">
    <div class="settings-header">
      <div>
        <span class="settings-title">Connection</span>
        <span class="settings-subtitle">How Kurlo connects to RabbitMQ for this request.</span>
      </div>
    </div>
    <div class="settings-list">
      <SettingRow title="Request timeout" description="How long to wait for the connection and for a confirmation or a reply. Consume then listens until its stop condition. 0 waits indefinitely." note={vm.collectionSettingDefaultNote('timeoutMs')} noteMuted={!vm.collectionSettingIsInherited('timeoutMs')}>
        <span class="setting-inline-number">
          <input class="field setting-number" type="number" min="0" step="1000" bind:value={vm.timeoutMs} oninput={() => vm.markRequestSettingOverride('timeoutMs')} />
          <span>ms</span>
        </span>
      </SettingRow>
      <SettingRow title="Verify server certificate" description="For amqps:// addresses, check the broker certificate against trusted authorities." note={sslVerificationNote(networkStore.skipTLSVerification, vm.collectionSettingDefaultNote('enableSSLVerification'))} noteMuted={!networkStore.skipTLSVerification && !vm.collectionSettingIsInherited('enableSSLVerification')}>
        <Switch bind:checked={vm.enableSSLVerification} onchange={() => vm.markRequestSettingOverride('enableSSLVerification')} />
      </SettingRow>
      <ClientCertSetting description="Present a client certificate when the broker requires mutual TLS or signs you in with it." />
      <SettingRow title="Temporary queue prefix" description="Name prefix of the queue Kurlo creates to watch an exchange, when the account may use only certain names.">
        <span class="queue-prefix"><VariableInput ariaLabel="Temporary queue prefix" className="field field-md" bind:value={vm.amqp.queuePrefix} suggestions={vm.variableSuggestions} placeholder="Named by the broker" /></span>
      </SettingRow>
    </div>
  </div>
{:else if vm.requestTab === 'properties'}
  <div class="amqp-pane">
    <div class="amqp-fields">
      {#each PROPERTIES as { key, label, placeholder } (key)}
        <label><span>{label}</span><VariableInput ariaLabel={label} className="field field-input" bind:value={vm.amqp[key]} suggestions={vm.variableSuggestions} placeholder={key === 'correlationId' && vm.amqp.mode === 'request' ? 'Generated' : placeholder} /></label>
      {/each}
    </div>
    <label class="check-label"><input class="check" type="checkbox" bind:checked={() => !vm.amqp.transient, value => { vm.amqp.transient = !value; }} /> Persistent</label>
    <p class="amqp-hint">A persistent message in a durable queue survives a broker restart.</p>
  </div>
{:else if vm.amqp.mode === 'consume'}
  <div class="amqp-pane">
    <div class="segmented source" role="tablist" aria-label="Read from" use:tabListKeyboard>
      {#each [['exchange', 'Exchange'], ['queue', 'Queue']] as [id, label] (id)}
        <button class="segmented-item" class:active={fromQueue === (id === 'queue')} role="tab" type="button" aria-selected={fromQueue === (id === 'queue')} tabindex={fromQueue === (id === 'queue') ? 0 : -1} onclick={() => setSource(id)}>{label}</button>
      {/each}
    </div>
    {#if fromQueue}
      <div class="amqp-fields">
        <label class="wide-field"><span>Queue</span><VariableInput ariaLabel="Queue" className="field field-input" bind:value={vm.amqp.queue} suggestions={vm.variableSuggestions} placeholder="orders" /></label>
        <div class="field-group"><span>Reading</span><Select ariaLabel="Reading" floating bind:value={vm.amqp.read} onChange={resetStop} options={[{ value: 'browse', label: 'Browse and return' }, { value: 'take', label: 'Take and remove' }]} /></div>
      </div>
      {#if browsing}
        <p class="amqp-hint">Messages go back to the queue marked as redelivered. Before RabbitMQ 4.3, a quorum queue drops a message after about 20 reads.</p>
      {:else}
        <p class="amqp-hint amqp-warning">Removes the messages from the queue, so your services will not get them.</p>
      {/if}
    {:else}
      <p class="amqp-hint">Shows copies of messages published while you are listening. Your services still get theirs.</p>
      <div class="amqp-fields">
        <label class="wide-field"><span>Exchange</span><VariableInput ariaLabel="Exchange" className="field field-input" bind:value={vm.amqp.exchange} suggestions={vm.variableSuggestions} placeholder="orders" /></label>
      </div>
      <section class="binding-keys" aria-label="Binding keys">
        <span class="amqp-label">Binding keys</span>
        {#each vm.amqp.bindingKeys as _, index (index)}
          <div class="key-row">
            <VariableInput ariaLabel={`Binding key ${index + 1}`} className="field field-input" bind:value={vm.amqp.bindingKeys[index]} suggestions={vm.variableSuggestions} />
            <button class="btn btn-ghost btn-icon btn-sm" type="button" aria-label={`Remove binding key ${index + 1}`} onclick={() => removeKey(index)}><AddCloseIcon /></button>
          </div>
        {/each}
        <form class="key-row" onsubmit={event => { event.preventDefault(); addKey(); }} onfocusout={event => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) addKey(); }}>
          <input autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" aria-label="New binding key" class="field field-input" placeholder="All messages, or add a key, e.g. order.*" bind:value={newKey} />
          <button class="btn btn-secondary btn-sm" type="submit" disabled={!newKey.trim()}>Add</button>
        </form>
        <p class="amqp-hint">In a topic exchange, <code>*</code> matches one word and <code>#</code> any number of them. A direct exchange needs the exact key.</p>
      </section>
    {/if}
    <div class="amqp-fields">
      <div class="field-group"><span>Stop after</span><Select ariaLabel="Stop after" floating bind:value={vm.amqp.stopAfter} onChange={changeStop} options={stopOptions} /></div>
      {#if vm.amqp.stopAfter !== 'end' && vm.amqp.stopAfter !== 'match'}
        <label><span>{vm.amqp.stopAfter === 'records' ? 'Messages' : 'Milliseconds'}</span><VariableInput ariaLabel="Stop value" className="field field-input" bind:value={vm.amqp.stopValue} suggestions={vm.variableSuggestions} /></label>
      {/if}
    </div>
    {#if vm.amqp.stopAfter === 'match'}<StopMatchFields example="routingKey" bind:stopField={vm.amqp.stopField} bind:stopValue={vm.amqp.stopValue} />{/if}
  </div>
{:else}
  <div class="amqp-sender">
    <div class="amqp-fields sender-fields">
      <label><span>Exchange</span><VariableInput ariaLabel="Exchange" className="field field-input" bind:value={vm.amqp.exchange} suggestions={vm.variableSuggestions} placeholder="Default exchange" /></label>
      <label class="wide-field"><span>{vm.amqp.exchange.trim() ? 'Routing key' : 'Routing key (queue name)'}</span><VariableInput ariaLabel="Routing key" className="field field-input" bind:value={vm.amqp.routingKey} suggestions={vm.variableSuggestions} placeholder={vm.amqp.exchange.trim() ? 'order.created' : 'orders'} /></label>
    </div>
    <div class="body-editor-toolbar message-tools">
      <Select size="sm" floating ariaLabel="Message format" bind:value={vm.amqp.format} options={[{ value: 'json', label: 'JSON' }, { value: 'text', label: 'Text' }, { value: 'hex', label: 'Hex' }, { value: 'base64', label: 'Base64' }]} />
      <BeautifyButton onbeautify={() => editorRef?.format()} beautified={formatFlash.active} disabled={vm.amqp.format !== 'json'} title="Beautify message" />
      <div class="message-actions">
        {#key vm.activeRequestId}
          <SavedPayloadMenu noun="message" items={vm.amqp.savedMessages} summary={savedSummary} {suggestName} {saveProblem}
            onSave={saveMessage} onLoad={loadMessage} onSend={id => void sendSaved(id)} onRemove={id => { vm.amqp.savedMessages = vm.amqp.savedMessages.filter(item => item.id !== id); }} canSend={Boolean(vm.url.trim()) && !vm.loading}
            search={filterSaved} searchFrom={SAVED_MESSAGES_SEARCH_FROM} maxShown={SAVED_MESSAGES_MAX} />
        {/key}
      </div>
    </div>
    <div class="message-value">
      <CodeEditor bind:this={editorRef} viewStateKey={vm.activeRequestId ? `amqp-msg:${vm.activeRequestId}` : ''} onformat={formatFlash.show} bind:value={vm.bodyContent} placeholder={messagePlaceholder(vm.amqp.format)} language={vm.amqp.format === 'json' ? 'json' : 'text'} fillHeight compact testId="amqp-message-editor" ariaLabel="RabbitMQ message" variableSuggestions={vm.variableSuggestions} />
    </div>
  </div>
{/if}

<style>
  .amqp-sender, .amqp-pane { width: 100%; height: 100%; min-height: 0; color: var(--text); }
  .amqp-sender { display: flex; flex-direction: column; overflow: auto; }
  .amqp-pane { display: flex; flex-direction: column; align-items: stretch; gap: var(--space-3); padding: var(--space-3); overflow: auto; }
  .amqp-pane > :global(*) { flex-shrink: 0; }
  .source { align-self: flex-start; }
  .amqp-fields { display: grid; grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr)); align-items: start; gap: var(--space-2) var(--space-3); }
  .sender-fields { padding: var(--space-3); }
  .amqp-fields > label, .field-group { display: grid; gap: var(--space-1); min-width: 0; }
  .wide-field { grid-column: span 2; }
  .amqp-fields > label > span, .field-group > span, .amqp-label { color: var(--text-2); font-size: var(--text-caption); }
  .binding-keys { display: flex; flex-direction: column; gap: var(--space-1-5); min-width: 0; }
  .key-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: var(--space-2); }
  .amqp-hint { margin: 0; color: var(--text-3); font-size: var(--text-label); }
  .amqp-hint code { font-family: var(--font-mono); }
  .amqp-warning { color: var(--warning); }
  .queue-prefix { width: 14rem; max-width: 100%; }
  .message-tools { justify-content: flex-start; gap: var(--space-2); }
  .message-actions { display: flex; align-items: center; gap: var(--space-2); min-width: 0; margin-inline-start: auto; }
  .message-value { display: flex; flex: 1; flex-direction: column; min-height: 4rem; }
</style>
