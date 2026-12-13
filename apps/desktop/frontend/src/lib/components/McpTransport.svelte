<script lang="ts">
  import Select from './Select.svelte';

  let { value, disabled, onChange }: { value: string; disabled: boolean; onChange: (value: string) => void } = $props();
</script>

<div class="mcp-transport">
  <Select size="md" floating {disabled} ariaLabel="MCP transport" value={value === 'stdio' ? 'stdio' : 'http'}
    options={[{ value: 'http', label: 'HTTP' }, { value: 'stdio', label: 'stdio' }]}
    onChange={next => onChange(next === 'stdio' ? 'stdio' : '')} />
</div>

<style>
  .mcp-transport {
    display: flex;
    align-items: center;
    flex: 0 0 auto;
    height: 2.125rem;
    padding-inline: var(--space-1);
    border-right: 0.0625rem solid var(--border-subtle);
  }

  .mcp-transport :global(.app-select-trigger) {
    border-color: transparent;
    background: transparent;
    font-size: var(--text-label);
    font-weight: var(--weight-medium);
  }

  .mcp-transport :global(.app-select-trigger:hover:not(:disabled)) {
    background: var(--hover);
  }

  .mcp-transport :global(.app-select-trigger:focus:not(:focus-visible):not(.open)) {
    border-color: transparent;
    box-shadow: none;
  }
</style>
