<script lang="ts">
  import SettingRow from './SettingRow.svelte';
  import ClientCertSetting from './ClientCertSetting.svelte';
  import HostOverridesSetting from './HostOverridesSetting.svelte';
  import Switch from './Switch.svelte';
  import Select from './Select.svelte';
  import { editorVm } from '../stores/editorVm';
  import { networkStore } from '../stores/network.svelte';
  import { sslVerificationNote } from '../network';
  import BrowserSecuritySettings from './BrowserSecuritySettings.svelte';

  const vm = editorVm();

  const CLIENT_VERSIONS = [
    { value: 'v3', label: 'v3 / v4 (default)' },
    { value: 'v2', label: 'v2 legacy (EIO=3)' },
  ];
</script>

<div class="settings-section ws-settings-section">
  <div class="settings-header">
    <div>
      <span class="settings-title">Socket.IO settings</span>
      <span class="settings-subtitle">Applied during the handshake and while connected.</span>
    </div>
    <div class="settings-actions">
      <button class="btn btn-ghost" type="button" onclick={vm.resetRequestSettings}>Reset</button>
      <button class="btn btn-secondary" class:feedback-ok={vm.settingsSaved} type="button" onclick={vm.saveRequestSettings}>
        {vm.settingsSaved ? 'Saved as default' : 'Save as default'}
      </button>
    </div>
  </div>

  <div class="settings-list">
    <SettingRow title="Enable server certificate verification" description="Verify server certificate when connecting over a secure connection." note={sslVerificationNote(networkStore.skipTLSVerification)}>
      <Switch checked={vm.enableSSLVerification} onchange={vm.toggleSSLVerification} />
    </SettingRow>

    <ClientCertSetting description="Present a client certificate when the server requires mutual TLS over wss://." />

    <SettingRow title="Client version" description="Choose client version that should be used for connecting with the server." element="div">
      <Select bind:value={vm.sioClientVersion} options={CLIENT_VERSIONS} className="setting-select" onChange={() => vm.markRequestSettingOverride('sioClientVersion')} />
    </SettingRow>

    <SettingRow title="Handshake path" description="Set the server path that should be used during the handshake request.">
      <input class="field setting-number sio-text-input" type="text" bind:value={vm.sioPath} placeholder="/socket.io" spellcheck="false" oninput={() => vm.markRequestSettingOverride('sioPath')} autocomplete="off" autocorrect="off" autocapitalize="none" />
    </SettingRow>

    <SettingRow title="Namespace" description="The Socket.IO namespace to connect to.">
      <input class="field setting-number sio-text-input" type="text" bind:value={vm.sioNamespace} placeholder="/" spellcheck="false" oninput={() => vm.markRequestSettingOverride('sioNamespace')} autocomplete="off" autocorrect="off" autocapitalize="none" />
    </SettingRow>

    <SettingRow title="Handshake request timeout" description="Set how long the handshake request should wait before timing out in milliseconds. To never time out, set to 0.">
      <input class="field setting-number" type="number" bind:value={vm.wsHandshakeTimeoutMs} min="0" max="300000" step="1000" oninput={() => vm.markRequestSettingOverride('wsHandshakeTimeoutMs')} />
    </SettingRow>

    <SettingRow title="Reconnection attempts" description="Maximum reconnection attempts when the connection closes abruptly.">
      <input class="field setting-number" type="number" bind:value={vm.wsReconnectAttempts} min="0" max="50" step="1" oninput={() => vm.markRequestSettingOverride('wsReconnectAttempts')} />
    </SettingRow>

    <SettingRow title="Reconnection interval" description="Interval between each reconnection attempt in milliseconds.">
      <input class="field setting-number" type="number" bind:value={vm.wsReconnectIntervalMs} min="0" max="60000" step="500" oninput={() => vm.markRequestSettingOverride('wsReconnectIntervalMs')} />
    </SettingRow>

    <HostOverridesSetting />

    <BrowserSecuritySettings includeEnforceCORS={false} />
  </div>
</div>

<style>
  .sio-text-input {
    font-family: var(--font-mono);
    text-align: left;
  }
  .sio-text-input::placeholder {
    font-family: inherit;
    color: var(--text-3);
  }
</style>
