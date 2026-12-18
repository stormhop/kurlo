<script module lang="ts">
  import kurlo from '../assets/kurlo-mark.png';
  import asyncapi from '../assets/transfer/asyncapi.svg';
  import bruno from '../assets/transfer/bruno.png';
  import insomnia from '../assets/transfer/insomnia.svg';
  import opencollection from '../assets/transfer/opencollection.svg';
  import openapi from '../assets/transfer/openapi.png';
  import postman from '../assets/transfer/postman.svg';
  import swagger from '../assets/transfer/swagger.png';
  import type { TransferDirection, TransferFormat } from '../types/dialog';

  const formats: Record<TransferFormat, { name: string; logo?: string }> = {
    postman: { name: 'Postman', logo: postman },
    insomnia: { name: 'Insomnia', logo: insomnia },
    bruno: { name: 'Bruno / OpenCollection', logo: bruno },
    opencollection: { name: 'OpenCollection', logo: opencollection },
    openapi: { name: 'OpenAPI', logo: openapi },
    swagger: { name: 'Swagger', logo: swagger },
    asyncapi: { name: 'AsyncAPI', logo: asyncapi },
    wsdl: { name: 'WSDL' },
    har: { name: 'HAR' },
    httpfile: { name: 'HTTP file' },
  };
</script>

<script lang="ts">
  let { format, direction }: { format: TransferFormat; direction?: TransferDirection } = $props();
  const entry = $derived(formats[format]);
</script>

{#snippet symbol()}
  {#if entry.logo}
    <img data-format={format} src={entry.logo} alt="" draggable="false" />
  {:else}
    <svg class="file-icon" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      {#if format === 'wsdl'}
        <path d="M2.5 5h13v9h-13zM3 5.5l6 4.3 6-4.3M7 2.8h4" />
      {:else if format === 'har'}
        <rect x="2.5" y="3" width="13" height="12" rx="1.5" />
        <path d="M2.5 6h13M5 9h6.5M5 12h4" />
      {:else}
        <path d="M3.5 2h7l4 4v10h-11zM10 2.5v4h4M6 11h6m-2-2 2 2-2 2" />
      {/if}
    </svg>
  {/if}
{/snippet}

{#snippet arrow()}
  <svg width="1.125rem" height="1rem" viewBox="0 0 18 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M2 8h13m-5-5 5 5-5 5" />
  </svg>
{/snippet}

{#if direction}
  <span class="transfer-icon" role="img" aria-label={direction === 'import' ? `${entry.name} to Kurlo` : `Kurlo to ${entry.name}`}>
    {#if direction === 'import'}{@render symbol()}{@render arrow()}{/if}
    <img src={kurlo} alt="" draggable="false" />
    {#if direction === 'export'}{@render arrow()}{@render symbol()}{/if}
  </span>
{:else}
  {@render symbol()}
{/if}

<style>
  .transfer-icon {
    display: inline-flex;
    align-items: center;
    gap: var(--space-1-5);
    color: var(--text-3);
    flex: none;
    --transfer-size: 1.5rem;
  }

  img, .file-icon {
    width: var(--transfer-size, 1.25rem);
    height: var(--transfer-size, 1.25rem);
    object-fit: contain;
  }

  img[data-format="bruno"], img[data-format="opencollection"] {
    width: 1.5rem;
    height: 1.5rem;
  }

  :global([data-theme="dark"]) img[data-format="openapi"] {
    padding: var(--space-0-5);
    border-radius: var(--radius-md);
    background: var(--text);
  }

  :global([data-theme="dark"]) img[data-format="opencollection"] {
    filter: invert(1);
  }
</style>
