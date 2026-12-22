<script lang="ts">
  import type { OAuth2FormFields } from '../types/models';
  import type { VariableSuggestion } from '../variables';
  import SecretInput from './SecretInput.svelte';
  import Select from './Select.svelte';
  import VariableInput from './VariableInput.svelte';

  let {
    auth = $bindable(),
    idPrefix,
    suggestions,
  }: {
    auth: OAuth2FormFields;
    idPrefix: string;
    suggestions: VariableSuggestion[];
  } = $props();

  const OAUTH2_GRANT_OPTIONS = [
    { value: 'client_credentials', label: 'Client credentials' },
    { value: 'authorization_code', label: 'Authorization code' },
    { value: 'device_code', label: 'Device code' },
    { value: 'password', label: 'Password' },
  ];
  const OAUTH2_CLIENT_AUTH_OPTIONS = [
    { value: 'basic', label: 'Send as Basic auth header' },
    { value: 'body', label: 'Send client credentials in body' },
    { value: 'client_secret_jwt', label: 'Client secret JWT (HS256)' },
    { value: 'private_key_jwt', label: 'Private key JWT (RS256 / ES256)' },
  ];
</script>

<span class="field-label">Grant type</span>
<Select bind:value={auth.oauth2GrantType} options={OAUTH2_GRANT_OPTIONS} className="auth-field-select" ariaLabel="Grant type" />
{#if auth.oauth2GrantType === 'authorization_code'}
  <label class="field-label" for={`${idPrefix}-auth-url`}>Authorization URL</label>
  <VariableInput id={`${idPrefix}-auth-url`} className="field field-input" bind:value={auth.oauth2AuthURL} {suggestions} placeholder="https://auth.example.com/oauth/authorize" />
{/if}
{#if auth.oauth2GrantType === 'device_code'}
  <label class="field-label" for={`${idPrefix}-device-url`}>Device authorization URL</label>
  <VariableInput id={`${idPrefix}-device-url`} className="field field-input" bind:value={auth.oauth2DeviceAuthURL} {suggestions} placeholder="https://auth.example.com/oauth/device/code" />
{/if}
<label class="field-label" for={`${idPrefix}-url`}>Token URL</label>
<VariableInput id={`${idPrefix}-url`} className="field field-input" bind:value={auth.oauth2TokenURL} {suggestions} placeholder="https://auth.example.com/oauth/token" />
{#if auth.oauth2GrantType === 'password'}
  <div class="auth-grid-2">
    <div>
      <label class="field-label" for={`${idPrefix}-username`}>Username</label>
      <VariableInput id={`${idPrefix}-username`} className="field field-input" bind:value={auth.oauth2Username} {suggestions} />
    </div>
    <div>
      <label class="field-label" for={`${idPrefix}-password`}>Password</label>
      <SecretInput id={`${idPrefix}-password`} className="field field-input" bind:value={auth.oauth2Password} {suggestions} />
    </div>
  </div>
{/if}
<label class="field-label" for={`${idPrefix}-id`}>Client ID</label>
<VariableInput id={`${idPrefix}-id`} className="field field-input" bind:value={auth.oauth2ClientID} {suggestions} />
<span class="field-label">Client authentication</span>
<Select bind:value={auth.oauth2ClientAuth} options={OAUTH2_CLIENT_AUTH_OPTIONS} className="auth-field-select" ariaLabel="Client authentication method" />
{#if auth.oauth2ClientAuth !== 'private_key_jwt'}
  <label class="field-label" for={`${idPrefix}-secret`}>Client secret{#if auth.oauth2GrantType === 'authorization_code'} <span class="field-label-hint">(optional with PKCE)</span>{/if}</label>
  <SecretInput id={`${idPrefix}-secret`} className="field field-input" bind:value={auth.oauth2Secret} {suggestions} />
{/if}
{#if auth.oauth2ClientAuth === 'private_key_jwt'}
  <label class="field-label" for={`${idPrefix}-private-key`}>Private key (PEM) <span class="field-label-hint">— accepts a {'{{variable}}'} so it can live in workspace secrets</span></label>
  <SecretInput id={`${idPrefix}-private-key`} className="field field-input field-mono oauth2-key-input" bind:value={auth.oauth2AssertionPrivateKey} placeholder="-----BEGIN PRIVATE KEY-----" multiline />
  <div class="auth-grid-2">
    <div>
      <label class="field-label" for={`${idPrefix}-kid`}>Key ID <span class="field-label-hint">(optional)</span></label>
      <VariableInput id={`${idPrefix}-kid`} className="field field-input field-mono" bind:value={auth.oauth2AssertionKeyID} {suggestions} />
    </div>
    <div>
      <label class="field-label" for={`${idPrefix}-alg`}>Algorithm <span class="field-label-hint">(auto)</span></label>
      <VariableInput id={`${idPrefix}-alg`} className="field field-input field-mono" bind:value={auth.oauth2AssertionAlgorithm} {suggestions} placeholder="RS256" />
    </div>
  </div>
{/if}
{#if auth.oauth2ClientAuth === 'client_secret_jwt' || auth.oauth2ClientAuth === 'private_key_jwt'}
  <label class="field-label" for={`${idPrefix}-assertion-aud`}>Assertion audience <span class="field-label-hint">(defaults to the token URL)</span></label>
  <VariableInput id={`${idPrefix}-assertion-aud`} className="field field-input" bind:value={auth.oauth2AssertionAudience} {suggestions} placeholder="https://auth.example.com/oauth/token" />
{/if}
<label class="field-label" for={`${idPrefix}-scope`}>Scope</label>
<VariableInput id={`${idPrefix}-scope`} className="field field-input" bind:value={auth.oauth2Scope} {suggestions} placeholder="e.g. read write" />
<label class="field-label" for={`${idPrefix}-audience`}>Audience <span class="field-label-hint">(optional — required by some providers)</span></label>
<VariableInput id={`${idPrefix}-audience`} className="field field-input" bind:value={auth.oauth2Audience} {suggestions} placeholder="https://api.example.com" />
{#if auth.oauth2GrantType === 'authorization_code'}
  <label class="check-label oauth2-pkce-row"><input class="check" type="checkbox" bind:checked={auth.oauth2UsePKCE} /> Use PKCE (recommended)</label>
{/if}
