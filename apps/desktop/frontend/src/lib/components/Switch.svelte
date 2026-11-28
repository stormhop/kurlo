<script lang="ts">
  import type { HTMLInputAttributes } from 'svelte/elements';

  let {
    checked = $bindable(false),
    standalone = false,
    stateLabel = false,
    className = '',
    onchange,
    ...rest
  }: Omit<HTMLInputAttributes, 'type' | 'checked' | 'class' | 'role'> & {
    checked?: boolean;
    standalone?: boolean;
    stateLabel?: boolean;
    className?: string;
  } = $props();

  function change(event: Event & { currentTarget: EventTarget & HTMLInputElement }) {
    checked = event.currentTarget.checked;
    onchange?.(event);
    checked = event.currentTarget.checked;
  }
</script>

<svelte:element this={standalone ? 'label' : 'span'} class={['switch-control', className]}>
  <input type="checkbox" role="switch" {checked} onchange={change} {...rest} />
  <span class="switch-track"></span>
  {#if stateLabel}<span class="switch-state">{checked ? 'On' : 'Off'}</span>{/if}
</svelte:element>
