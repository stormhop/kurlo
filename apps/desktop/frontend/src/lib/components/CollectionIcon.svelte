<script lang="ts">
  import { collectionIcons, type CollectionRef } from '../collectionIcons.svelte';
  import { collectionIconColors, collectionIconPaths } from '../collectionIconSet';

  let { collection, size = '0.9375rem' }: { collection: CollectionRef; size?: string } = $props();
  const appearance = $derived(collectionIcons.get(collection));
</script>

<svg class="collection-icon" data-icon={appearance.icon} data-color={appearance.color} width={size} height={size} style:color={collectionIconColors[appearance.color]} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d={collectionIconPaths[appearance.icon]} />
</svg>

<style>
  svg {
    flex: none;
    vertical-align: middle;
  }
</style>
