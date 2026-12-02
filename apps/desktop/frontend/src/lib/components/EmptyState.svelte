<script lang="ts" module>
  import type MenuIcon from './MenuIcon.svelte';
  import type { ComponentProps } from 'svelte';

  export type EmptyStateIcon = 'bird' | ComponentProps<typeof MenuIcon>['name'];
</script>

<script lang="ts">
  import type { Snippet } from 'svelte';
  import KurloBird from './KurloBird.svelte';
  import Keycaps from './Keycaps.svelte';
  import MenuIconGlyph from './MenuIcon.svelte';
  import { editorVm } from '../stores/editorVm';

  const vm = editorVm();

  let {
    icon,
    title,
    text,
    hint,
    size = 'panel',
    role = 'status',
    className = '',
    testId,
    children,
  }: {
    icon?: EmptyStateIcon | Snippet;
    title: string;
    text?: string | Snippet;
    hint?: { combo: string; label: string };
    size?: 'panel' | 'sidebar' | 'inline';
    role?: 'status' | 'none';
    className?: string;
    testId?: string;
    children?: Snippet;
  } = $props();

  const birdSize = $derived(size === 'sidebar' ? '2.75rem' : '3rem');
</script>

{#if size === 'inline'}
  <p class={['empty-state-inline', className]} role={role === 'none' ? undefined : role} data-testid={testId}>
    <span class="empty-state-title">{title}</span>
    {#if typeof text === 'string'}<span class="empty-state-text">{text}</span>{:else if text}<span class="empty-state-text">{@render text()}</span>{/if}
    {#if children}{@render children()}{/if}
  </p>
{:else}
  <div class={['empty-state', `empty-state-${size}`, className]} role={role === 'none' ? undefined : role} data-testid={testId}>
    {#if icon === 'bird'}
      <KurloBird size={birdSize} />
    {:else if typeof icon === 'string'}
      <span class="empty-state-icon"><MenuIconGlyph name={icon} /></span>
    {:else if icon}
      <span class="empty-state-icon">{@render icon()}</span>
    {/if}
    <p class="empty-state-title">{title}</p>
    {#if typeof text === 'string'}<p class="empty-state-text">{text}</p>{:else if text}<p class="empty-state-text">{@render text()}</p>{/if}
    {#if hint && hint.combo}
      <p class="empty-state-hint"><Keycaps combo={hint.combo} runtime={vm.appRuntime} /> {hint.label}</p>
    {/if}
    {#if children}<div class="empty-state-actions">{@render children()}</div>{/if}
  </div>
{/if}
