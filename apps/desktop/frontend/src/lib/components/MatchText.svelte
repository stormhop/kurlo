<script lang="ts">
  import { matchParts } from '../matchParts';

  let { text, query = '' }: { text: string; query?: string } = $props();

  const parts = $derived(matchParts(text, query));
</script>

{#each parts as part, index (index)}{#if part.match}<mark class="match-text">{part.text}</mark>{:else}{part.text}{/if}{/each}
