<script lang="ts">
  import SettingRow from './SettingRow.svelte';
  import Switch from './Switch.svelte';
  import { editorVm } from '../stores/editorVm';

  const vm = editorVm();

  type Props = { includeEnforceCORS?: boolean };
  const { includeEnforceCORS = true }: Props = $props();
</script>

<SettingRow title="Browser request emulation" description="Send browser-like Origin, User-Agent, and Sec-Fetch headers." note={vm.collectionSettingDefaultNote('browserEmulation')} noteMuted={!vm.collectionSettingIsInherited('browserEmulation')}>
  <Switch bind:checked={vm.browserEmulation} onchange={() => vm.markRequestSettingOverride('browserEmulation')} />
</SettingRow>

<SettingRow title="Browser origin" description="The page origin to emulate, for example http://localhost:5173." note={vm.collectionSettingDefaultNote('browserOrigin')} noteMuted={!vm.collectionSettingIsInherited('browserOrigin')}>
  <input class="field field-mono kv-input setting-proxy" type="text" placeholder="http://localhost:5173" bind:value={vm.browserOrigin} spellcheck="false" autocomplete="off" oninput={() => vm.markRequestSettingOverride('browserOrigin')} autocorrect="off" autocapitalize="none" />
</SettingRow>

<SettingRow title="Include browser credentials" description="Require credentialed CORS rules and apply SameSite cookie rules when sending or storing cookies." note={vm.collectionSettingDefaultNote('browserWithCredentials')} noteMuted={!vm.collectionSettingIsInherited('browserWithCredentials')}>
  <Switch bind:checked={vm.browserWithCredentials} onchange={() => vm.markRequestSettingOverride('browserWithCredentials')} />
</SettingRow>

{#if includeEnforceCORS}
  <SettingRow title="Enforce CORS" description="Run preflight when required, apply SameSite cookie rules, and fail the response when browser CORS checks would block it." note={vm.collectionSettingDefaultNote('browserEnforceCORS')} noteMuted={!vm.collectionSettingIsInherited('browserEnforceCORS')}>
    <Switch bind:checked={vm.browserEnforceCORS} onchange={() => vm.markRequestSettingOverride('browserEnforceCORS')} />
  </SettingRow>
{/if}

<SettingRow title="Enforce CSP connect-src" description="Block the request before the network when the page CSP would reject this URL." note={vm.collectionSettingDefaultNote('browserEnforceCSP')} noteMuted={!vm.collectionSettingIsInherited('browserEnforceCSP')}>
  <Switch bind:checked={vm.browserEnforceCSP} onchange={() => vm.markRequestSettingOverride('browserEnforceCSP')} />
</SettingRow>

<SettingRow title="CSP policy" description="Use the page policy, for example default-src 'self'; connect-src https://api.example.com." tall note={vm.collectionSettingDefaultNote('browserCSP')} noteMuted={!vm.collectionSettingIsInherited('browserCSP')}>
  <textarea class="field field-area setting-textarea" bind:value={vm.browserCSP} spellcheck="false" oninput={() => vm.markRequestSettingOverride('browserCSP')}></textarea>
</SettingRow>
