<script lang="ts">
  import MenuIcon from './MenuIcon.svelte';
  import { secretTargetParts } from '../secretProviderTypes';
  import { secretProviders } from '../stores/secretProviders.svelte';
  import type { SecretRef } from '../types/models';

  let {
    secretRef,
    workspaceId,
    tone = 'ok',
    onclick,
    label = '',
  }: {
    secretRef: SecretRef;
    workspaceId?: string;
    tone?: 'ok' | 'error' | 'untrusted' | 'loading';
    onclick?: (event: MouseEvent) => void;
    label?: string;
  } = $props();

  const provider = $derived(secretProviders.workspaceId === workspaceId ? secretProviders.providers.find(item => item.id === secretRef.provider) : undefined);
  const target = $derived(secretTargetParts(secretRef, provider));
  const title = $derived(label || `${secretRef.provider} · ${target.path}${target.suffix}`);
  const passwork = $derived(provider?.type === 'passwork');
</script>

{#snippet content()}
  <MenuIcon name={tone === 'error' ? 'warning' : tone === 'untrusted' ? 'lock' : 'key'} />
  <span class="secret-chip-provider">{secretRef.provider}</span>
  <span class="secret-chip-sep" aria-hidden="true">·</span>
  <span class="secret-chip-path">
    {#if passwork}<span>{target.path}</span><span>{target.suffix}</span>{:else}{target.path}{target.suffix}{/if}
  </span>
{/snippet}

{#if onclick}
  <button class="secret-chip secret-chip-{tone}" class:passwork type="button" {onclick} aria-label={`Linked to ${title}. Edit link`}>
    {@render content()}
  </button>
{:else}
  <span class="secret-chip secret-chip-{tone}" class:passwork>
    {@render content()}
  </span>
{/if}
