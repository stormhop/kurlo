<script lang="ts">
  import { untrack } from 'svelte';
  import { bulkHiddenRow, bulkTextToRows, rowsToBulkText } from '../bulkEdit';
  import type { KVRow } from '../types/models';

  let {
    rows,
    apply,
    hint = 'One key:value per line. Prefix a line with // to disable it.',
    hideSecrets = false,
  }: { rows: KVRow[]; apply: (next: KVRow[]) => void; hint?: string; hideSecrets?: boolean } = $props();

  let text = $state(untrack(() => rowsToBulkText(rows, hideSecrets)));
  let lastApplied = $state(untrack(() => rowsToBulkText(rows, hideSecrets)));
  const hiddenCount = $derived(rows.filter(row => bulkHiddenRow(row, hideSecrets)).length);

  $effect(() => {
    const current = rowsToBulkText(rows, hideSecrets);
    if (current !== lastApplied) {
      text = current;
      lastApplied = current;
    }
  });

  function onInput(event: Event) {
    const target = event.currentTarget;
    if (!(target instanceof HTMLTextAreaElement)) return;
    text = target.value;
    const next = bulkTextToRows(text, rows, hideSecrets);
    lastApplied = rowsToBulkText(next, hideSecrets);
    apply(next);
  }
</script>

<div class="bulk-edit">
  <textarea
    class="field field-area bulk-edit-input"
    value={text}
    spellcheck="false"
    autocomplete="off"
    autocapitalize="off"
    placeholder={'Content-Type:application/json\nAuthorization:Bearer {{token}}\n//X-Debug:1'}
    aria-label="Bulk edit"
    oninput={onInput}
  ></textarea>
  <p class="bulk-edit-hint">{hint}{#if hiddenCount} {hiddenCount === 1 ? 'One secret variable is not shown here and stays as it is.' : `${hiddenCount} secret variables are not shown here and stay as they are.`}{/if}</p>
</div>

<style>
  .bulk-edit {
    display: flex;
    flex-direction: column;
    gap: var(--space-2);
    padding: var(--space-2-5) var(--space-3) var(--space-3);
  }

  .bulk-edit-input {
    min-height: 11.875rem;
    font-family: var(--font-mono);
    font-size: var(--text-code);
    resize: vertical;
  }

  .bulk-edit-hint {
    margin: 0;
    color: var(--text-3);
    font-size: var(--text-caption);
  }
</style>
