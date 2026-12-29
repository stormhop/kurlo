<script lang="ts">
  import SettingRow from './SettingRow.svelte';
  import Switch from './Switch.svelte';
  import ClientCertSetting from './ClientCertSetting.svelte';
  import HostOverridesSetting from './HostOverridesSetting.svelte';
  import { editorVm } from '../stores/editorVm';
  import { networkStore } from '../stores/network.svelte';
  import { sslVerificationNote } from '../network';
  import Select from './Select.svelte';
  import BrowserSecuritySettings from './BrowserSecuritySettings.svelte';

  const vm = editorVm();

  const HTTP_VERSION_OPTIONS = [
    { value: 'auto', label: 'Auto' },
    { value: '1.1', label: 'HTTP/1.1' },
    { value: '2', label: 'HTTP/2 preferred' },
  ];

  const subscription = $derived(vm.requestType === 'graphql' && vm.graphqlIsSubscription());
  const sse = $derived(vm.requestType === 'http' && vm.method === 'SSE');
  let permission = $state<HTMLDivElement>();
  const fromReport = $derived(vm.postmanTarget?.section === 'settings' && vm.activeRequestId === vm.postmanTarget.id);
  $effect(() => {
    if (fromReport) permission?.scrollIntoView({ block: 'center' });
  });
  const redirects = $derived(!subscription);
  const scripts = $derived(!subscription && !sse);
</script>

<div class="settings-section">
  <div class="settings-header">
    <div>
      <span class="settings-title">Request settings</span>
      <span class="settings-subtitle">Kept with this request. Save them as the default to start new requests with the same values.</span>
    </div>
    <div class="settings-actions">
      <button class="btn btn-ghost" type="button" onclick={vm.resetRequestSettings}>Reset</button>
      <button class="btn btn-secondary" class:feedback-ok={vm.settingsSaved} type="button" onclick={vm.saveRequestSettings}>
        {vm.settingsSaved ? 'Saved as default' : 'Save as default'}
      </button>
    </div>
  </div>

  {#if vm.appliedCollectionDefaultNotes.length}
    <div class="collection-defaults-applied" aria-label="Applied collection defaults">
      <strong>Applied collection defaults</strong>
      <span>
        {#each vm.appliedCollectionDefaultNotes as note, eachIndex (eachIndex)}
          <em>{note}</em>
        {/each}
      </span>
    </div>
  {/if}

  <div class="settings-list">
    {#if !subscription}
    <SettingRow title="HTTP version" description="Select HTTP/1.1 or prefer HTTP/2 when the server can negotiate it." note={vm.collectionSettingDefaultNote('httpVersion')} noteMuted={!vm.collectionSettingIsInherited('httpVersion')}>
      <Select bind:value={vm.httpVersion} options={HTTP_VERSION_OPTIONS} className="setting-select" onChange={() => vm.markRequestSettingOverride('httpVersion')} />
    </SettingRow>
    {/if}

    <SettingRow title="Enable SSL certificate verification" description="Verify TLS certificates when sending the request." note={sslVerificationNote(networkStore.skipTLSVerification, vm.collectionSettingDefaultNote('enableSSLVerification'))} noteMuted={!networkStore.skipTLSVerification && !vm.collectionSettingIsInherited('enableSSLVerification')}>
      <Switch checked={vm.enableSSLVerification} onchange={vm.toggleSSLVerification} />
    </SettingRow>

    <ClientCertSetting />

    {#if redirects}
    <SettingRow title="Automatically follow redirects" description="Follow HTTP 3xx responses as redirects." note={vm.collectionSettingDefaultNote('followRedirects')} noteMuted={!vm.collectionSettingIsInherited('followRedirects')}>
      <Switch bind:checked={vm.followRedirects} onchange={() => vm.markRequestSettingOverride('followRedirects')} />
    </SettingRow>
    {/if}

    {#if redirects && !sse}
    <SettingRow title="Follow original HTTP method" description="Redirect with the original method instead of switching to GET." note={vm.collectionSettingDefaultNote('followOriginalMethod')} noteMuted={!vm.collectionSettingIsInherited('followOriginalMethod')}>
      <Switch bind:checked={vm.followOriginalMethod} disabled={!vm.followRedirects} onchange={() => vm.markRequestSettingOverride('followOriginalMethod')} />
    </SettingRow>
    {/if}

    {#if redirects}
    <SettingRow title="Follow Authorization header" description="Keep Authorization and the API key when a redirect goes to another host." note={vm.collectionSettingDefaultNote('followAuthorizationHeader')} noteMuted={!vm.collectionSettingIsInherited('followAuthorizationHeader')}>
      <Switch bind:checked={vm.followAuthorizationHeader} disabled={!vm.followRedirects} onchange={() => vm.markRequestSettingOverride('followAuthorizationHeader')} />
    </SettingRow>
    {/if}

    {#if redirects}
    <SettingRow title="Remove referer header on redirect" description="Remove the Referer header when a redirect happens." note={vm.collectionSettingDefaultNote('removeRefererHeader')} noteMuted={!vm.collectionSettingIsInherited('removeRefererHeader')}>
      <Switch bind:checked={vm.removeRefererHeader} disabled={!vm.followRedirects} onchange={() => vm.markRequestSettingOverride('removeRefererHeader')} />
    </SettingRow>
    {/if}

    <SettingRow title="Encode URL automatically" description="Encode the URL path and query parameters before sending." note={vm.collectionSettingDefaultNote('encodeUrlAutomatically')} noteMuted={!vm.collectionSettingIsInherited('encodeUrlAutomatically')}>
      <Switch bind:checked={vm.encodeUrlAutomatically} onchange={() => vm.markRequestSettingOverride('encodeUrlAutomatically')} />
    </SettingRow>

    <SettingRow title="Disable cookie jar" description="Prevent cookies from being stored and reused between requests." note={vm.collectionSettingDefaultNote('disableCookieJar')} noteMuted={!vm.collectionSettingIsInherited('disableCookieJar')}>
      <Switch bind:checked={vm.disableCookieJar} onchange={() => vm.markRequestSettingOverride('disableCookieJar')} />
    </SettingRow>

    {#if redirects && !sse}
    <SettingRow title="Compress request body" description="Send the body gzipped with a Content-Encoding: gzip header. The server has to support it." note={vm.collectionSettingDefaultNote('compressRequestBody')} noteMuted={!vm.collectionSettingIsInherited('compressRequestBody')}>
      <Switch bind:checked={vm.compressRequestBody} onchange={() => vm.markRequestSettingOverride('compressRequestBody')} />
    </SettingRow>
    {/if}

    {#if redirects}
    <SettingRow title="Maximum number of redirects" description="Stop following redirects after this many hops." note={vm.collectionSettingDefaultNote('maxRedirects')} noteMuted={!vm.collectionSettingIsInherited('maxRedirects')}>
      <input class="field setting-number" type="number" bind:value={vm.maxRedirects} min="0" max="50" step="1" disabled={!vm.followRedirects} oninput={() => vm.markRequestSettingOverride('maxRedirects')} />
    </SettingRow>
    {/if}

    <SettingRow title="Request timeout" description={subscription ? 'How long to wait for the WebSocket handshake. The subscription then runs until it ends. 0 uses the 30 s default.' : sse ? 'How long to wait for the server to answer. The stream then runs until it ends. 0 waits indefinitely.' : 'Abort the request when it takes longer than this value. 0 waits indefinitely.'} note={vm.collectionSettingDefaultNote('timeoutMs')} noteMuted={!vm.collectionSettingIsInherited('timeoutMs')}>
      <span class="setting-inline-number">
        <input class="field setting-number" type="number" bind:value={vm.timeoutMs} min="0" step="1000" oninput={() => vm.markRequestSettingOverride('timeoutMs')} />
        <span>ms</span>
      </span>
    </SettingRow>

    {#if scripts}
    <SettingRow title="Script timeout" description="How long a pre-request or test script may run. Leave at 0 for the 2000 ms default; raise it for heavy assertion suites or request signing. Waiting for setTimeout does not count." note={vm.collectionSettingDefaultNote('scriptTimeoutMs')} noteMuted={!vm.collectionSettingIsInherited('scriptTimeoutMs')}>
      <span class="setting-inline-number">
        <input class="field setting-number" type="number" bind:value={vm.scriptTimeoutMs} min="0" max="60000" step="500" oninput={() => vm.markRequestSettingOverride('scriptTimeoutMs')} />
        <span>ms</span>
      </span>
    </SettingRow>
    {/if}

    {#if scripts}
    <div bind:this={permission} class:postman-highlight={fromReport}>
    <SettingRow title="Allow pm.sendRequest" description="Let this request's scripts make their own HTTP calls — for fetching a token before the send, or chaining setup. Off by default: scripts have no network access otherwise." note={vm.collectionSettingDefaultNote('allowSendRequest')} noteMuted={!vm.collectionSettingIsInherited('allowSendRequest')}>
      <Switch bind:checked={vm.allowSendRequest} onchange={() => vm.markRequestSettingOverride('allowSendRequest')} />
    </SettingRow>
    </div>
    {/if}

    <SettingRow title="HTTP proxy" description="Route this request through a proxy. Leave empty to use the system proxy (HTTP_PROXY env var)." note={vm.collectionSettingDefaultNote('proxyUrl')} noteMuted={!vm.collectionSettingIsInherited('proxyUrl')}>
      <input class="field field-mono kv-input setting-proxy" type="text" placeholder="http://localhost:8080" bind:value={vm.proxyUrl} spellcheck="false" autocomplete="off" oninput={() => vm.markRequestSettingOverride('proxyUrl')} autocorrect="off" autocapitalize="none" />
    </SettingRow>

    <HostOverridesSetting />

    {#if vm.method === 'SSE'}
      <SettingRow title="Reconnect automatically" description="Reconnect the way a browser EventSource does, resuming from the last event id. Turn this off to see a failing stream stop instead of retrying.">
        <Switch checked={!vm.sseDisableReconnect} onchange={(event) => { vm.sseDisableReconnect = !(event.currentTarget as HTMLInputElement).checked; vm.markRequestSettingOverride('sseDisableReconnect'); }} />
      </SettingRow>

      <SettingRow title="Reconnect interval">
        {#snippet description()}Wait this long before reconnecting. Leave at 0 to follow the interval the server sends in its <code>retry:</code> field.{/snippet}
        <span class="setting-inline-number">
          <input class="field setting-number" type="number" bind:value={vm.sseReconnectIntervalMs} min="0" max="300000" step="500" oninput={() => vm.markRequestSettingOverride('sseReconnectIntervalMs')} />
          <span>ms</span>
        </span>
      </SettingRow>
    {/if}

    <BrowserSecuritySettings />
  </div>
</div>

<style>
  .postman-highlight { background: var(--accent-dim); }
</style>
