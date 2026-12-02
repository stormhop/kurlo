<script lang="ts">
  import { editorVm } from '../stores/editorVm';
  import { activeCount } from '../utils';
  import KvTable from './KvTable.svelte';
  import BulkEditToggle from './BulkEditToggle.svelte';

  const vm = editorVm();
  let { kafka = false }: { kafka?: boolean } = $props();
  let rows = $derived(kafka ? vm.reqHeaders : vm.grpcMetadata);
</script>

<div class="request-section-bar">
  <span class="request-section-title">{kafka ? 'Message headers' : 'Metadata'}</span>
  <span class="request-section-meta">{activeCount(rows)} custom</span>
  {#if kafka}
    <BulkEditToggle bind:active={vm.bulkEditTables.headers} />
  {:else}
    <BulkEditToggle bind:active={vm.bulkEditTables.metadata} />
  {/if}
</div>

{#if kafka}
  <KvTable bind:rows={vm.reqHeaders} bulkEdit={vm.bulkEditTables.headers} onbulk={(next) => (vm.reqHeaders = next)} />
{:else}
  <KvTable bind:rows={vm.grpcMetadata} bulkEdit={vm.bulkEditTables.metadata} onbulk={(next) => (vm.grpcMetadata = next)} />
{/if}
