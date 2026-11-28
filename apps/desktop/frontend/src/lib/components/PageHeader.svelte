<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    title,
    subtitle,
    icon,
    actions,
    titleLabel,
    className = '',
  }: {
    title: string | Snippet;
    subtitle?: string | Snippet;
    icon?: Snippet;
    actions?: Snippet;
    titleLabel?: string;
    className?: string;
  } = $props();
</script>

<header class={['page-header', className]}>
  {#if icon}<span class="page-header-icon" aria-hidden="true">{@render icon()}</span>{/if}
  <div class="page-header-title">
    <h1 aria-label={titleLabel}>{#if typeof title === 'string'}{title}{:else}{@render title()}{/if}</h1>
    {#if typeof subtitle === 'string'}<p>{subtitle}</p>{:else if subtitle}<p>{@render subtitle()}</p>{/if}
  </div>
  {#if actions}<div class="page-header-actions">{@render actions()}</div>{/if}
</header>
