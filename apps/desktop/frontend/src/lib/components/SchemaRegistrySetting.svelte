<script lang="ts">
  import type { Snippet } from 'svelte';
  import type { RequestSettings, SchemaRegistryAuth } from '../types/models';
  import type { VariableSuggestion } from '../variables';
  import SettingRow from './SettingRow.svelte';
  import Select from './Select.svelte';
  import SecretInput from './SecretInput.svelte';
  import VariableInput from './VariableInput.svelte';

  type RegistryKey = 'schemaRegistryUrl' | 'schemaRegistryAuth' | 'schemaRegistryUser' | 'schemaRegistryPassword';

  let { value, description, note = '', noteMuted = false, suggestions = [], idPrefix, onchange, children }: {
    value: Pick<RequestSettings, RegistryKey>;
    description: string;
    note?: string;
    noteMuted?: boolean;
    suggestions?: VariableSuggestion[];
    idPrefix: string;
    onchange: (field: RegistryKey, value: string) => void;
    children?: Snippet;
  } = $props();

  const AUTH_OPTIONS: { value: SchemaRegistryAuth; label: string }[] = [
    { value: 'none', label: 'None' },
    { value: 'basic', label: 'Username and password' },
    { value: 'bearer', label: 'Bearer token' },
  ];
</script>

<SettingRow title="Schema Registry" {description} {note} {noteMuted} element="div" className="client-cert-setting">
  <div class="client-cert-fields">
    <div class="client-cert-row">
      <label class="client-cert-label" for={`${idPrefix}-url`}>URL</label>
      <div class="registry-control">
        <VariableInput id={`${idPrefix}-url`} className="field field-input" placeholder="https://registry.example.com" {suggestions}
          bind:value={() => value.schemaRegistryUrl, next => onchange('schemaRegistryUrl', next)} />
      </div>
    </div>
    <div class="client-cert-row">
      <span class="client-cert-label">Authentication</span>
      <div class="registry-control">
        <Select ariaLabel="Schema Registry authentication" floating value={value.schemaRegistryAuth} options={AUTH_OPTIONS} onChange={next => onchange('schemaRegistryAuth', next)} />
      </div>
    </div>
    {#if value.schemaRegistryAuth === 'basic'}
      <div class="client-cert-row">
        <label class="client-cert-label" for={`${idPrefix}-user`}>Username</label>
        <div class="registry-control">
          <VariableInput id={`${idPrefix}-user`} className="field field-input" placeholder="API key or username" {suggestions}
            bind:value={() => value.schemaRegistryUser, next => onchange('schemaRegistryUser', next)} />
        </div>
      </div>
    {/if}
    {#if value.schemaRegistryAuth !== 'none'}
      <div class="client-cert-row">
        <label class="client-cert-label" for={`${idPrefix}-password`}>{value.schemaRegistryAuth === 'bearer' ? 'Token' : 'Password'}</label>
        <div class="registry-control">
          <SecretInput id={`${idPrefix}-password`} className="field field-input" {suggestions}
            bind:value={() => value.schemaRegistryPassword, next => onchange('schemaRegistryPassword', next ?? '')} />
        </div>
      </div>
    {/if}
    {@render children?.()}
  </div>
</SettingRow>

<style>
  .registry-control {
    grid-column: 2 / 4;
    min-width: 0;
  }
</style>
