<script lang="ts">
  import type { MqttProperty } from '../mqtt';
  import { editorVm } from '../stores/editorVm';
  import AddCloseIcon from './AddCloseIcon.svelte';
  import VariableInput from './VariableInput.svelte';

  const vm = editorVm();

  let { rows = $bindable(), label = 'User properties' }: { rows: MqttProperty[]; label?: string } = $props();

  const shown = $derived([...rows, { key: '', value: '', enabled: true }]);

  function inputValue(event: Event) {
    const target = event.target;
    return target instanceof HTMLInputElement ? target.value : '';
  }

  function update(index: number, patch: Partial<MqttProperty>) {
    rows = index < rows.length
      ? rows.map((row, i) => i === index ? { ...row, ...patch } : row)
      : [...rows, { key: '', value: '', enabled: true, ...patch }];
  }
</script>

<div class="user-props" role="group" aria-label={label}>
  <div class="prop-row prop-head" aria-hidden="true"><span></span><span>Key</span><span>Value</span><span></span></div>
  {#each shown as row, i (i)}
    {@const trailing = i === rows.length}
    <div class="prop-row">
      <input class="check" type="checkbox" aria-label="Send this property" checked={row.enabled} disabled={trailing} onchange={event => update(i, { enabled: event.currentTarget.checked })} />
      <VariableInput ariaLabel={label + ' key ' + (i + 1)} className="field field-md" value={row.key} suggestions={vm.variableSuggestions} placeholder="Key" oninput={event => update(i, { key: inputValue(event) })} />
      <VariableInput ariaLabel={label + ' value ' + (i + 1)} className="field field-md" value={row.value} suggestions={vm.variableSuggestions} placeholder="Value" oninput={event => update(i, { value: inputValue(event) })} />
      {#if trailing}
        <span></span>
      {:else}
        <button class="btn btn-ghost btn-icon btn-sm" type="button" aria-label="Remove property" onclick={() => rows = rows.filter((_, j) => j !== i)}><AddCloseIcon /></button>
      {/if}
    </div>
  {/each}
</div>

<style>
  .user-props { display: flex; flex-direction: column; gap: var(--space-1); min-width: 0; }
  .prop-row { display: grid; grid-template-columns: 1.25rem minmax(0, 1fr) minmax(0, 1.5fr) 1.75rem; align-items: center; gap: var(--space-2); }
  .prop-row > :global(.variable-input-wrap), .prop-row :global(.variable-input-wrap > input) { width: 100%; min-width: 0; }
  .prop-head { color: var(--text-3); font-size: var(--text-micro); font-weight: var(--weight-medium); }
</style>
