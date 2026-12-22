<script lang="ts">
  import { editorVm } from '../stores/editorVm';
  import { resolveFilePathTemplate } from '../filePathField';
  import { describeSchemaFile } from '../schemaFile';
  import Select from './Select.svelte';

  let { label, path, value, topic = '', onchange }: { label: string; path: string; topic?: string; value: string; onchange: (value: string) => void } = $props();

  const vm = editorVm();

  let messages = $state<string[]>([]);
  let error = $state('');
  let options = $derived([
    { value: '', label: messages.length > 1 ? 'Choose a type' : 'Default' },
    ...[...new Set([...messages, ...(value ? [value] : [])])].map(name => ({ value: name, label: name })),
  ]);

  $effect(() => {
    const resolved = resolveFilePathTemplate(path, vm.variableSuggestions);
    let current = true;
    messages = [];
    error = '';
    const address = resolveFilePathTemplate(topic, vm.variableSuggestions).path;
    if (resolved.unresolved) return;
    const timer = setTimeout(() => {
      describeSchemaFile(resolved.path, '', address).then(
        details => { if (current) messages = details.messages ?? []; },
        cause => { if (current) error = String(cause).replace(/^Error: /, ''); },
      );
    }, 200);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  });
</script>

{#if error}
  <p class="type-problem" role="status">{error}</p>
{:else if messages.length || value}
  <div class="type-field">
    <span>{label}</span>
    <Select size="md" floating ariaLabel={label} {value} {options} onChange={onchange} />
  </div>
{/if}

<style>
  .type-field {
    display: grid;
    align-content: start;
    gap: var(--space-1);
    min-width: 0;
  }

  .type-field > span {
    color: var(--text-2);
    font-size: var(--text-caption);
  }

  .type-problem {
    grid-column: 1 / -1;
    margin: 0;
    color: var(--danger);
    font-size: var(--text-caption);
    overflow-wrap: anywhere;
  }
</style>
