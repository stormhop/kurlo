<script lang="ts">
  import Select from './Select.svelte';

  let { value = $bindable(), options, ariaLabel, disabled, onChange }: {
    value: string;
    options: { value: string; label: string }[];
    ariaLabel: string;
    disabled: boolean;
    onChange?: (value: string) => void;
  } = $props();
</script>

<div class="broker-mode">
  <Select size="md" floating {disabled} {ariaLabel} bind:value {options} {onChange} />
</div>

<style>
  .broker-mode {
    display: flex;
    align-items: center;
    flex: 0 0 auto;
    height: 2.125rem;
    padding-inline: var(--space-1);
    border-right: 0.0625rem solid var(--border-subtle);
  }
</style>
