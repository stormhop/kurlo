<script lang="ts">
  import { resolveFilePathTemplate } from '../filePathField';
  import { editorVm } from '../stores/editorVm';
  import { prettyJson } from '../utils';
  import SchemaPathField from './SchemaPathField.svelte';
  import { specReferenceId } from '../apiSpecs';
  import { describeSchemaFile } from '../schemaFile';
  import Select from './Select.svelte';

  let { sending = false }: { sending?: boolean } = $props();

  const vm = editorVm();

  let messages = $state<string[]>([]);
  let error = $state('');
  let path = $derived(vm.nats.schemaPath);
  let resolved = $derived(resolveFilePathTemplate(path, vm.variableSuggestions));
  let file = $derived(resolved.unresolved ? '' : resolved.path);
  let wrongType = $derived(Boolean(file) && !specReferenceId(file) && !/\.proto$/i.test(file));
  let typed = $derived(messages.length > 1 || Boolean(vm.nats.schemaMessage));
  let messageOptions = $derived(typeOptions(messages.length > 1 ? 'Choose a type' : 'Default', vm.nats.schemaMessage));
  let replyOptions = $derived(typeOptions('Not decoded', vm.nats.replyMessage));

  function typeOptions(empty: string, chosen: string) {
    return [{ value: '', label: empty }, ...[...new Set([...messages, ...(chosen ? [chosen] : [])])].map(value => ({ value, label: value }))];
  }

  function describe(name: string) {
    const subject = sending ? vm.nats.subject : vm.nats.subjects[0] ?? '';
    return describeSchemaFile(file, name, resolveFilePathTemplate(subject, vm.variableSuggestions).path);
  }

  function problem(cause: unknown) {
    return String(cause).replace(/^Error: /, '');
  }

  $effect(() => {
    void [file, vm.activeRequestId];
    let current = true;
    messages = [];
    error = '';
    if (!file || wrongType) return;
    const timer = setTimeout(async () => {
      try {
        const found = await describe('');
        if (current) messages = found.messages ?? [];
      } catch (cause) {
        if (current) error = problem(cause);
      }
    }, 200);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  });

  function setPath(value: string) {
    if (value !== path) Object.assign(vm.nats, { schemaMessage: '', replyMessage: '' });
    vm.nats.schemaPath = value;
  }

  async function insertExample() {
    const requestId = vm.activeRequestId;
    try {
      const { example } = await describe(vm.nats.schemaMessage);
      if (vm.activeRequestId !== requestId) return;
      if (!example) {
        error = 'Choose the message type first.';
        return;
      }
      if (vm.bodyContent.trim() && !await vm.openConfirmDialog('Replace the message?', 'The example takes the place of the current message.', 'Replace')) return;
      if (vm.activeRequestId !== requestId) return;
      error = '';
      vm.bodyContent = prettyJson(example);
    } catch (cause) {
      if (vm.activeRequestId === requestId) error = problem(cause);
    }
  }
</script>

<div class="schema-fields" class:sending role="group" aria-label="Protobuf schema">
  <div class="schema-field schema-file">
    <span>{sending ? 'Schema' : 'Decode Protobuf with'}</span>
    <SchemaPathField kinds={['proto', 'asyncapi']} value={path} onchange={setPath} ariaLabel="Protobuf schema file" dialogTitle="Choose a .proto file" placeholder="Link .proto file" suggestions={vm.variableSuggestions} />
  </div>
  {#if path.trim() && typed}
    <div class="schema-field"><span>Message type</span><Select size="md" floating ariaLabel="Message type" bind:value={vm.nats.schemaMessage} options={messageOptions} onChange={() => (error = '')} /></div>
  {/if}
  {#if sending && vm.nats.mode !== 'publish' && path.trim() && (messages.length || vm.nats.replyMessage)}
    <div class="schema-field"><span>Reply type</span><Select size="md" floating ariaLabel="Reply type" bind:value={vm.nats.replyMessage} options={replyOptions} /></div>
  {/if}
  {#if sending}
    <button type="button" class="btn btn-ghost btn-sm" disabled={!file || wrongType} onclick={insertExample}>Insert example</button>
  {/if}
  {#if wrongType}
    <p class="schema-problem" role="status">Choose a .proto file.</p>
  {:else if error}
    <p class="schema-problem" role="status">{error}</p>
  {/if}
</div>

<style>
  .schema-fields {
    display: flex;
    flex-wrap: wrap;
    align-items: start;
    gap: var(--space-2) var(--space-3);
  }

  .sending {
    padding: var(--space-2) var(--space-3);
    border-bottom: 0.0625rem solid var(--border-subtle);
  }

  .schema-field {
    display: grid;
    gap: var(--space-1);
    min-width: 9rem;
  }

  .schema-field > span {
    color: var(--text-2);
    font-size: var(--text-caption);
  }

  .schema-file {
    flex: 0 1 18rem;
  }

  .schema-fields > button {
    align-self: end;
  }

  .schema-problem {
    flex: 1 0 100%;
    margin: 0;
    color: var(--danger);
    font-size: var(--text-caption);
    overflow-wrap: anywhere;
  }
</style>
