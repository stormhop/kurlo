<script lang="ts">
  import type { Snippet } from 'svelte';
  import MenuIcon from './MenuIcon.svelte';

  let {
    kind = 'danger',
    title = '',
    bar = false,
    busy,
    role,
    className = '',
    children,
    actions,
  }: {
    kind?: 'danger' | 'warning' | 'success' | 'info' | 'neutral';
    title?: string;
    bar?: boolean;
    busy?: boolean;
    role?: 'alert' | 'status';
    className?: string;
    children?: Snippet;
    actions?: Snippet;
  } = $props();
</script>

<div class={['notice', bar && 'notice-bar', className]} data-kind={kind} role={role ?? (kind === 'danger' ? 'alert' : 'status')} aria-busy={busy}>
  {#if kind === 'danger' || kind === 'warning'}<MenuIcon name="warning" />{:else if kind === 'success'}<MenuIcon name="shield" />{/if}
  <div class="notice-text">
    {#if title}<strong>{title}</strong>{/if}
    {@render children?.()}
  </div>
  {#if actions}<div class="notice-actions">{@render actions()}</div>{/if}
</div>
