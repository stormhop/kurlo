<script lang="ts">
  import type { Snippet } from 'svelte';

  let {
    title,
    message,
    role = 'alert',
    className = '',
    onRetry,
    retrying = false,
    children,
  }: {
    title: string;
    message: string;
    role?: 'alert' | 'textbox';
    className?: string;
    onRetry?: () => void;
    retrying?: boolean;
    children?: Snippet;
  } = $props();
</script>

{#snippet shell()}
  <div class="request-error-shell">
    <div class="request-error-title">{title}</div>
    <div class="request-error-card">
      <svg width="1.25rem" height="1.25rem" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <path d="M10 2l8 14H2L10 2z" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/>
        <path d="M10 7v4M10 14v.5" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/>
      </svg>
      <span>{message}</span>
    </div>
    {#if onRetry}<button class="btn btn-secondary" type="button" onclick={onRetry} disabled={retrying}>Try again</button>{/if}
    {@render children?.()}
  </div>
{/snippet}

{#if role === 'textbox'}
  <div class={['response-placeholder error', className]} role="textbox" aria-readonly="true" tabindex="0">{@render shell()}</div>
{:else}
  <div class={['response-placeholder error', className]} role="alert">{@render shell()}</div>
{/if}
