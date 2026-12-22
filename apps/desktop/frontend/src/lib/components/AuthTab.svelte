<script lang="ts">
  import CheckIcon from './CheckIcon.svelte';
  import BirdSpinner from './BirdSpinner.svelte';
  import { editorVm } from '../stores/editorVm';
  import { AUTH_OPTIONS, BROKER_ONLY_AUTH, JWT_ALGORITHM_OPTIONS, OAUTH1_SIGNATURE_OPTIONS } from '../constants';
  import Select from './Select.svelte';
  import CodeEditor from '../CodeEditor.svelte';
  import VariableInput from './VariableInput.svelte';
  import SecretInput from './SecretInput.svelte';
  import FilePathField from './FilePathField.svelte';
  import { isWorkspaceSecretReference } from '../variables';
  import { decodeJwt, formatJwtClaimValue, formatJwtNumericDate, jwtClaimRows, jwtHeaderRows, jwtTokenState, type JwtDecodeResult } from '../jwt';
  import { clipboardCopy, jwtAlgorithmUsesSecret } from '../utils';

  const vm = editorVm();

  let jwtInspectorOpen = $state(false);
  let bearerTokenVisible = $state(false);
  let bearerMissing = $derived(isWorkspaceSecretReference(vm.bearerToken));
  let bearerTokenForJwt = $derived(vm.resolveTemplate(vm.bearerToken, vm.activeEnvironmentValues()));
  let jwtDecoded = $derived(decodeJwt(bearerTokenForJwt));
  let jwtState = $derived(jwtDecoded.ok ? jwtTokenState(jwtDecoded.payload) : null);
  const GRPC_AUTH_OPTIONS = [
    { value: 'inherit', label: 'Inherit auth' },
    { value: 'apikey', label: 'API key' },
    { value: 'basic', label: 'Basic auth' },
    { value: 'bearer', label: 'Bearer token' },
    { value: 'jwt', label: 'JWT Bearer' },
    { value: 'oauth2', label: 'OAuth 2.0' },
    { value: 'none', label: 'No auth' },
  ] as const;
  const KAFKA_AUTH_OPTIONS = [
    { value: 'inherit', label: 'Inherit auth' }, { value: 'none', label: 'No auth' },
    { value: 'basic', label: 'SASL' }, { value: 'bearer', label: 'Bearer token' },
    { value: 'oauth2', label: 'OAuth 2.0' }, { value: 'aws', label: 'AWS MSK IAM' },
  ];
  const MQTT_AUTH_OPTIONS = [{ value: 'inherit', label: 'Inherit auth' }, { value: 'none', label: 'No auth' }, { value: 'basic', label: 'Username and password' }];
  const NATS_AUTH_OPTIONS = [
    { value: 'inherit', label: 'Inherit auth' }, { value: 'none', label: 'No auth' },
    { value: 'basic', label: 'Username and password' }, { value: 'bearer', label: 'Token' },
    { value: 'nkey', label: 'NKey' }, { value: 'natscreds', label: 'Credentials file' },
  ];
  const AMQP_AUTH_OPTIONS = [
    { value: 'inherit', label: 'Inherit auth' }, { value: 'none', label: 'No auth' },
    { value: 'basic', label: 'Username and password' }, { value: 'bearer', label: 'Access token' },
    { value: 'oauth2', label: 'OAuth 2.0' }, { value: 'clientcert', label: 'Client certificate' },
  ];
  let authOptions = $derived(vm.requestType === 'amqp' ? AMQP_AUTH_OPTIONS : vm.requestType === 'nats' ? NATS_AUTH_OPTIONS : vm.requestType === 'mqtt' ? MQTT_AUTH_OPTIONS : vm.requestType === 'kafka' ? KAFKA_AUTH_OPTIONS : vm.requestType === 'grpc' ? GRPC_AUTH_OPTIONS : AUTH_OPTIONS.filter(option => !BROKER_ONLY_AUTH.includes(option.value) && (option.value !== 'ntlm' || vm.requestType === 'http' || vm.requestType === 'graphql')));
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

  let oauth1UsesRsa = $derived(vm.oauth1.signatureMethod.startsWith('RSA-'));

  let jwtUsesSecret = $derived(jwtAlgorithmUsesSecret(vm.jwt.algorithm));
  let jwtPreview = $state<{ token: string; error?: string } | null>(null);
  let jwtPreviewLoading = $state(false);
  let jwtPreviewToken = 0;
  let jwtPreviewDecoded = $derived(jwtPreview?.token ? decodeJwt(jwtPreview.token) : null);
  let jwtPreviewState = $derived(jwtPreviewDecoded?.ok && ('exp' in jwtPreviewDecoded.payload || 'nbf' in jwtPreviewDecoded.payload) ? jwtTokenState(jwtPreviewDecoded.payload) : null);
  let jwtCopied = $state(false);
  let jwtCopiedTimer: ReturnType<typeof setTimeout> | undefined;

  async function copyPreviewToken(token: string) {
    await clipboardCopy(token);
    jwtCopied = true;
    if (jwtCopiedTimer) clearTimeout(jwtCopiedTimer);
    jwtCopiedTimer = setTimeout(() => (jwtCopied = false), 1600);
  }

  $effect(() => {
    vm.activeRequestId;
    bearerTokenVisible = false;
    jwtInspectorOpen = false;
  });

  $effect(() => {
    JSON.stringify(vm.jwt);
    vm.activeRequestId;
    jwtPreviewToken += 1;
    jwtPreviewLoading = false;
    jwtPreview = null;
  });

  async function previewJwt() {
    const requestId = vm.activeRequestId;
    const token = ++jwtPreviewToken;
    jwtPreviewLoading = true;
    try {
      const result = await vm.previewJwtBearer();
      if (token === jwtPreviewToken && vm.activeRequestId === requestId) jwtPreview = result;
    } finally {
      if (token === jwtPreviewToken) jwtPreviewLoading = false;
    }
  }

  let oauth2ForActiveRequest = $derived(!vm.oauth2RequestId || vm.oauth2RequestId === vm.activeRequestId);
  let oauth2Busy = $derived(vm.oauth2Loading && oauth2ForActiveRequest);
  let oauth2Prompt = $derived(oauth2ForActiveRequest ? vm.oauth2DevicePrompt : null);

  let oauth2ActionLabel = $derived.by(() => {
    switch (vm.oauth2GrantType) {
      case 'authorization_code': return 'Authorize in browser';
      case 'device_code': return oauth2Busy ? 'Waiting for approval…' : 'Start device sign-in';
      default: return 'Get access token';
    }
  });

  let oauth2ExpiryLabel = $derived.by(() => {
    if (!vm.oauth2TokenExpiry) return '';
    const ms = vm.oauth2TokenExpiry - Date.now();
    if (ms <= 0) return 'Token expired — it will refresh on the next send';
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

{#snippet jwtInspector(decoded: JwtDecodeResult, state: ReturnType<typeof jwtTokenState> | null, note: string, token = '')}
  <div class="jwt-inspector" class:jwt-inspector-error={!decoded.ok}>
    {#if decoded.ok}
      <div class="jwt-inspector-top">
        <span class="tag tag-accent jwt-badge">JWT</span>
        {#if state}
          <span class="tag jwt-state" class:tag-success={state.state !== 'expired' && state.state !== 'not-yet-valid'} class:tag-danger={state.state === 'expired' || state.state === 'not-yet-valid'} class:expired={state.state === 'expired'} class:not-yet-valid={state.state === 'not-yet-valid'}>{state.label}</span>
        {:else if token}
          <span class="tag jwt-state">No expiry</span>
        {/if}
        <span class="jwt-note">{note}</span>
        {#if token}
          <button class="btn btn-secondary btn-xs jwt-copy" type="button" onclick={() => copyPreviewToken(token)}>{jwtCopied ? 'Copied' : 'Copy token'}</button>
        {/if}
      </div>
      {#if token}
        <div class="jwt-token" data-testid="jwt-preview-token">{#each token.split('.') as part, partIndex (partIndex)}{#if partIndex > 0}<span class="jwt-token-dot">.</span>{/if}<span class="jwt-token-part jwt-token-part-{partIndex}">{part}</span>{/each}</div>
      {/if}
      <div class="jwt-sections">
        <section class="jwt-section">
          <h3>Header</h3>
          <div class="jwt-claims">
            {#each jwtHeaderRows(decoded.header) as [key, value], eachIndex (eachIndex)}
              <div class="jwt-claim-row">
                <span class="jwt-claim-key">{key}</span>
                <span class="jwt-claim-value">{formatJwtClaimValue(value)}</span>
              </div>
            {/each}
          </div>
        </section>
        <section class="jwt-section">
          <h3>Claims</h3>
          <div class="jwt-claims">
            {#each jwtClaimRows(decoded.payload) as [key, value], eachIndex (eachIndex)}
              <div class="jwt-claim-row">
                <span class="jwt-claim-key">{key}</span>
                <span class="jwt-claim-value">
                  {formatJwtClaimValue(value)}
                  {#if formatJwtNumericDate(key, value)}
                    <small>{formatJwtNumericDate(key, value)}</small>
                  {/if}
                </span>
              </div>
            {:else}
              <div class="jwt-claims-empty">No claims. {token ? 'Add them in Payload, or set Expires in to add iat and exp.' : 'The payload is an empty object.'}</div>
            {/each}
          </div>
        </section>
      </div>
    {:else}
      <div class="jwt-error-message">{decoded.error}</div>
    {/if}
  </div>
{/snippet}

{#if vm.requestType === 'ai' && vm.aiProvider === 'kurlo'}
  <p class="auth-connection-note" role="note">This request uses the default connection from Settings → AI, which adds its own key. The auth below is not sent.</p>
{/if}
<div class="auth-section">
  <div class="auth-type-column">
    <span class="field-label">Auth type</span>
    <Select
      className="auth-select"
  floating
      ariaLabel="Auth type"
      value={vm.authType}
      options={authOptions.map(option => ({ value: option.value, label: option.label, separated: vm.requestType === 'grpc' && option.value === 'none' }))}
      onChange={type => vm.selectAuthType(type as typeof vm.authType)}
    />
  </div>
  <div class="auth-fields">
    {#if vm.authType === 'bearer'}
      <label class="field-label" for="bearer-token">Token</label>
      <div class="bearer-token-row">
        <div class="bearer-token-input-wrap">
          <SecretInput id="bearer-token" className="field field-input field-mono" bind:value={vm.bearerToken} suggestions={vm.variableSuggestions} placeholder="Enter bearer token" visible={bearerTokenVisible} />
          {#if !bearerMissing}
            <button
              class="btn btn-ghost btn-icon btn-xs token-visibility-btn"
              type="button"
              aria-label={bearerTokenVisible ? 'Hide token' : 'Show token'}
              aria-pressed={bearerTokenVisible}
              onclick={() => (bearerTokenVisible = !bearerTokenVisible)}
            >
              {#if bearerTokenVisible}
                <svg width="0.9375rem" height="0.9375rem" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M2 2l12 12" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
                  <path d="M6.2 6.4a2.1 2.1 0 002.9 2.9M9.4 5.1A2.1 2.1 0 0111 7.2" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>
                  <path d="M6.9 3.4A7.5 7.5 0 018 3.3c3.4 0 5.7 2.5 6.5 3.7a1.2 1.2 0 010 1.3 10.6 10.6 0 01-1.6 1.8M4.6 4.3A10.8 10.8 0 001.5 7a1.2 1.2 0 000 1.3c.8 1.2 3.1 3.7 6.5 3.7a7.4 7.4 0 003-.6" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              {:else}
                <svg width="0.9375rem" height="0.9375rem" viewBox="0 0 16 16" fill="none" aria-hidden="true">
                  <path d="M1.5 7.2C2.3 6 4.6 3.5 8 3.5s5.7 2.5 6.5 3.7a1.2 1.2 0 010 1.3c-.8 1.2-3.1 3.7-6.5 3.7S2.3 9.7 1.5 8.5a1.2 1.2 0 010-1.3z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>
                  <path d="M8 9.8a2.1 2.1 0 100-4.2 2.1 2.1 0 000 4.2z" stroke="currentColor" stroke-width="1.4"/>
                </svg>
              {/if}
            </button>
          {/if}
        </div>
        <button class="btn btn-secondary" type="button" disabled={bearerMissing} onclick={() => (jwtInspectorOpen = !jwtInspectorOpen)}>
          {jwtInspectorOpen ? 'Hide' : 'Decode'}
        </button>
      </div>
      {#if jwtInspectorOpen && !bearerMissing}
        {@render jwtInspector(jwtDecoded, jwtState, 'Signature not verified')}
      {/if}

    {:else if vm.authType === 'basic' || vm.authType === 'digest' || vm.authType === 'ntlm'}
      {#if vm.requestType === 'kafka'}
        <span class="field-label">Mechanism</span>
        <Select bind:value={vm.kafka.mechanism} ariaLabel="SASL mechanism" options={['PLAIN', 'SCRAM-SHA-256', 'SCRAM-SHA-512'].map(value => ({ value, label: value }))} />
      {/if}
      <label class="field-label" for="auth-user">Username</label>
      <VariableInput id="auth-user" className="field field-input" bind:value={vm.basicUser} suggestions={vm.variableSuggestions} placeholder="Enter username" />
      <label class="field-label" for="auth-pass">Password</label>
      <SecretInput id="auth-pass" className="field field-input" bind:value={vm.basicPass} suggestions={vm.variableSuggestions} placeholder="Enter password" />

    {:else if vm.authType === 'apikey'}
      <label class="field-label" for="apikey-name">Key name</label>
      <VariableInput id="apikey-name" className="field field-input" bind:value={vm.apiKeyName} suggestions={vm.variableSuggestions} placeholder="e.g. X-API-Key" />
      <label class="field-label" for="apikey-val">Key value</label>
      <SecretInput id="apikey-val" className="field field-input field-mono" bind:value={vm.apiKeyValue} suggestions={vm.variableSuggestions} placeholder="Enter value" />
      <span class="field-label">Add to</span>
      <div class="segmented radio-group" role="radiogroup">
        {#if vm.requestType === 'grpc'}
          <label class="segmented-item radio-label"><input type="radio" bind:group={vm.apiKeyIn} value="header" /> Metadata</label>
        {:else}
          <label class="segmented-item radio-label"><input type="radio" bind:group={vm.apiKeyIn} value="header" /> Header</label>
          <label class="segmented-item radio-label"><input type="radio" bind:group={vm.apiKeyIn} value="query" /> Query string</label>
        {/if}
      </div>

    {:else if vm.authType === 'oauth2'}
      <span class="field-label">Grant type</span>
      <Select bind:value={vm.oauth2GrantType} options={OAUTH2_GRANT_OPTIONS} className="auth-field-select" ariaLabel="Grant type" />
      {#if vm.oauth2GrantType === 'authorization_code'}
        <label class="field-label" for="oauth2-auth-url">Authorization URL</label>
        <VariableInput id="oauth2-auth-url" className="field field-input" bind:value={vm.oauth2AuthURL} suggestions={vm.variableSuggestions} placeholder="https://auth.example.com/oauth/authorize" />
      {/if}
      {#if vm.oauth2GrantType === 'device_code'}
        <label class="field-label" for="oauth2-device-url">Device authorization URL</label>
        <VariableInput id="oauth2-device-url" className="field field-input" bind:value={vm.oauth2DeviceAuthURL} suggestions={vm.variableSuggestions} placeholder="https://auth.example.com/oauth/device/code" />
      {/if}
      <label class="field-label" for="oauth2-url">Token URL</label>
      <VariableInput id="oauth2-url" className="field field-input" bind:value={vm.oauth2TokenURL} suggestions={vm.variableSuggestions} placeholder="https://auth.example.com/oauth/token" />
      {#if vm.oauth2GrantType === 'password'}
        <div class="auth-grid-2">
          <div>
            <label class="field-label" for="oauth2-username">Username</label>
            <VariableInput id="oauth2-username" className="field field-input" bind:value={vm.oauth2Username} suggestions={vm.variableSuggestions} />
          </div>
          <div>
            <label class="field-label" for="oauth2-password">Password</label>
            <SecretInput id="oauth2-password" className="field field-input" bind:value={vm.oauth2Password} suggestions={vm.variableSuggestions} />
          </div>
        </div>
      {/if}
      <label class="field-label" for="oauth2-id">Client ID</label>
      <VariableInput id="oauth2-id" className="field field-input" bind:value={vm.oauth2ClientID} suggestions={vm.variableSuggestions} />
      <span class="field-label">Client authentication</span>
      <Select bind:value={vm.oauth2ClientAuth} options={OAUTH2_CLIENT_AUTH_OPTIONS} className="auth-field-select" ariaLabel="Client authentication method" />
      {#if vm.oauth2ClientAuth !== 'private_key_jwt'}
        <label class="field-label" for="oauth2-secret">Client secret{#if vm.oauth2GrantType === 'authorization_code'} <span class="field-label-hint">(optional with PKCE)</span>{/if}</label>
        <SecretInput id="oauth2-secret" className="field field-input" bind:value={vm.oauth2Secret} suggestions={vm.variableSuggestions} />
      {/if}
      {#if vm.oauth2ClientAuth === 'private_key_jwt'}
        <label class="field-label" for="oauth2-private-key">Private key (PEM) <span class="field-label-hint">— accepts a {'{{variable}}'} so it can live in workspace secrets</span></label>
        <SecretInput id="oauth2-private-key" className="field field-input field-mono oauth2-key-input" bind:value={vm.oauth2AssertionPrivateKey} placeholder="-----BEGIN PRIVATE KEY-----" multiline />
        <div class="auth-grid-2">
          <div>
            <label class="field-label" for="oauth2-kid">Key ID <span class="field-label-hint">(optional)</span></label>
            <VariableInput id="oauth2-kid" className="field field-input field-mono" bind:value={vm.oauth2AssertionKeyID} suggestions={vm.variableSuggestions} />
          </div>
          <div>
            <label class="field-label" for="oauth2-alg">Algorithm <span class="field-label-hint">(auto)</span></label>
            <VariableInput id="oauth2-alg" className="field field-input field-mono" bind:value={vm.oauth2AssertionAlgorithm} suggestions={vm.variableSuggestions} placeholder="RS256" />
          </div>
        </div>
      {/if}
      {#if vm.oauth2ClientAuth === 'client_secret_jwt' || vm.oauth2ClientAuth === 'private_key_jwt'}
        <label class="field-label" for="oauth2-assertion-aud">Assertion audience <span class="field-label-hint">(defaults to the token URL)</span></label>
        <VariableInput id="oauth2-assertion-aud" className="field field-input" bind:value={vm.oauth2AssertionAudience} suggestions={vm.variableSuggestions} placeholder="https://auth.example.com/oauth/token" />
      {/if}
      <label class="field-label" for="oauth2-scope">Scope</label>
      <VariableInput id="oauth2-scope" className="field field-input" bind:value={vm.oauth2Scope} suggestions={vm.variableSuggestions} placeholder="e.g. read write" />
      <label class="field-label" for="oauth2-audience">Audience <span class="field-label-hint">(optional — required by some providers)</span></label>
      <VariableInput id="oauth2-audience" className="field field-input" bind:value={vm.oauth2Audience} suggestions={vm.variableSuggestions} placeholder="https://api.example.com" />
      {#if vm.oauth2GrantType === 'authorization_code'}
        <label class="check-label oauth2-pkce-row"><input class="check" type="checkbox" bind:checked={vm.oauth2UsePKCE} /> Use PKCE (recommended)</label>
      {/if}
      {#if oauth2Prompt}
        <div class="oauth2-device-prompt">
          <p class="oauth2-device-lead">Sign in on another device, then enter this code:</p>
          <output class="oauth2-device-code">{oauth2Prompt.userCode}</output>
          <p class="oauth2-device-uri">{oauth2Prompt.verificationUri}</p>
        </div>
      {/if}
      <div class="oauth2-token-row">
        <button class="btn btn-secondary" type="button" disabled={oauth2Busy} onclick={vm.fetchOAuth2Token}>
          {#if oauth2Busy}<BirdSpinner />{/if}
          {oauth2ActionLabel}
        </button>
        {#if vm.oauth2RefreshToken && !isWorkspaceSecretReference(vm.oauth2RefreshToken)}
          <button class="btn btn-secondary" type="button" disabled={oauth2Busy} onclick={vm.refreshOAuth2Token}>Refresh token</button>
        {/if}
        {#if vm.oauth2Token && !isWorkspaceSecretReference(vm.oauth2Token)}<span class="oauth2-token-badge">Token acquired <CheckIcon /></span>{/if}
      </div>
      {#if isWorkspaceSecretReference(vm.oauth2Token)}
        <span class="field-label-hint">The access token is unavailable on this device.</span>
      {:else if vm.oauth2Token}
        <span class="field-label">Current token</span>
        <input class="field field-input field-mono" type="password" readonly value={vm.oauth2Token} onclick={selectInputText} autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck={false} />
        {#if oauth2ExpiryLabel}<span class="oauth2-expiry-hint">{oauth2ExpiryLabel}</span>{/if}
      {/if}

    {:else if vm.authType === 'jwt'}
      <div class="auth-grid-2">
        <div>
          <span class="field-label">Algorithm</span>
          <Select bind:value={vm.jwt.algorithm} options={JWT_ALGORITHM_OPTIONS} className="auth-field-select" ariaLabel="JWT algorithm" />
        </div>
        <div>
          <span class="field-label">Add token to</span>
          <div class="segmented radio-group" role="radiogroup" aria-label="Add JWT to">
            {#if vm.requestType === 'grpc'}
              <label class="segmented-item radio-label"><input type="radio" bind:group={vm.jwt.addTo} value="header" /> Metadata</label>
            {:else}
              <label class="segmented-item radio-label"><input type="radio" bind:group={vm.jwt.addTo} value="header" /> Header</label>
              <label class="segmented-item radio-label"><input type="radio" bind:group={vm.jwt.addTo} value="query" /> Query string</label>
            {/if}
          </div>
        </div>
        {#if jwtUsesSecret}
          <div class="auth-grid-span">
            <label class="field-label" for="jwt-secret">Secret</label>
            <SecretInput id="jwt-secret" className="field field-input field-mono" bind:value={vm.jwt.secret} suggestions={vm.variableSuggestions} placeholder={'Shared secret or {{variable}}'} />
            <label class="check-label jwt-secret-base64"><input class="check" type="checkbox" bind:checked={vm.jwt.secretBase64} /> Secret is base64-encoded</label>
          </div>
        {:else}
          <div class="auth-grid-span">
            <label class="field-label" for="jwt-private-key">Private key (PEM) <span class="field-label-hint">— accepts a {'{{variable}}'} so it can live in workspace secrets</span></label>
            <SecretInput id="jwt-private-key" className="field field-input field-mono oauth2-key-input" bind:value={vm.jwt.privateKey} placeholder="-----BEGIN PRIVATE KEY-----" multiline />
          </div>
        {/if}
        {#if vm.jwt.addTo === 'query' && vm.requestType !== 'grpc'}
          <div>
            <label class="field-label" for="jwt-query-param">Query parameter</label>
            <VariableInput id="jwt-query-param" className="field field-input field-mono" bind:value={vm.jwt.queryParam} suggestions={vm.variableSuggestions} placeholder="token" />
          </div>
        {:else}
          <div>
            <label class="field-label" for="jwt-header-prefix">Header prefix</label>
            <VariableInput id="jwt-header-prefix" className="field field-input field-mono" bind:value={vm.jwt.headerPrefix} suggestions={vm.variableSuggestions} placeholder="Bearer" />
          </div>
        {/if}
        <div>
          <label class="field-label" for="jwt-expires-in">Expires in, seconds <span class="field-label-hint">(adds iat and exp)</span></label>
          <input id="jwt-expires-in" class="field field-input field-mono" bind:value={vm.jwt.expiresIn} inputmode="numeric" placeholder="Not set" spellcheck="false" autocomplete="off" autocorrect="off" autocapitalize="none" />
        </div>
      </div>
      <span class="field-label">Payload <span class="field-label-hint">— JSON claims, {'{{variables}}'} are resolved on send</span></span>
      <div class="jwt-editor">
        <CodeEditor
          bind:value={vm.jwt.payload}
          viewStateKey={vm.activeRequestId ? `jwt-payload:${vm.activeRequestId}` : ''}
          language="json"
          minHeight="5rem"
          maxHeight="14rem"
          ariaLabel="JWT payload"
          variableSuggestions={vm.variableSuggestions}
          placeholder={'{ "sub": "{{userId}}", "role": "admin" }'}
        />
      </div>
      <details class="oauth1-advanced">
        <summary class="field-label">Advanced</summary>
        <span class="field-label">Extra header fields <span class="field-label-hint">— JSON, for example kid; alg is set from the algorithm</span></span>
        <div class="jwt-editor">
          <CodeEditor
            bind:value={vm.jwt.headers}
            viewStateKey={vm.activeRequestId ? `jwt-headers:${vm.activeRequestId}` : ''}
            language="json"
            minHeight="3.25rem"
            maxHeight="8rem"
            ariaLabel="JWT header fields"
            variableSuggestions={vm.variableSuggestions}
            placeholder={'{ "kid": "key-1" }'}
          />
        </div>
      </details>
      <div class="jwt-preview-row">
        <button class="btn btn-secondary" type="button" onclick={previewJwt} disabled={jwtPreviewLoading}>
          {#if jwtPreviewLoading}<BirdSpinner />{/if}
          Preview token
        </button>
        <span class="field-label-hint">Shows the token as it would go out now, with variables and iat/exp filled in. Kurlo signs a fresh one on every send.</span>
      </div>
      {#if jwtPreview?.error}
        <div class="jwt-inspector jwt-inspector-error" role="alert"><div class="jwt-error-message">{jwtPreview.error}</div></div>
      {:else if jwtPreviewDecoded}
        {@render jwtInspector(jwtPreviewDecoded, jwtPreviewState, 'With the active environment', jwtPreview?.token ?? '')}
      {/if}

    {:else if vm.authType === 'oauth1'}
      <div class="auth-grid-2">
        <div>
          <span class="field-label">Signature method</span>
          <Select bind:value={vm.oauth1.signatureMethod} options={OAUTH1_SIGNATURE_OPTIONS} className="auth-field-select" ariaLabel="Signature method" />
        </div>
        <div>
          <span class="field-label">Add parameters to</span>
          <div class="segmented radio-group" role="radiogroup" aria-label="Add OAuth 1.0 parameters to">
            <label class="segmented-item radio-label"><input type="radio" bind:group={vm.oauth1.addTo} value="header" /> Header</label>
            <label class="segmented-item radio-label"><input type="radio" bind:group={vm.oauth1.addTo} value="query" /> Query</label>
            <label class="segmented-item radio-label"><input type="radio" bind:group={vm.oauth1.addTo} value="body" /> Body</label>
          </div>
        </div>
        <div>
          <label class="field-label" for="oauth1-consumer-key">Consumer key</label>
          <VariableInput id="oauth1-consumer-key" className="field field-input field-mono" bind:value={vm.oauth1.consumerKey} suggestions={vm.variableSuggestions} />
        </div>
        {#if !oauth1UsesRsa}
          <div>
            <label class="field-label" for="oauth1-consumer-secret">Consumer secret</label>
            <SecretInput id="oauth1-consumer-secret" className="field field-input field-mono" bind:value={vm.oauth1.consumerSecret} suggestions={vm.variableSuggestions} />
          </div>
        {/if}
        {#if oauth1UsesRsa}
          <div class="auth-grid-span">
            <label class="field-label" for="oauth1-private-key">Private key (PEM) <span class="field-label-hint">— accepts a {'{{variable}}'} so it can live in workspace secrets</span></label>
            <SecretInput id="oauth1-private-key" className="field field-input field-mono oauth2-key-input" bind:value={vm.oauth1.privateKey} placeholder="-----BEGIN PRIVATE KEY-----" multiline />
          </div>
        {/if}
        <div>
          <label class="field-label" for="oauth1-token">Access token <span class="field-label-hint">(optional)</span></label>
          <SecretInput id="oauth1-token" className="field field-input field-mono" bind:value={vm.oauth1.token} suggestions={vm.variableSuggestions} />
        </div>
        {#if !oauth1UsesRsa}
          <div>
            <label class="field-label" for="oauth1-token-secret">Token secret <span class="field-label-hint">(optional)</span></label>
            <SecretInput id="oauth1-token-secret" className="field field-input field-mono" bind:value={vm.oauth1.tokenSecret} suggestions={vm.variableSuggestions} />
          </div>
        {/if}
      </div>
      <details class="oauth1-advanced">
        <summary class="field-label">Advanced</summary>
        <div class="auth-grid-2">
          <div>
            <label class="field-label" for="oauth1-realm">Realm</label>
            <VariableInput id="oauth1-realm" className="field field-input" bind:value={vm.oauth1.realm} suggestions={vm.variableSuggestions} />
          </div>
          <div>
            <label class="field-label" for="oauth1-callback">Callback URL</label>
            <VariableInput id="oauth1-callback" className="field field-input" bind:value={vm.oauth1.callback} suggestions={vm.variableSuggestions} placeholder="https://example.com/callback" />
          </div>
          <div>
            <label class="field-label" for="oauth1-verifier">Verifier</label>
            <VariableInput id="oauth1-verifier" className="field field-input field-mono" bind:value={vm.oauth1.verifier} suggestions={vm.variableSuggestions} />
          </div>
          <div>
            <label class="field-label" for="oauth1-version">Version</label>
            <VariableInput id="oauth1-version" className="field field-input field-mono" bind:value={vm.oauth1.version} suggestions={vm.variableSuggestions} placeholder="1.0" />
          </div>
          <div>
            <label class="field-label" for="oauth1-timestamp">Timestamp</label>
            <VariableInput id="oauth1-timestamp" className="field field-input field-mono" bind:value={vm.oauth1.timestamp} suggestions={vm.variableSuggestions} placeholder="Generated on send" />
          </div>
          <div>
            <label class="field-label" for="oauth1-nonce">Nonce</label>
            <VariableInput id="oauth1-nonce" className="field field-input field-mono" bind:value={vm.oauth1.nonce} suggestions={vm.variableSuggestions} placeholder="Generated on send" />
          </div>
        </div>
        <div class="oauth1-checks">
          <label class="check-label"><input class="check" type="checkbox" bind:checked={vm.oauth1.includeBodyHash} /> Include body hash <span class="field-label-hint">(oauth_body_hash)</span></label>
          <label class="check-label"><input class="check" type="checkbox" bind:checked={vm.oauth1.addEmptyParams} /> Sign empty parameters</label>
        </div>
      </details>

    {:else if vm.authType === 'aws'}
      <div class="auth-grid-2">
        <div>
          <label class="field-label" for="aws-key">Access key ID</label>
          <SecretInput id="aws-key" className="field field-input field-mono" bind:value={vm.awsAccessKey} suggestions={vm.variableSuggestions} visible />
        </div>
        <div>
          <label class="field-label" for="aws-secret">Secret access key</label>
          <SecretInput id="aws-secret" className="field field-input field-mono" bind:value={vm.awsSecretKey} suggestions={vm.variableSuggestions} />
        </div>
        <div class="auth-grid-span">
          <label class="field-label" for="aws-session-token">Session token <span class="field-label-hint">(temporary credentials from STS / SSO)</span></label>
          <SecretInput id="aws-session-token" className="field field-input field-mono" bind:value={vm.awsSessionToken} suggestions={vm.variableSuggestions} />
        </div>
        {#if vm.requestType !== 'kafka'}
        <div>
          <label class="field-label" for="aws-region">Region</label>
          <VariableInput id="aws-region" className="field field-input" bind:value={vm.awsRegion} suggestions={vm.variableSuggestions} placeholder="us-east-1" />
        </div>
        <div>
          <label class="field-label" for="aws-service">Service</label>
          <VariableInput id="aws-service" className="field field-input" bind:value={vm.awsService} suggestions={vm.variableSuggestions} placeholder="execute-api" />
        </div>
        {/if}
      </div>

    {:else if vm.authType === 'nkey'}
      <label class="field-label" for="nats-seed">User seed</label>
      <SecretInput id="nats-seed" className="field field-input field-mono" bind:value={vm.natsSeed} suggestions={vm.variableSuggestions} placeholder="SU…" />
      <p class="auth-none-hint">Kurlo signs the server’s challenge with this seed and never sends it.</p>
    {:else if vm.authType === 'natscreds'}
      <span class="field-label">Credentials file</span>
      <FilePathField variant="cell" bind:value={vm.natsCredentials} ariaLabel="NATS credentials file" dialogTitle="Choose a NATS .creds file" placeholder="path/to/user.creds" suggestions={vm.variableSuggestions} />
      <p class="auth-none-hint">A path to a <code>.creds</code> file, or a secret variable with its contents.</p>
    {:else if vm.authType === 'clientcert'}
      <p class="auth-none-hint">Signs in as the user named in the client certificate from <strong>Settings</strong>. Needs an <code>amqps://</code> address and the EXTERNAL mechanism turned on in the broker.</p>
    {:else if vm.authType === 'inherit'}
      <p class="auth-none-hint">Uses the auth of the nearest folder or the collection that sets one. With no parent auth, none is sent.</p>
    {:else}
      <p class="auth-none-hint">{vm.requestType === 'amqp' ? 'Uses the name and password from the address, or guest, which RabbitMQ usually accepts only on its own machine.' : 'No authentication will be added to this request.'}</p>
    {/if}
  </div>
</div>
