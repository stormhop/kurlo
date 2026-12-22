<script lang="ts">
  import { editorVm } from '../stores/editorVm';
  import VariableInput from './VariableInput.svelte';

  const vm = editorVm();

  let { stopField = $bindable(), stopValue = $bindable(), example }: { stopField: string; stopValue: string; example: string } = $props();
</script>

<div class="stop-match">
  <label><span>Field</span><VariableInput ariaLabel="Match field" className="field field-input" bind:value={stopField} suggestions={vm.variableSuggestions} placeholder="Anywhere in the message" /></label>
  <label><span>Equals</span><VariableInput ariaLabel="Match value" className="field field-input" bind:value={stopValue} suggestions={vm.variableSuggestions} placeholder={'{{orderId}}'} /></label>
  <p>Skips other messages and stops at the first match. Fails if none arrives within the request timeout. The field can be <code>value.orderId</code>, <code>{example}</code> or <code>headers.trace</code>.</p>
</div>

<style>
  .stop-match { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(10rem, 100%), 1fr)); gap: var(--space-2) var(--space-3); min-width: 0; }
  label { display: grid; gap: var(--space-1); min-width: 0; }
  label > span { color: var(--text-2); font-size: var(--text-caption); }
  p { grid-column: 1 / -1; margin: 0; color: var(--text-3); font-size: var(--text-label); }
  code { font-family: var(--font-mono); }
</style>
