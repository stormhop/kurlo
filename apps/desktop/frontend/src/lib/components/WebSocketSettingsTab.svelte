<script lang="ts">
  import SettingRow from './SettingRow.svelte';
  import ClientCertSetting from './ClientCertSetting.svelte';
  import HostOverridesSetting from './HostOverridesSetting.svelte';
  import Switch from './Switch.svelte';
  import { editorVm } from '../stores/editorVm';
  import { networkStore } from '../stores/network.svelte';
  import { sslVerificationNote } from '../network';
  import BrowserSecuritySettings from './BrowserSecuritySettings.svelte';

  const vm = editorVm();
</script>

<div class="settings-section ws-settings-section">
  <div class="settings-header">
    <div>
      <span class="settings-title">WebSocket settings</span>
      <span class="settings-subtitle">Applied during the handshake and while receiving messages.</span>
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

    <SettingRow title="Handshake request timeout" description="Set how long the handshake request should wait before timing out in milliseconds. To never time out, set to 0.">
      <input class="field setting-number" type="number" bind:value={vm.wsHandshakeTimeoutMs} min="0" max="300000" step="1000" oninput={() => vm.markRequestSettingOverride('wsHandshakeTimeoutMs')} />
    </SettingRow>

    <SettingRow title="Reconnection attempts" description="Maximum reconnection attempts when the connection closes abruptly.">
      <input class="field setting-number" type="number" bind:value={vm.wsReconnectAttempts} min="0" max="50" step="1" oninput={() => vm.markRequestSettingOverride('wsReconnectAttempts')} />
    </SettingRow>

    <SettingRow title="Reconnection interval" description="Interval between each reconnection attempt in milliseconds.">
      <input class="field setting-number" type="number" bind:value={vm.wsReconnectIntervalMs} min="0" max="60000" step="500" oninput={() => vm.markRequestSettingOverride('wsReconnectIntervalMs')} />
    </SettingRow>

    <SettingRow title="Maximum message size" description="Maximum allowed message size in MB. To receive messages of any size, set to 0.">
      <input class="field setting-number" type="number" bind:value={vm.wsMaxMessageSizeMb} min="0" max="512" step="1" oninput={() => vm.markRequestSettingOverride('wsMaxMessageSizeMb')} />
    </SettingRow>

    <SettingRow title="Keep-alive interval" description="How often to ping the server to hold the connection open. Leave at 0 for the default; set -1 to stop pinging entirely.">
      <input class="field setting-number" type="number" bind:value={vm.wsKeepAliveIntervalMs} min="-1" max="300000" step="1000" oninput={() => vm.markRequestSettingOverride('wsKeepAliveIntervalMs')} />
    </SettingRow>

    <HostOverridesSetting />

    <BrowserSecuritySettings includeEnforceCORS={false} />
  </div>
</div>
