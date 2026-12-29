<script lang="ts">
  import SettingRow from './SettingRow.svelte';
  import Switch from './Switch.svelte';
  import { editorVm } from '../stores/editorVm';
  import { networkStore } from '../stores/network.svelte';
  import { sslVerificationNote } from '../network';
  import Select from './Select.svelte';
  import { aiSettingErrors } from '../stores/features/ai';
  import { aiConnectionsStore } from '../stores/aiConnections.svelte';

  const vm = editorVm();

  const THINKING_OPTIONS = [
    { value: '', label: 'Model default' },
    { value: 'summarized', label: 'Show summarized' },
  ];

  const connectionOptions = $derived.by(() => {
    const list = aiConnectionsStore.list;
    const fallback = aiConnectionsStore.defaultConnection;
    const options = [
      { value: '', label: fallback ? `Default (${fallback.label})` : 'Default connection' },
      ...list.map(connection => ({ value: connection.id, label: connection.label })),
    ];
    if (vm.aiConnectionId && !list.some(connection => connection.id === vm.aiConnectionId)) options.push({ value: vm.aiConnectionId, label: 'Removed connection' });
    return options;
  });

  const errors = $derived(aiSettingErrors({
    aiTemperature: vm.aiTemperature,
    aiTopP: vm.aiTopP,
    aiMaxTokens: vm.aiMaxTokens,
    aiMaxSteps: vm.aiMaxSteps,
    aiIdleTimeoutSec: vm.aiIdleTimeoutSec,
  }));
</script>

<div class="settings-section">
  <div class="settings-header">
    <div>
      <span class="settings-title">Model</span>
      <span class="settings-subtitle">Leave a field empty to use the provider's default.</span>
    </div>
  </div>

  <div class="settings-list ai-settings-list">
    {#if vm.aiProvider === 'kurlo'}
      <SettingRow title="Connection" description="The connection from Settings → AI this request uses. The request file keeps only its id, never the key." element="div">
        <Select value={vm.aiConnectionId} options={connectionOptions} className="setting-select" ariaLabel="Connection" onChange={value => (vm.aiConnectionId = value)} />
      </SettingRow>
    {/if}

    <SettingRow title="Temperature" description="How random the answer is, from 0 to 2. Lower is more predictable, which helps tests.">
      <span class="ai-setting-control">
        <input id="ai-temperature" class="field ai-number" class:ai-invalid={errors.aiTemperature} inputmode="decimal" placeholder="default" aria-invalid={Boolean(errors.aiTemperature)} aria-describedby={errors.aiTemperature ? 'ai-temperature-error' : undefined} bind:value={vm.aiTemperature} autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck={false} />
        {#if errors.aiTemperature}<span id="ai-temperature-error" class="ai-field-error" role="alert">{errors.aiTemperature}</span>{/if}
      </span>
    </SettingRow>

    <SettingRow title="Max tokens">
      {#snippet description()}The longest answer the model may write. {vm.aiProvider === 'anthropic' ? 'Anthropic requires a limit; Kurlo sends 8192 when this is empty.' : 'Reasoning models count their thinking against it too.'}{/snippet}
      <span class="ai-setting-control">
        <input id="ai-max-tokens" class="field ai-number" class:ai-invalid={errors.aiMaxTokens} inputmode="numeric" placeholder={vm.aiProvider === 'anthropic' ? '8192' : 'default'} aria-invalid={Boolean(errors.aiMaxTokens)} aria-describedby={errors.aiMaxTokens ? 'ai-max-tokens-error' : undefined} bind:value={vm.aiMaxTokens} autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck={false} />
        {#if errors.aiMaxTokens}<span id="ai-max-tokens-error" class="ai-field-error" role="alert">{errors.aiMaxTokens}</span>{/if}
      </span>
    </SettingRow>

    <SettingRow title="Top P" description="Sample only from the most likely words, from 0 to 1. Change this or temperature, not both.">
      <span class="ai-setting-control">
        <input id="ai-top-p" class="field ai-number" class:ai-invalid={errors.aiTopP} inputmode="decimal" placeholder="default" aria-invalid={Boolean(errors.aiTopP)} aria-describedby={errors.aiTopP ? 'ai-top-p-error' : undefined} bind:value={vm.aiTopP} autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck={false} />
        {#if errors.aiTopP}<span id="ai-top-p-error" class="ai-field-error" role="alert">{errors.aiTopP}</span>{/if}
      </span>
    </SettingRow>

    {#if vm.aiProvider === 'anthropic'}
      <SettingRow title="Thinking" description="Show a summary of the model's thinking above the answer. Thinking that is not shown is still billed." element="div">
        <Select value={vm.aiThinking} options={THINKING_OPTIONS} className="setting-select" ariaLabel="Thinking" onChange={value => (vm.aiThinking = value)} />
      </SettingRow>
    {/if}

    <SettingRow title="Stream the answer" description="Show the answer as it is written and measure the time to the first token. Turn it off for servers that cannot stream.">
      <Switch bind:checked={vm.aiStream} />
    </SettingRow>

    <SettingRow title="Stop after silence" description="Give up when the provider sends nothing for this long. A long answer that keeps streaming is never cut off.">
      <span class="ai-setting-control">
        <span class="ai-number-unit">
          <input id="ai-idle-timeout" class="field ai-number" class:ai-invalid={errors.aiIdleTimeoutSec} inputmode="numeric" placeholder="300" aria-invalid={Boolean(errors.aiIdleTimeoutSec)} aria-describedby={errors.aiIdleTimeoutSec ? 'ai-idle-timeout-error' : undefined} bind:value={vm.aiIdleTimeoutSec} autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck={false} />
          <span>s</span>
        </span>
        {#if errors.aiIdleTimeoutSec}<span id="ai-idle-timeout-error" class="ai-field-error" role="alert">{errors.aiIdleTimeoutSec}</span>{/if}
      </span>
    </SettingRow>
  </div>

  <div class="settings-header ai-settings-network">
    <div>
      <span class="settings-title">Network</span>
      <span class="settings-subtitle">For a local model with a self-signed certificate, or a company proxy in front of the provider.</span>
    </div>
  </div>

  <div class="settings-list">
    <SettingRow title="Verify SSL certificates" description="Turn off only for a server you trust, such as a gateway on your own machine." note={sslVerificationNote(networkStore.skipTLSVerification)}>
      <Switch checked={vm.enableSSLVerification} onchange={vm.toggleSSLVerification} />
    </SettingRow>

    <SettingRow title="HTTP proxy" description="Leave empty to use the system proxy.">
      <input class="field field-mono kv-input setting-proxy" type="text" placeholder="http://localhost:8080" bind:value={vm.proxyUrl} spellcheck="false" autocomplete="off" oninput={() => vm.markRequestSettingOverride('proxyUrl')} autocorrect="off" autocapitalize="none" />
    </SettingRow>
  </div>
</div>

<style>
  .ai-settings-list :global(.settings-row-split) {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: start;
  }
  .ai-setting-control {
    display: flex;
    flex-direction: column;
    align-items: flex-end;
    gap: var(--space-1);
    justify-self: end;
  }
  .ai-number {
    width: 8rem;
    font-family: var(--font-mono);
  }
  .ai-number-unit {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    color: var(--text-3);
    font-size: var(--text-label);
  }
  .ai-invalid,
  .ai-invalid:focus {
    border-color: var(--danger);
    box-shadow: 0 0 0 1px color-mix(in srgb, var(--danger) 35%, transparent);
  }
  .ai-field-error {
    max-width: 14rem;
    color: var(--danger);
    font-size: var(--text-caption);
    line-height: var(--leading-normal);
    text-align: right;
  }
  .ai-settings-network {
    margin-top: var(--space-6);
  }
  @container (max-width: 30rem) {
    .ai-settings-list :global(.settings-row-split) {
      grid-template-columns: minmax(0, 1fr);
    }
    .ai-setting-control {
      align-items: flex-start;
      justify-self: start;
    }
    .ai-field-error {
      text-align: left;
    }
  }
</style>
