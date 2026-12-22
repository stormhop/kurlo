<script lang="ts">
  import type { OAuth2DevicePrompt } from '../backend';
  import type { AuthState } from '../types/models';
  import { isWorkspaceSecretReference } from '../variables';
  import BirdSpinner from './BirdSpinner.svelte';
  import CheckIcon from './CheckIcon.svelte';

  let {
    auth,
    busy,
    prompt,
    disabled = false,
    renews = false,
    label = 'Current token',
    onFetch,
    onRefresh,
  }: {
    auth: Pick<AuthState, 'oauth2GrantType' | 'oauth2Token' | 'oauth2RefreshToken' | 'oauth2TokenExpiry'>;
    busy: boolean;
    prompt: OAuth2DevicePrompt | null;
    disabled?: boolean;
    renews?: boolean;
    label?: string;
    onFetch: () => unknown;
    onRefresh: () => unknown;
  } = $props();

  let actionLabel = $derived.by(() => {
    switch (auth.oauth2GrantType) {
      case 'authorization_code': return 'Authorize in browser';
      case 'device_code': return busy ? 'Waiting for approval…' : 'Start device sign-in';
      default: return 'Get access token';
    }
  });

  let expiryLabel = $derived.by(() => {
    if (!auth.oauth2TokenExpiry) return '';
    const ms = auth.oauth2TokenExpiry - Date.now();
    if (ms <= 0) return auth.oauth2RefreshToken || renews ? 'Token expired — it will refresh on the next send' : 'Token expired — get a new one';
    const minutes = Math.round(ms / 60000);
    if (minutes >= 60) return `Expires in ~${Math.round(minutes / 60)}h`;
    if (minutes >= 1) return `Expires in ~${minutes}m`;
    return 'Expires in <1m';
  });

  function selectInputText(event: MouseEvent) {
    const target = event.currentTarget;
    if (target instanceof HTMLInputElement) target.select();
  }
</script>

{#if prompt}
  <div class="oauth2-device-prompt">
    <p class="oauth2-device-lead">Sign in on another device, then enter this code:</p>
    <output class="oauth2-device-code">{prompt.userCode}</output>
    <p class="oauth2-device-uri">{prompt.verificationUri}</p>
  </div>
{/if}
<div class="oauth2-token-row">
  <button class="btn btn-secondary" type="button" disabled={busy || disabled} onclick={() => onFetch()}>
    {#if busy}<BirdSpinner />{/if}
    {actionLabel}
  </button>
  {#if auth.oauth2RefreshToken && !isWorkspaceSecretReference(auth.oauth2RefreshToken)}
    <button class="btn btn-secondary" type="button" disabled={busy || disabled} onclick={() => onRefresh()}>Refresh token</button>
  {/if}
  {#if auth.oauth2Token && !isWorkspaceSecretReference(auth.oauth2Token)}<span class="oauth2-token-badge">Token acquired <CheckIcon /></span>{/if}
</div>
{#if isWorkspaceSecretReference(auth.oauth2Token)}
  <span class="field-label-hint">The access token is unavailable on this device.</span>
{:else if auth.oauth2Token}
  <span class="field-label">{label}</span>
  <input class="field field-input field-mono" type="password" aria-label={label} readonly value={auth.oauth2Token} onclick={selectInputText} autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck={false} />
  {#if expiryLabel}<span class="oauth2-expiry-hint">{expiryLabel}</span>{/if}
{/if}
