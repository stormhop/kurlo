<script lang="ts">
  import Switch from './Switch.svelte';
  import { vm } from '../stores/app.svelte';
  import { networkStore } from '../stores/network.svelte';
  import { certificateFileName } from '../network';
  import type { CertificateFileInfo } from '../backend';

  let adding = $state(false);

  const SOURCE_LABELS: Record<string, string> = {
    policy: 'System policy',
    env: 'KURLO_EXTRA_CA_CERTS',
  };

  const managedFiles = $derived(networkStore.files.filter(file => file.source !== 'user'));
  const userFiles = $derived.by((): CertificateFileInfo[] => {
    const loaded = networkStore.files.filter(file => file.source === 'user');
    return networkStore.paths.map(path => loaded.find(file => file.path === path) ?? { path, source: 'user', certificates: [] });
  });

  function formatDate(value: string): string {
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return value;
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
  }

  function summary(file: CertificateFileInfo): string {
    if (file.error) return file.error;
    const certs = file.certificates ?? [];
    if (certs.length === 0) return 'Not loaded yet.';
    const first = certs[0];
    const more = certs.length > 1 ? ` and ${certs.length - 1} more` : '';
    const expiry = first.expired ? `expired ${formatDate(first.expiresAt)}` : `expires ${formatDate(first.expiresAt)}`;
    return `${first.subject}${more} · ${expiry}`;
  }

  function hasProblem(file: CertificateFileInfo): boolean {
    return !!file.error || (file.certificates ?? []).some(cert => cert.expired);
  }

  async function addCertificate() {
    if (adding) return;
    adding = true;
    try {
      await networkStore.add();
    } finally {
      adding = false;
    }
  }

  async function toggleVerification(event: Event) {
    const input = event.currentTarget instanceof HTMLInputElement ? event.currentTarget : null;
    if (!networkStore.skipTLSVerification) {
      const confirmed = await vm.openConfirmDialog(
        'Disable SSL verification',
        'Disabling SSL verification globally exposes all API requests and OAuth2 token calls to man-in-the-middle attacks. Only use this against trusted hosts in a controlled environment.',
        'Disable',
        true,
      );
      if (!confirmed) {
        if (input) input.checked = true;
        return;
      }
    }
    const skip = !networkStore.skipTLSVerification;
    if (await networkStore.setSkipTLSVerification(skip)) return;
    await vm.openAlertDialog(
      'Setting not saved',
      `SSL/TLS certificate verification is ${skip ? 'off' : 'on'} until you close Kurlo. The choice could not be saved, so check this setting after the next start.`,
    );
  }
</script>

<div class="settings-body settings-certificates" id="settings-panel-certificates" role="tabpanel">
  <header class="settings-page-head">
    <div class="settings-page-head-text">
      <h3 class="settings-page-title">Certificates</h3>
      <p class="settings-page-desc">Control TLS certificate verification and root certificates Kurlo trusts in addition to your system's.</p>
    </div>
  </header>

  <section class="settings-block">
    <h4 class="settings-group-label">Verification</h4>
    <div class="settings-group" data-testid="tls-verification">
      <div class="settings-row">
        <div class="settings-row-text">
          <span class="settings-row-title">SSL/TLS certificate verification</span>
          <span class="settings-row-desc">Verify server certificates for API requests and OAuth2 token calls. Turning this off skips verification for every request, regardless of its own setting.</span>
        </div>
        <div class="settings-row-control">
          <Switch standalone aria-label="SSL/TLS certificate verification" checked={!networkStore.skipTLSVerification} onchange={toggleVerification} />
        </div>
      </div>
    </div>
  </section>

  {#if managedFiles.length > 0}
    <section class="settings-block">
      <h4 class="settings-group-label">Managed by your organization</h4>
      <div class="settings-group" data-testid="managed-certificates">
        {#each managedFiles as file (file.source + file.path)}
          <div class="settings-row">
            <div class="settings-row-text">
              <span class="settings-row-title">{certificateFileName(file.path)}</span>
              <span class="settings-row-desc" class:cert-problem={hasProblem(file)}>{summary(file)}</span>
              <span class="cert-path">{file.path}</span>
            </div>
            <div class="settings-row-control">
              <span class="cert-source">{SOURCE_LABELS[file.source] ?? file.source}</span>
            </div>
          </div>
        {/each}
      </div>
    </section>
  {/if}

  <section class="settings-block">
    <h4 class="settings-group-label">Your certificates</h4>
    <div class="settings-group" data-testid="user-certificates">
      {#each userFiles as file (file.path)}
        <div class="settings-row">
          <div class="settings-row-text">
            <span class="settings-row-title">{certificateFileName(file.path)}</span>
            <span class="settings-row-desc" class:cert-problem={hasProblem(file)}>{summary(file)}</span>
            <span class="cert-path">{file.path}</span>
          </div>
          <div class="settings-row-control">
            <button class="btn btn-ghost btn-sm" type="button" aria-label={`Remove ${certificateFileName(file.path)}`} onclick={() => networkStore.remove(file.path)}>Remove</button>
          </div>
        </div>
      {/each}
      <div class="settings-row">
        <div class="settings-row-text">
          <span class="settings-row-title">{userFiles.length === 0 ? 'No certificates added' : 'Add another'}</span>
          <span class="settings-row-desc">PEM or DER files with one or more CA certificates.</span>
        </div>
        <div class="settings-row-control">
          <button class="btn btn-secondary" type="button" disabled={adding} onclick={addCertificate}>Add certificate</button>
        </div>
      </div>
    </div>
    <p class="settings-group-note">Used for requests, AI connections, secret managers, specs and update checks. Git uses its own certificate settings.</p>
  </section>
</div>

<style>
  .cert-path {
    font-family: var(--font-mono);
    font-size: var(--text-caption);
    color: var(--text-3);
    overflow-wrap: anywhere;
    user-select: text;
    -webkit-user-select: text;
  }
  .cert-problem { color: var(--danger); }
  .cert-source {
    font-size: var(--text-label);
    color: var(--text-3);
    white-space: nowrap;
  }
</style>
