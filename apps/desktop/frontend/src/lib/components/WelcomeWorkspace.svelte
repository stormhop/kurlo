<script lang="ts">
  import MenuIcon from './MenuIcon.svelte';
  import Keycaps from './Keycaps.svelte';
  import KurloBird from './KurloBird.svelte';

  let {
    shortcut = '',
    appRuntime = '',
    workspaceBlocked = false,
    onSend,
    onImport,
    onOpenWorkspace,
    onSetUpAgent,
    onExample,
    onDocumentation,
    onDismiss,
  }: {
    shortcut?: string;
    appRuntime?: string;
    workspaceBlocked?: boolean;
    onSend: (input: string) => void;
    onImport: () => void;
    onOpenWorkspace: () => void;
    onSetUpAgent: () => void;
    onExample: () => void;
    onDocumentation: () => void;
    onDismiss: () => void;
  } = $props();

  let input = $state('');
  let field = $state<HTMLInputElement | null>(null);

  $effect(() => {
    if (!workspaceBlocked) field?.focus();
  });

  function submit(event: SubmitEvent) {
    event.preventDefault();
    onSend(input.trim());
  }

  function onWindowKeydown(event: KeyboardEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
    if (event.target === field && input) {
      input = '';
      return;
    }
    onDismiss();
  }
</script>

<svelte:window onkeydown={onWindowKeydown} />

<section class="welcome-workspace" aria-labelledby="welcome-title">
  <div class="welcome-content">
    <header class="welcome-heading">
      <div class="welcome-heading-copy">
        <h1 id="welcome-title">Welcome to Kurlo</h1>
        <p>Paste a URL or a cURL command to send your first request.</p>
      </div>
      <div class="welcome-illustration" aria-hidden="true">
        <KurloBird mode="still" envelope size="4rem" />
      </div>
    </header>
    <form class="welcome-send" onsubmit={submit}>
      <label class="sr-only" for="welcome-url">URL or cURL command</label>
      <input
        id="welcome-url"
        class="welcome-send-input"
        type="text"
        spellcheck="false"
        autocomplete="off"
        autocorrect="off"
        autocapitalize="off"
        placeholder="https://api.example.com/orders or curl …"
        bind:value={input}
        bind:this={field}
        disabled={workspaceBlocked}
      />
      <button class="btn btn-primary btn-lg" type="submit" disabled={workspaceBlocked}>{input.trim() ? 'Send' : 'Open editor'}</button>
    </form>
    <p class="welcome-send-hint">
      Enter sends it and shows the response.
      {#if shortcut}<span class="welcome-send-shortcut"><Keycaps combo={shortcut} runtime={appRuntime} /> blank request</span>{/if}
    </p>
    <div class="welcome-actions">
      <button class="btn welcome-action" type="button" onclick={onImport} disabled={workspaceBlocked}>
        <span class="welcome-action-icon"><MenuIcon name="import" /></span>
        <span class="welcome-action-copy"><strong>Import a collection</strong><span>Postman, Insomnia, Bruno, OpenAPI, AsyncAPI, WSDL, HAR or .http, or drop a file into the window</span></span>
        <span class="welcome-arrow" aria-hidden="true">→</span>
      </button>
      <button class="btn welcome-action" type="button" onclick={onExample} disabled={workspaceBlocked}>
        <span class="welcome-action-icon"><MenuIcon name="play" /></span>
        <span class="welcome-action-copy"><strong>Try an example</strong><span>Opens a sample request you can send and change</span></span>
        <span class="welcome-arrow" aria-hidden="true">→</span>
      </button>
      <button class="btn welcome-action" type="button" onclick={onSetUpAgent}>
        <span class="welcome-action-icon">
          <svg width="0.9375rem" height="0.9375rem" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5 13.6 8a2 2 0 0 0 1.4 1.4l4.5 1.6-4.5 1.6a2 2 0 0 0-1.4 1.4L12 18.5 10.4 14A2 2 0 0 0 9 12.6L4.5 11 9 9.4A2 2 0 0 0 10.4 8z"/><path d="M18.5 3v3M17 4.5h3"/></svg>
        </span>
        <span class="welcome-action-copy"><strong>Let an agent help</strong><span>Use your model, Claude Code or Codex</span></span>
        <span class="welcome-arrow" aria-hidden="true">→</span>
      </button>
    </div>
    <div class="welcome-footer">
      <div class="welcome-links">
        <button class="btn-link" type="button" onclick={onOpenWorkspace}><MenuIcon name="folder" />Open a folder</button>
        <button class="btn-link" type="button" onclick={onDocumentation}>Documentation<MenuIcon name="open" /></button>
      </div>
      <button class="btn btn-ghost btn-sm welcome-skip" type="button" onclick={onDismiss}>Skip for now</button>
    </div>
    <p class="welcome-privacy"><MenuIcon name="lock" />No account. No telemetry. Your data stays local.</p>
  </div>
</section>

<style>
  .welcome-workspace {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-height: 0;
    overflow: auto;
  }

  .welcome-content {
    width: 100%;
    max-width: 34rem;
    margin: auto;
    padding: var(--space-6);
  }

  .welcome-heading {
    display: flex;
    align-items: center;
    gap: var(--space-5);
    margin-bottom: var(--space-4);
  }
  .welcome-heading-copy { flex: 1; min-width: 0; }
  .welcome-illustration {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }
  .welcome-illustration :global(.kurlo-bird) { transform: scaleX(-1); }
  .welcome-heading h1 {
    font-size: var(--text-display);
    line-height: var(--leading-tight);
    letter-spacing: -0.03125rem;
  }
  .welcome-heading p {
    margin-top: var(--space-2);
    color: var(--text-2);
    font-size: var(--text-label);
  }
  .welcome-send {
    display: flex;
    gap: var(--space-2);
  }
  .welcome-send-input {
    flex: 1;
    min-width: 0;
    height: var(--control-lg);
    padding: 0 var(--space-3);
    border: 1px solid var(--border);
    border-radius: var(--radius-lg);
    background: var(--bg);
    color: var(--text);
    font-family: var(--font-mono);
    font-size: var(--text-label);
  }
  .welcome-send-input::placeholder { color: var(--text-3); }
  .welcome-send-input:focus { outline: none; border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-dim); }
  .welcome-send .btn { flex-shrink: 0; }
  .welcome-send-hint {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--space-1) var(--space-2);
    margin: var(--space-2) 0 var(--space-5);
    color: var(--text-3);
    font-size: var(--text-caption);
  }
  .welcome-send-shortcut { display: inline-flex; align-items: center; gap: var(--space-1); }
  .welcome-actions { display: flex; flex-direction: column; }
  .welcome-action {
    width: 100%;
    height: auto;
    min-height: 3.5rem;
    justify-content: flex-start;
    gap: var(--space-3);
    padding: var(--space-2) var(--space-3);
    text-align: left;
    white-space: normal;
  }
  .welcome-action-icon {
    display: flex;
    width: 1.6875rem;
    flex-shrink: 0;
    justify-content: center;
    color: var(--text-2);
  }
  .welcome-action-copy { display: flex; flex: 1; min-width: 0; flex-direction: column; gap: var(--space-1); }
  .welcome-action-copy strong { color: var(--text); font-size: var(--text-body); font-weight: var(--weight-medium); }
  .welcome-action-copy > span { color: var(--text-3); font-size: var(--text-caption); line-height: var(--leading-normal); }
  .welcome-arrow { color: var(--text-3); }
  .welcome-footer {
    display: flex;
    align-items: center;
    gap: var(--space-3);
    margin-top: var(--space-4);
    padding: var(--space-3) 0 0 var(--space-3);
    border-top: 1px solid var(--border);
  }
  .welcome-links { display: flex; flex: 1; flex-wrap: wrap; gap: var(--space-5); }
  .welcome-links .btn-link { display: inline-flex; align-items: center; gap: var(--space-1); }
  .welcome-skip { flex-shrink: 0; }
  .welcome-privacy { display: flex; align-items: center; gap: var(--space-1-5); margin: var(--space-3) var(--space-3) 0; color: var(--text-3); font-size: var(--text-caption); }
  @container workspace (max-width: 30rem) {
    .welcome-content { padding: var(--space-5) var(--space-4) var(--space-6); }
    .welcome-heading { gap: var(--space-3); }
    .welcome-illustration :global(.kurlo-bird) { max-width: 100%; }
    .welcome-action { gap: var(--space-2); padding-inline: var(--space-2); }
    .welcome-footer { padding-left: var(--space-1); }
  }
</style>
