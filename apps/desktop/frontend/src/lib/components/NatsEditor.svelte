<script lang="ts">
  import { messagePlaceholder } from '../bodyTemplates';
  import CodeEditor from '../CodeEditor.svelte';
  import { FormatFlash } from '../formatFlash.svelte';
  import type { NatsSavedMessage } from '../nats';
  import { natsSchemaSelection, savedNatsSchema } from '../nats';
  import { SAVED_MESSAGES_MAX, SAVED_MESSAGES_SEARCH_FROM, savedMessageProblem, uniqueSavedMessageName } from '../savedMessages';
  import { editorVm } from '../stores/editorVm';
  import { natsDiscovery, natsImport } from '../stores/nats.svelte';
  import { tabListKeyboard } from '../a11y';
  import AddCloseIcon from './AddCloseIcon.svelte';
  import BeautifyButton from './BeautifyButton.svelte';
  import ClientCertSetting from './ClientCertSetting.svelte';
  import NatsContextPicker from './NatsContextPicker.svelte';
  import NatsSchemaFields from './NatsSchemaFields.svelte';
  import SavedPayloadMenu from './SavedPayloadMenu.svelte';
  import Select from './Select.svelte';
  import SettingRow from './SettingRow.svelte';
  import StopMatchFields from './StopMatchFields.svelte';
  import Switch from './Switch.svelte';
  import VariableInput from './VariableInput.svelte';

  const vm = editorVm();
  const formatFlash = new FormatFlash();

  const START_OPTIONS = [
    { value: 'all', label: 'First message' }, { value: 'new', label: 'New messages only' }, { value: 'last', label: 'Last messages' },
    { value: 'lastPerSubject', label: 'Last per subject' }, { value: 'sequence', label: 'Sequence' }, { value: 'time', label: 'Time' },
  ];
  const START_VALUES: Record<string, { label: string; placeholder: string; initial: string }> = {
    last: { label: 'Message count', placeholder: '100', initial: '100' },
    sequence: { label: 'Start sequence', placeholder: '1', initial: '' },
    time: { label: 'Start time', placeholder: 'RFC 3339 or Unix ms', initial: '' },
  };

  let editorRef = $state<CodeEditor>();
  let newSubject = $state('');

  $effect(() => {
    vm.activeRequestId;
    newSubject = '';
  });

  let live = $derived(vm.nats.source !== 'stream');
  let jsonMessage = $derived(vm.nats.format === 'json' || vm.nats.format === 'protobuf');
  let streamNames = $derived(natsDiscovery.found.streams.map(stream => stream.name));
  let streamSubjects = $derived(natsDiscovery.found.streams.filter(stream => live || !vm.nats.stream || stream.name === vm.nats.stream).flatMap(stream => stream.subjects));
  let listenSubjects = $derived([...new Set([...(live ? natsDiscovery.found.endpoints.map(endpoint => endpoint.subject) : []), ...streamSubjects])]);
  let sendSubjects = $derived([...new Set([...natsDiscovery.found.endpoints.map(endpoint => endpoint.subject), ...streamSubjects])].filter(subject => !/(^|\.)[*>]($|\.)/.test(subject)));
  let stopOptions = $derived([
    ...(live ? [] : [{ value: 'end', label: 'End of stream' }]),
    { value: 'records', label: 'Message count' }, { value: 'duration', label: 'Duration' }, { value: 'idle', label: 'Idle time' }, { value: 'match', label: 'Matching message' },
  ]);
  let startValue = $derived(START_VALUES[vm.nats.startFrom]);

  function setSource(source: string) {
    if (vm.nats.source === source) return;
    vm.nats.source = source;
    if (vm.nats.stopAfter === 'match') return;
    vm.nats.stopAfter = source === 'stream' ? 'end' : 'records';
    vm.nats.stopValue = source === 'stream' ? '' : '100';
  }

  function changeStop(value: string) {
    vm.nats.stopValue = value === 'records' ? '100' : value === 'end' || value === 'match' ? '' : '5000';
  }

  function addSubject() {
    const subject = newSubject.trim();
    newSubject = '';
    if (subject && !vm.nats.subjects.includes(subject)) vm.nats.subjects = [...vm.nats.subjects, subject];
  }

  function removeSubject(index: number) {
    vm.nats.subjects = vm.nats.subjects.filter((_, i) => i !== index);
  }

  function savedSummary(message: NatsSavedMessage) {
    const preview = message.value.replace(/\s+/g, ' ').trim();
    const value = preview.length > 60 ? `${preview.slice(0, 59)}…` : preview || 'Empty message';
    return message.subject ? `${message.subject} · ${value}` : value;
  }

  function suggestName() {
    return uniqueSavedMessageName(`Message ${vm.nats.savedMessages.length + 1}`, vm.nats.savedMessages.map(({ id, name }) => ({ id, name })));
  }

  function saveProblem(name: string) {
    const problem = savedMessageProblem(vm.nats.savedMessages.length, new TextEncoder().encode(vm.bodyContent).length);
    if (problem) return problem;
    return vm.nats.savedMessages.some(item => item.name.toLowerCase() === name.toLowerCase()) ? 'A saved message with this name already exists.' : '';
  }

  function saveMessage(name: string) {
    const message: NatsSavedMessage = { id: `nats-msg-${Date.now().toString(36)}`, name, subject: vm.nats.subject, value: vm.bodyContent, format: vm.nats.format, ...savedNatsSchema(vm.nats) };
    vm.nats.savedMessages = [...vm.nats.savedMessages, message];
    return message.id;
  }

  function loadMessage(id: string) {
    const message = vm.nats.savedMessages.find(item => item.id === id);
    if (!message) return;
    Object.assign(vm.nats, { subject: message.subject, format: message.format, ...(message.format === 'protobuf' ? natsSchemaSelection(message) : {}) });
    vm.bodyContent = message.value;
  }

  async function sendSaved(id: string) {
    if (vm.loading) return;
    loadMessage(id);
    await vm.runActiveRequest();
  }

  function filterSaved(items: NatsSavedMessage[], query: string) {
    const needle = query.trim().toLowerCase();
    return needle ? items.filter(item => [item.name, item.subject, item.value].join('\n').toLowerCase().includes(needle)) : items;
  }
</script>

{#snippet importNotice()}
  {#if natsImport.requestId === vm.activeRequestId && (natsImport.error || natsImport.notes.length)}
    <div class="import-notice" class:failed={natsImport.error} role="status">
      <div class="import-text">
        {#if natsImport.error}<p>{natsImport.error}</p>{:else}
          <strong>Imported “{natsImport.name}”. Check these settings:</strong>
          {#each natsImport.notes as note (note)}<p>{note}</p>{/each}
        {/if}
      </div>
      <button class="btn btn-ghost btn-icon btn-sm" type="button" aria-label="Dismiss" onclick={() => { natsImport.requestId = ''; }}><AddCloseIcon /></button>
    </div>
  {/if}
{/snippet}

{#if vm.requestTab === 'settings'}
  <div class="settings-section">
    <div class="settings-header">
      <div>
        <span class="settings-title">Connection</span>
        <span class="settings-subtitle">How Kurlo connects to the NATS server for this request.</span>
      </div>
    </div>
    {@render importNotice()}
    <div class="settings-list">
      <NatsContextPicker setting />
      <SettingRow title="Request timeout" description="How long to wait for the connection and for a reply or an acknowledgement. Subscribe then listens until its stop condition. 0 waits indefinitely." note={vm.collectionSettingDefaultNote('timeoutMs')} noteMuted={!vm.collectionSettingIsInherited('timeoutMs')}>
        <span class="setting-inline-number">
          <input class="field setting-number" type="number" min="0" step="1000" bind:value={vm.timeoutMs} oninput={() => vm.markRequestSettingOverride('timeoutMs')} />
          <span>ms</span>
        </span>
      </SettingRow>
      <SettingRow title="Verify server certificate" description="When the server uses TLS, check its certificate against trusted authorities." note={vm.collectionSettingDefaultNote('enableSSLVerification')} noteMuted={!vm.collectionSettingIsInherited('enableSSLVerification')}>
        <Switch bind:checked={vm.enableSSLVerification} onchange={() => vm.markRequestSettingOverride('enableSSLVerification')} />
      </SettingRow>
      <ClientCertSetting description="Present a client certificate when the server requires mutual TLS." />
      <SettingRow title="TLS handshake first" description="Start TLS before the server introduces itself. Turn on only for servers set up with handshake_first.">
        <Switch aria-label="TLS handshake first" bind:checked={vm.nats.handshakeFirst} />
      </SettingRow>
      <SettingRow title="Inbox prefix" description="Subject prefix for replies, when the account may not use _INBOX.">
        <span class="inbox-prefix"><VariableInput ariaLabel="Inbox prefix" className="field field-md" bind:value={vm.nats.inboxPrefix} suggestions={vm.variableSuggestions} placeholder="_INBOX" /></span>
      </SettingRow>
    </div>
  </div>
{:else if vm.nats.mode === 'subscribe'}
  <div class="nats-subscribe">
    {@render importNotice()}
    <div class="segmented source" role="tablist" aria-label="Read from" use:tabListKeyboard>
      {#each [['live', 'Live subjects'], ['stream', 'JetStream stream']] as [id, label] (id)}
        <button class="segmented-item" class:active={(live ? 'live' : 'stream') === id} role="tab" type="button" aria-selected={(live ? 'live' : 'stream') === id} tabindex={(live ? 'live' : 'stream') === id ? 0 : -1} onclick={() => setSource(id)}>{label}</button>
      {/each}
    </div>
    <p class="nats-hint">{live ? 'Shows messages published while you are listening.' : 'Reads stored messages. Nothing is acknowledged or removed, and other consumers keep their position.'}</p>
    {#if !live}
      <div class="nats-fields">
        <label class="wide-field"><span>Stream</span><VariableInput ariaLabel="Stream" pickerOptions={streamNames} pickerLabel="Streams" className="field field-input" bind:value={vm.nats.stream} suggestions={vm.variableSuggestions} placeholder="Stream name" /></label>
        <div class="field-group"><span>Start from</span><Select ariaLabel="Start from" floating bind:value={vm.nats.startFrom} options={START_OPTIONS} onChange={value => { vm.nats.startValue = START_VALUES[value]?.initial ?? ''; }} /></div>
        {#if startValue}
          <label><span>{startValue.label}</span><VariableInput ariaLabel={startValue.label} className="field field-input" bind:value={vm.nats.startValue} suggestions={vm.variableSuggestions} placeholder={startValue.placeholder} /></label>
        {/if}
      </div>
    {/if}
    <section class="subjects" aria-label="Subjects">
      <span class="nats-label">{live ? 'Subjects' : 'Subject filters'}</span>
      {#each vm.nats.subjects as _, index (index)}
        <div class="subject-row">
          <VariableInput ariaLabel={`Subject ${index + 1}`} pickerOptions={listenSubjects} pickerLabel="Subjects on the server" className="field field-input" bind:value={vm.nats.subjects[index]} suggestions={vm.variableSuggestions} />
          <button class="btn btn-ghost btn-icon btn-sm" type="button" aria-label={`Remove subject ${index + 1}`} onclick={() => removeSubject(index)}><AddCloseIcon /></button>
        </div>
      {/each}
      <form class="subject-row" onsubmit={event => { event.preventDefault(); addSubject(); }} onfocusout={event => { if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) addSubject(); }}>
        <input autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false" aria-label="New subject" class="field field-input" placeholder={live ? 'Add subject, e.g. orders.>' : 'All subjects, or add a filter'} bind:value={newSubject} />
        <button class="btn btn-secondary btn-sm" type="submit" disabled={!newSubject.trim()}>Add</button>
      </form>
      <p class="nats-hint"><code>*</code> matches one part of a subject and <code>&gt;</code> matches the rest.</p>
    </section>
    <div class="nats-fields">
      <div class="field-group"><span>Stop after</span><Select ariaLabel="Stop after" floating bind:value={vm.nats.stopAfter} onChange={changeStop} options={stopOptions} /></div>
      {#if vm.nats.stopAfter !== 'end' && vm.nats.stopAfter !== 'match'}
        <label><span>{vm.nats.stopAfter === 'records' ? 'Messages' : 'Milliseconds'}</span><VariableInput ariaLabel="Stop value" className="field field-input" bind:value={vm.nats.stopValue} suggestions={vm.variableSuggestions} /></label>
      {/if}
      {#if live}
        <label class="wide-field"><span>Queue group</span><VariableInput ariaLabel="Queue group" className="field field-input" bind:value={vm.nats.queueGroup} suggestions={vm.variableSuggestions} placeholder="None" /></label>
      {/if}
    </div>
    {#if vm.nats.stopAfter === 'match'}<StopMatchFields example="subject" bind:stopField={vm.nats.stopField} bind:stopValue={vm.nats.stopValue} />{/if}
    <NatsSchemaFields />
    {#if live && vm.nats.queueGroup.trim()}
      <p class="nats-hint nats-warning">Kurlo joins this group and takes some of its messages away from your services.</p>
    {/if}
  </div>
{:else}
  <div class="nats-sender">
    {@render importNotice()}
    <div class="nats-fields sender-fields">
      <label class="wide-field"><span>Subject</span><VariableInput ariaLabel="Subject" pickerOptions={sendSubjects} pickerLabel="Subjects on the server" className="field field-input" bind:value={vm.nats.subject} suggestions={vm.variableSuggestions} placeholder="orders.get" /></label>
      {#if vm.nats.mode === 'publish'}
        <label><span>Message ID</span><VariableInput ariaLabel="Message ID" className="field field-input" bind:value={vm.nats.messageId} suggestions={vm.variableSuggestions} placeholder="None" /></label>
        <label class="check-label ack-field"><input class="check" type="checkbox" bind:checked={vm.nats.jetstream} /> Wait for JetStream ack</label>
      {:else}
        <div class="field-group"><span>Replies</span><Select ariaLabel="Replies" floating bind:value={vm.nats.replies} options={[{ value: 'first', label: 'First reply' }, { value: 'all', label: 'All replies' }]} /></div>
        {#if vm.nats.replies === 'all'}
          <label><span>Collect for, ms</span><VariableInput ariaLabel="Collect replies for" className="field field-input" bind:value={vm.nats.replyWaitMs} suggestions={vm.variableSuggestions} placeholder="1000" /></label>
        {/if}
      {/if}
    </div>
    <div class="body-editor-toolbar message-tools">
      <Select size="sm" floating ariaLabel="Message format" bind:value={vm.nats.format} options={[{ value: 'json', label: 'JSON' }, { value: 'text', label: 'Text' }, { value: 'hex', label: 'Hex' }, { value: 'base64', label: 'Base64' }, { value: 'protobuf', label: 'Protobuf' }]} />
      <BeautifyButton onbeautify={() => editorRef?.format()} beautified={formatFlash.active} disabled={!jsonMessage} title="Beautify message" />
      <div class="message-actions">
        {#key vm.activeRequestId}
          <SavedPayloadMenu noun="message" items={vm.nats.savedMessages} summary={savedSummary} {suggestName} {saveProblem}
            onSave={saveMessage} onLoad={loadMessage} onSend={id => void sendSaved(id)} onRemove={id => { vm.nats.savedMessages = vm.nats.savedMessages.filter(item => item.id !== id); }} canSend={Boolean(vm.url.trim()) && !vm.loading}
            search={filterSaved} searchFrom={SAVED_MESSAGES_SEARCH_FROM} maxShown={SAVED_MESSAGES_MAX} />
        {/key}
      </div>
    </div>
    {#if vm.nats.format === 'protobuf'}<NatsSchemaFields sending />{/if}
    <div class="message-value">
      <CodeEditor bind:this={editorRef} viewStateKey={vm.activeRequestId ? `nats-msg:${vm.activeRequestId}` : ''} onformat={formatFlash.show} bind:value={vm.bodyContent} placeholder={messagePlaceholder(jsonMessage ? 'json' : vm.nats.format)} language={jsonMessage ? 'json' : 'text'} fillHeight compact testId="nats-message-editor" ariaLabel="NATS message" variableSuggestions={vm.variableSuggestions} />
    </div>
  </div>
{/if}

<style>
  .nats-sender, .nats-subscribe { width: 100%; height: 100%; min-height: 0; color: var(--text); }
  .nats-sender { display: flex; flex-direction: column; overflow: auto; }
  .nats-subscribe { display: flex; flex-direction: column; align-items: stretch; gap: var(--space-3); padding: var(--space-3); overflow: auto; }
  .nats-subscribe > :global(*) { flex-shrink: 0; }
  .source { align-self: flex-start; }
  .nats-fields { display: grid; grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr)); align-items: start; gap: var(--space-2) var(--space-3); }
  .sender-fields { padding: var(--space-3); }
  .nats-fields > label:not(.check-label), .field-group { display: grid; gap: var(--space-1); min-width: 0; }
  .wide-field { grid-column: span 2; }
  .nats-fields > label > span, .field-group > span, .nats-label { color: var(--text-2); font-size: var(--text-caption); }
  .ack-field { align-self: end; min-height: var(--control-lg); }
  .subjects { display: flex; flex-direction: column; gap: var(--space-1-5); min-width: 0; }
  .subject-row { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: var(--space-2); }
  .nats-hint { margin: 0; color: var(--text-3); font-size: var(--text-label); }
  .nats-hint code { font-family: var(--font-mono); }
  .nats-warning { color: var(--warning); }
  .import-notice { display: flex; align-items: start; gap: var(--space-2); padding: var(--space-2) var(--space-3); border-bottom: 0.0625rem solid var(--border-subtle); background: var(--surface); color: var(--text-2); font-size: var(--text-label); }
  .import-notice.failed { color: var(--danger); }
  .import-text { display: grid; flex: 1; gap: var(--space-1); min-width: 0; overflow-wrap: anywhere; }
  .import-text p { margin: 0; }
  .inbox-prefix { width: 14rem; max-width: 100%; }
  .message-tools { justify-content: flex-start; gap: var(--space-2); }
  .message-actions { display: flex; align-items: center; gap: var(--space-2); min-width: 0; margin-inline-start: auto; }
  .message-value { display: flex; flex: 1; flex-direction: column; min-height: 4rem; }
</style>
