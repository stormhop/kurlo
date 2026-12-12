<script lang="ts">
  import { editorVm } from '../stores/editorVm';
  import { activeCount } from '../utils';
  import KvTable from './KvTable.svelte';
  import BulkEditToggle from './BulkEditToggle.svelte';

  const vm = editorVm();
</script>

<div class="request-section-bar">
  <span class="request-section-title">Environment variables</span>
  <span class="request-section-meta">{activeCount(vm.mcpEnv)} set</span>
  <BulkEditToggle bind:active={vm.bulkEditTables.mcpEnv} />
</div>

<KvTable bind:rows={vm.mcpEnv} bulkEdit={vm.bulkEditTables.mcpEnv} onbulk={(next) => (vm.mcpEnv = next)} />
