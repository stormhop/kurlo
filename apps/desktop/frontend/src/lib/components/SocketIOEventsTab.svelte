<script lang="ts">
  import AddCloseIcon from './AddCloseIcon.svelte';
  import { editorVm } from '../stores/editorVm';
  import { rem } from '../uiScale';

  const vm = editorVm();

  function inputValue(event: Event): string {
    const target = event.currentTarget;
    return target instanceof HTMLInputElement ? target.value : '';
  }
</script>

<div class="request-section-bar">
  <span class="request-section-title">Events</span>
  <span class="request-section-meta">Tick an event to listen to it</span>
</div>

<div class="kv-table headers-kv-table sio-events-table" style="--kw: {rem(vm.kvKeyW)}; --vw: {rem(vm.kvValW)}">
  <div class="kv-head">
    <span></span>
    <span class="kv-head-cell">Event</span>
    <span class="kv-head-cell">Description</span>
    <span></span>
    <span></span>
  </div>
  <button class="kv-col-resizer kv-col-resizer--key" type="button" onmousedown={(e) => vm.startColResize('key', e)} aria-label="Resize event column"></button>
  {#each vm.sioEventsWithTrailing() as row (row.id)}
    <div class="kv-row" data-testid="sio-event-row" class:inactive-row={!row.enabled && (row.key || row.description)}>
      <input type="checkbox" class="check" checked={row.enabled} disabled={!row.key} aria-label={row.key ? `Listen to ${row.key}` : 'Listen'} onchange={() => vm.updateSioEventRow(row.id, { enabled: !row.enabled })} />
      <input class="field field-bare kv-input" type="text" value={row.key} placeholder="Event" aria-label="Event name" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="none" oninput={(event) => vm.updateSioEventRow(row.id, { key: inputValue(event) })} />
      <input class="field field-bare kv-input kv-desc" type="text" value={row.description} placeholder="Description" aria-label="Event description" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="none" oninput={(event) => vm.updateSioEventRow(row.id, { description: inputValue(event) })} />
      <span></span>
      {#if row.key !== ''}
        <button class="btn btn-ghost btn-icon btn-sm kv-del" type="button" onclick={() => vm.removeSioEventRow(row.id)} aria-label="Remove event"><AddCloseIcon /></button>
      {:else}
        <span></span>
      {/if}
    </div>
  {/each}
</div>
