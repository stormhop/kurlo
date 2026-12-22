<script lang="ts">
  import { vm } from '../stores/app.svelte';
  import { specsTree } from '../specsTree.svelte';
  import MenuIcon from './MenuIcon.svelte';
  import TreeHeadMenu from './TreeHeadMenu.svelte';

  let { workspaceBlocked, canFold }: { workspaceBlocked: boolean; canFold: boolean } = $props();

  const sourceIds = $derived(vm.workspaceApiSpecs()?.sources.map(source => source.id) ?? []);
  const anyOpen = $derived(sourceIds.some(id => !specsTree.collapsed.has(id)));

  async function fetchAll() {
    await Promise.all(sourceIds.map(id => vm.checkApiSpecSource(id, { fetch: true })));
  }
</script>

<TreeHeadMenu label="Specs tree menu">
  {#snippet children(close)}
    <button class="menu-item" type="button" role="menuitem" disabled={workspaceBlocked || !sourceIds.length} onclick={() => { close(); void fetchAll(); }}>
      <MenuIcon name="refresh" />Fetch all sources
    </button>
    <div class="menu-separator" role="separator"></div>
    <button class="menu-item" type="button" role="menuitem" disabled={!canFold || !sourceIds.length} onclick={() => { close(); specsTree.set(sourceIds, anyOpen); }}>
      <MenuIcon name={anyOpen ? 'fold' : 'unfold'} />{anyOpen ? 'Collapse all' : 'Expand all'}
    </button>
  {/snippet}
</TreeHeadMenu>
