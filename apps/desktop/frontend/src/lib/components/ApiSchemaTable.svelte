<script lang="ts">
  import { MAX_ENUM_VALUES, MAX_SCHEMA_ROWS, type SchemaRow } from '../apiReference';

  let { rows, onSchema, label = 'Fields' }: { rows: SchemaRow[]; onSchema?: (name: string) => void; label?: string } = $props();
  const shown = $derived(rows.length > MAX_SCHEMA_ROWS ? rows.slice(0, MAX_SCHEMA_ROWS) : rows);
</script>

{#if rows.length}
  <div class="apiref-schema" role="table" aria-label={label}>
    {#each shown as row (row.key)}
      <div class="apiref-schema-row" role="row" style={`--apiref-depth: ${row.depth}`}>
        <div class="apiref-schema-name" role="cell">
          <span class="apiref-mono" class:deprecated={row.deprecated}>{row.name}</span>
          {#if row.required}<span class="apiref-flag apiref-required">required</span>{/if}
          {#if row.deprecated}<span class="apiref-flag">deprecated</span>{/if}
        </div>
        <div class="apiref-schema-detail" role="cell">
          <span class="apiref-type">
            {#if row.refName && onSchema}
              <button class="btn-link apiref-mono" type="button" onclick={() => onSchema?.(row.refName)}>{row.type}</button>
            {:else}
              <span class="apiref-mono">{row.type}</span>
            {/if}
            {#if row.cyclic}<span class="apiref-flag">recursive</span>{/if}
          </span>
          {#if row.description}<span class="apiref-schema-description">{row.description}</span>{/if}
          {#if row.constraints.length}<span class="apiref-schema-constraints">{row.constraints.join(' · ')}</span>{/if}
          {#if row.enumValues.length}
            <span class="apiref-schema-enum">One of {#each row.enumValues.slice(0, MAX_ENUM_VALUES) as value, index (index)}<code>{value}</code>{/each}{#if row.enumValues.length > MAX_ENUM_VALUES}<span class="apiref-schema-enum-more">and {row.enumValues.length - MAX_ENUM_VALUES} more</span>{/if}</span>
          {/if}
        </div>
      </div>
    {/each}
  </div>
  {#if rows.length > MAX_SCHEMA_ROWS}<p class="apiref-muted apiref-schema-more">Showing the first {MAX_SCHEMA_ROWS} fields.</p>{/if}
{/if}
