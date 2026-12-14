<script lang="ts">
  import { vm } from '../stores/app.svelte';
  import ApiReferencePage from './ApiReferencePage.svelte';
  import ApiSpecSourcePage from './ApiSpecSourcePage.svelte';
  import EmptyState from './EmptyState.svelte';

  const view = $derived(vm.apiSpecView);
</script>

<div class="apispec-workspace">
  {#if view?.kind === 'source'}
    <ApiSpecSourcePage sourceId={view.sourceId} />
  {:else if view?.kind === 'reference'}
    <ApiReferencePage {view} />
  {:else}
    <EmptyState icon="docs" title="No API spec open" text="Pick a spec under API specs in the sidebar." />
  {/if}
</div>
