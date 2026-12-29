<script lang="ts">
  import SettingRow from './SettingRow.svelte';
  import Switch from './Switch.svelte';
  import ClientCertSetting from './ClientCertSetting.svelte';
  import { editorVm } from '../stores/editorVm';
  import { networkStore } from '../stores/network.svelte';
  import { sslVerificationNote } from '../network';

  const vm = editorVm();
</script>

<div class="settings-section">
  <div class="settings-header">
    <div>
      <span class="settings-title">gRPC settings</span>
      <span class="settings-subtitle">Connection, TLS, response formatting, and timeouts for this request.</span>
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
    <SettingRow title="Use TLS" description="Connect with TLS unless the target uses grpc:// or http://." note={vm.collectionSettingDefaultNote('grpcUseTls')} noteMuted={!vm.collectionSettingIsInherited('grpcUseTls')}>
      <Switch bind:checked={vm.grpcUseTls} onchange={() => vm.markRequestSettingOverride('grpcUseTls')} />
    </SettingRow>

    <SettingRow title="Enable server certificate verification" description="Verify the server certificate when invoking a method over a secure connection." note={sslVerificationNote(networkStore.skipTLSVerification, vm.collectionSettingDefaultNote('enableSSLVerification'))} noteMuted={!networkStore.skipTLSVerification && !vm.collectionSettingIsInherited('enableSSLVerification')}>
      <Switch bind:checked={vm.enableSSLVerification} onchange={() => vm.markRequestSettingOverride('enableSSLVerification')} />
    </SettingRow>

    <SettingRow title="Overwrite server name for certificate verification" description="Use this value for TLS SNI, authority, and certificate hostname checks." note={vm.collectionSettingDefaultNote('grpcServerName')} noteMuted={!vm.collectionSettingIsInherited('grpcServerName')}>
      <input class="field field-input" type="text" bind:value={vm.grpcServerName} placeholder="api.example.com" spellcheck="false" autocomplete="off" oninput={() => vm.markRequestSettingOverride('grpcServerName')} autocorrect="off" autocapitalize="none" />
    </SettingRow>

    <ClientCertSetting description="Present a certificate for servers that require mutual TLS. Used when TLS is on. Set it on a collection to reuse it across requests." />

    <SettingRow title="Include fields with default values in the response" description="Render default protobuf field values in response messages." note={vm.collectionSettingDefaultNote('grpcIncludeDefaultValues')} noteMuted={!vm.collectionSettingIsInherited('grpcIncludeDefaultValues')}>
      <Switch bind:checked={vm.grpcIncludeDefaultValues} onchange={() => vm.markRequestSettingOverride('grpcIncludeDefaultValues')} />
    </SettingRow>

    <SettingRow title="Maximum response message size" description="Maximum allowed response message size in MB. Set to 0 to receive messages of any size." note={vm.collectionSettingDefaultNote('grpcMaxResponseMessageSizeMb')} noteMuted={!vm.collectionSettingIsInherited('grpcMaxResponseMessageSizeMb')}>
      <span class="setting-inline-number">
        <input class="field setting-number" type="number" bind:value={vm.grpcMaxResponseMessageSizeMb} min="0" max="2048" step="1" oninput={() => vm.markRequestSettingOverride('grpcMaxResponseMessageSizeMb')} />
        <span>MB</span>
      </span>
    </SettingRow>

    <SettingRow title="Connection timeout" description="Deadline for the call in milliseconds. A client or bidirectional stream you send by hand is only limited while it connects. 0 waits indefinitely." note={vm.collectionSettingDefaultNote('timeoutMs')} noteMuted={!vm.collectionSettingIsInherited('timeoutMs')}>
      <span class="setting-inline-number">
        <input class="field setting-number" type="number" bind:value={vm.timeoutMs} min="0" max="300000" step="1000" oninput={() => vm.markRequestSettingOverride('timeoutMs')} />
        <span>ms</span>
      </span>
    </SettingRow>
  </div>
</div>
