<script lang="ts">
  import { editorVm } from '../stores/editorVm';
  import { activeCount } from '../utils';
  import { requestTypeSupportsAssertions } from '../assertions';
  import KvTable from './KvTable.svelte';
  import BulkEditToggle from './BulkEditToggle.svelte';

  const vm = editorVm();

  let showPostResponse = $derived(requestTypeSupportsAssertions(vm.requestType) && vm.method !== 'SSE');
</script>

<div class="request-vars-heading">
  <span class="request-section-title">Pre Request</span>
  <span class="request-section-meta">{activeCount(vm.requestVars)} set before the request</span>
  <BulkEditToggle bind:active={vm.bulkEditTables.vars} />
</div>

<KvTable bind:rows={vm.requestVars} keyLabel="Name" rowLabel="variable" className="request-vars-table" bulkEdit={vm.bulkEditTables.vars} onbulk={(next) => (vm.requestVars = next)} />

{#if showPostResponse}
  <div class="request-vars-heading request-vars-heading--next">
    <span class="request-section-title">Post Response</span>
    <span class="request-section-meta">{activeCount(vm.postResponseVars)} set from the response</span>
    <BulkEditToggle bind:active={vm.bulkEditTables.postVars} />
  </div>

  <KvTable bind:rows={vm.postResponseVars} bulkEdit={vm.bulkEditTables.postVars} onbulk={(next) => (vm.postResponseVars = next)} keyLabel="Name" valueLabel="Expression" valuePlaceholder="res.body.token" variables={false} valueMono rowLabel="variable" className="request-vars-table" />
{/if}
