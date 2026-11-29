<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { HTMLAttributes } from 'svelte/elements';

  let {
    title,
    description,
    note = '',
    noteMuted = false,
    element = 'label',
    grouped = false,
    tall = false,
    titleId,
    className = '',
    children,
    ...rest
  }: Omit<HTMLAttributes<HTMLElement>, 'title' | 'class' | 'children'> & {
    title: string | Snippet;
    description?: string | Snippet;
    note?: string;
    noteMuted?: boolean;
    element?: 'label' | 'div';
    grouped?: boolean;
    tall?: boolean;
    titleId?: string;
    className?: string;
    children?: Snippet;
  } = $props();
</script>

<svelte:element this={element} class={['settings-row', !grouped && 'settings-row-split', tall && 'settings-row-tall', className]} {...rest}>
  <span class="settings-row-text">
    <span class="settings-row-title" id={titleId}>{#if typeof title === 'string'}{title}{:else}{@render title()}{/if}</span>
    {#if description}
      <span class="settings-row-desc">{#if typeof description === 'string'}{description}{:else}{@render description()}{/if}</span>
    {/if}
    {#if note}<em class="settings-row-note" class:settings-row-note-muted={noteMuted}>{note}</em>{/if}
  </span>
  {#if children}<span class="settings-row-control">{@render children()}</span>{/if}
</svelte:element>
