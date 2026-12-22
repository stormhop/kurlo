<script lang="ts">
  import SettingRow from './SettingRow.svelte';
  import { editorVm } from '../stores/editorVm';

  const vm = editorVm();
</script>

<SettingRow title="Host overrides" note={vm.collectionSettingDefaultNote('hostOverrides')} noteMuted={!vm.collectionSettingIsInherited('hostOverrides')}>
  {#snippet description()}Connect to another address without changing DNS or the URL, like <code>curl --resolve</code>. Separate several with commas.{/snippet}
  <input class="field field-mono kv-input setting-proxy" type="text" aria-label="Host overrides" placeholder="api.example.com=10.0.0.5" bind:value={vm.hostOverrides} spellcheck="false" autocomplete="off" oninput={() => vm.markRequestSettingOverride('hostOverrides')} autocorrect="off" autocapitalize="none" />
</SettingRow>
