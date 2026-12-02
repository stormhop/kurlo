<script lang="ts">
  import type { Snippet } from 'svelte';
  import AddCloseIcon from './AddCloseIcon.svelte';
  import BulkEditPanel from './BulkEditPanel.svelte';
  import VariableInput from './VariableInput.svelte';
  import { editorVm } from '../stores/editorVm';
  import { rem } from '../uiScale';
  import { guardTrailing, removeRow } from '../utils';
  import type { KVRow } from '../types/models';
  import type { VariableSuggestion } from '../variables';

  const vm = editorVm();

  let {
    rows = $bindable(),
    keyLabel = 'Key',
    valueLabel = 'Value',
    valuePlaceholder = 'Value',
    description = true,
    variables = true,
    suggestions,
    valueMono = false,
    resizable = true,
    bulkEdit = false,
    onbulk,
    onchange,
    rowLabel = '',
    testId,
    className = '',
    tableEl = $bindable(),
    keyCell,
    valueCell,
    before,
    after,
  }: {
    rows: KVRow[];
    keyLabel?: string;
    valueLabel?: string;
    valuePlaceholder?: string;
    description?: boolean;
    variables?: boolean;
    suggestions?: VariableSuggestion[];
    valueMono?: boolean;
    resizable?: boolean;
    bulkEdit?: boolean;
    onbulk?: (next: KVRow[]) => void;
    onchange?: () => void;
    rowLabel?: string;
    testId?: string;
    className?: string;
    tableEl?: HTMLDivElement;
    keyCell?: Snippet<[KVRow, number, () => void]>;
    valueCell?: Snippet<[KVRow, number, () => void]>;
    before?: Snippet;
    after?: Snippet;
  } = $props();

  const variableSuggestions = $derived(suggestions ?? vm.variableSuggestions);
  const keyName = $derived(keyLabel.toLowerCase());
  const valueName = $derived(valueLabel.toLowerCase());
  const suffix = $derived(rowLabel ? ` ${rowLabel}` : '');

  function edited(index: number) {
    guardTrailing(rows, index);
    onchange?.();
  }

  function remove(index: number) {
    removeRow(rows, index);
    onchange?.();
  }
</script>

{#if bulkEdit && onbulk}
  <BulkEditPanel {rows} apply={onbulk} />
{:else}
  <div class={['kv-table', 'headers-kv-table', className]} bind:this={tableEl} style="--kw: {rem(vm.kvKeyW)}; --vw: {rem(vm.kvValW)}">
    <div class="kv-head">
      <span></span>
      <span class="kv-head-cell">{keyLabel}</span>
      <span class="kv-head-cell">{valueLabel}</span>
      <span class="kv-head-cell">{description ? 'Description' : ''}</span>
      <span></span>
    </div>
    {#if resizable}
      <button class="kv-col-resizer kv-col-resizer--key" type="button" onmousedown={(e) => vm.startColResize('key', e)} aria-label="Resize {keyName} column"></button>
      <button class="kv-col-resizer kv-col-resizer--value" type="button" onmousedown={(e) => vm.startColResize('val', e)} aria-label="Resize {valueName} column"></button>
    {/if}
    {@render before?.()}
    {#each rows as row, i (row.id)}
      <div class="kv-row" data-testid={testId} class:inactive-row={!row.enabled && (row.key || row.value || row.description)}>
        <input type="checkbox" class="check" bind:checked={row.enabled} onchange={() => onchange?.()} aria-label="Enable{suffix}" disabled={!row.key && !row.value} />
        {#if keyCell}
          {@render keyCell(row, i, () => edited(i))}
        {:else if variables}
          <VariableInput className="field field-bare kv-input" bind:value={row.key} suggestions={variableSuggestions} placeholder={keyLabel} oninput={() => edited(i)} />
        {:else}
          <input class="field field-bare kv-input" bind:value={row.key} placeholder={keyLabel} oninput={() => edited(i)} spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="none" />
        {/if}
        {#if valueCell}
          {@render valueCell(row, i, () => edited(i))}
        {:else if variables && !valueMono}
          <VariableInput className="field field-bare kv-input" bind:value={row.value} suggestions={variableSuggestions} placeholder={valuePlaceholder} oninput={() => edited(i)} />
        {:else}
          <input class={['field field-bare kv-input', valueMono && 'field-mono']} bind:value={row.value} placeholder={valuePlaceholder} oninput={() => edited(i)} spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="none" />
        {/if}
        {#if description}
          <input class="field field-bare kv-input kv-desc" bind:value={row.description} placeholder="Description" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck={false} />
        {:else}
          <span></span>
        {/if}
        <button class="btn btn-ghost btn-icon btn-sm kv-del" type="button" onclick={() => remove(i)} aria-label="Remove{suffix}"><AddCloseIcon /></button>
      </div>
    {/each}
    {@render after?.()}
  </div>
{/if}
