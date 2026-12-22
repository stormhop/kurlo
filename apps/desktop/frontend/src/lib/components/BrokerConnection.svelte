<script lang="ts">
  import BirdSpinner from './BirdSpinner.svelte';

  let { discovery, disabled, inspect }: {
    discovery: { busy: boolean; tested: boolean; error: string };
    disabled: boolean;
    inspect: () => void;
  } = $props();

  let state = $derived(discovery.busy ? 'busy' : discovery.tested ? 'ok' : discovery.error ? 'failed' : 'idle');
  let label = $derived(state === 'busy' ? 'Connecting…' : state === 'ok' ? 'Connected' : state === 'failed' ? 'Retry connection' : 'Test connection');
</script>

<div class="broker-connection">
  <button type="button" class="btn btn-ghost btn-sm connection connection--{state}" disabled={disabled || discovery.busy} onclick={inspect}>
    {#if state === 'busy'}<BirdSpinner tone="current" />{:else if state !== 'idle'}<span class="connection-dot" aria-hidden="true"></span>{/if}
    {label}
  </button>
</div>

<style>
  .broker-connection {
    display: flex;
    align-items: center;
    flex: 0 0 auto;
    height: 2.125rem;
    padding-inline: var(--space-1);
  }

  .connection {
    gap: var(--space-1-5);
    white-space: nowrap;
  }

  @container composer (max-width: 37.5rem) {
    .broker-connection {
      position: absolute;
      bottom: 0;
      left: 0;
      height: var(--control-xl);
      padding-inline: 0;
    }
  }

  @container composer (max-width: 14rem) {
    .broker-connection {
      position: static;
      width: 100%;
      border-top: 1px solid var(--border-subtle);
    }

    .connection {
      width: 100%;
      padding-inline: var(--space-1);
      white-space: normal;
    }
  }

  .connection-dot {
    width: 0.4375rem;
    height: 0.4375rem;
    border-radius: 50%;
    background: currentColor;
  }

  .connection--ok { color: var(--success); }
  .connection--failed { color: var(--danger); }
</style>
