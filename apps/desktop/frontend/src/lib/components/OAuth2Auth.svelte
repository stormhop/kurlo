<script lang="ts">
  import type { OAuth2DevicePrompt } from '../backend';
  import type { AuthState, OAuth2FormFields } from '../types/models';
  import type { VariableSuggestion } from '../variables';
  import { authFromProfile, OAUTH2_EDITOR_KEYS, pickAuthFields, profileCanSignInAlone, profileReference, profileSettings } from '../oauth2Profiles';
  import { vm } from '../stores/app.svelte';
  import { profileTokenOwner } from '../stores/features/oauth2Profiles';
  import { emptyAuthState } from '../utils';
  import MenuIcon from './MenuIcon.svelte';
  import OAuth2Fields from './OAuth2Fields.svelte';
  import OAuth2TokenStatus from './OAuth2TokenStatus.svelte';
  import OverflowMenu from './OverflowMenu.svelte';
  import Select from './Select.svelte';

  let {
    auth = $bindable(),
    ownerKey,
    idPrefix,
    collectionId,
    verifySsl,
    busy,
    prompt,
    suggestions,
    disabled = false,
    onFetch,
    onRefresh,
  }: {
    auth: OAuth2FormFields;
    ownerKey: string;
    idPrefix: string;
    collectionId: string;
    verifySsl: boolean;
    busy: boolean;
    prompt: OAuth2DevicePrompt | null;
    suggestions: VariableSuggestion[];
    disabled?: boolean;
    onFetch: () => unknown;
    onRefresh: () => unknown;
  } = $props();

  const GRANT_LABELS: Record<string, string> = {
    client_credentials: 'Client credentials', authorization_code: 'Authorization code', device_code: 'Device code', password: 'Password',
  };

  let draft = $state<AuthState | null>(null);
  let saving = $state(false);

  const profiles = $derived(vm.oauth2Profiles());
  const profileId = $derived(auth.oauth2ProfileId);
  const profile = $derived(profiles.find(candidate => candidate.id === profileId));
  const options = $derived([
    { value: '', label: 'Custom settings' },
    ...profiles.map(item => ({ value: item.id, label: item.name })),
    ...(profileId && !profile ? [{ value: profileId, label: 'Deleted profile' }] : []),
  ]);
  const environmentName = $derived(vm.environments.find(environment => environment.id === vm.activeEnvironmentId)?.name ?? '');
  const tokenLabel = $derived(environmentName ? `Token for ${environmentName}` : 'Token without an environment');
  const tokenAuth = $derived(profile ? authFromProfile(profile, vm.oauth2ProfileTokens[profile.id]?.[vm.activeEnvironmentId]) : null);
  const tokenOwner = $derived(profileTokenOwner(profileId, vm.activeEnvironmentId));
  const profileBusy = $derived(vm.oauth2Loading && vm.oauth2RequestId === tokenOwner);
  const uses = $derived(profile ? vm.oauth2ProfileUses(profile.id) : 0);
  const summary = $derived(profile ? [
    ['Grant type', GRANT_LABELS[profile.auth.oauth2GrantType ?? ''] ?? GRANT_LABELS.client_credentials],
    ['Token URL', profile.auth.oauth2TokenURL],
    ['Username', profile.auth.oauth2GrantType === 'password' ? profile.auth.oauth2Username ?? '' : ''],
    ['Client ID', profile.auth.oauth2ClientID],
    ['Scope', profile.auth.oauth2Scope],
  ].filter(([, value]) => value) : []);

  $effect(() => {
    void ownerKey;
    void profileId;
    draft = null;
  });

  function assign(next: AuthState) {
    Object.assign(auth, pickAuthFields(next, OAUTH2_EDITOR_KEYS));
  }

  function select(next: string) {
    if (next === profileId) return;
    if (next) assign(profileReference(next));
    else assign(profile ? profileSettings(profile.auth) : emptyAuthState());
  }

  async function saveAsProfile() {
    const owner = ownerKey;
    const id = await vm.createOAuth2Profile({ ...emptyAuthState(), ...pickAuthFields(auth, OAUTH2_EDITOR_KEYS), type: 'oauth2' });
    if (id && ownerKey === owner) assign(profileReference(id));
  }

  async function saveDraft() {
    if (!profile || !draft || saving) return;
    saving = true;
    try {
      if (await vm.updateOAuth2Profile(profile.id, $state.snapshot(draft) as AuthState)) draft = null;
    } finally {
      saving = false;
    }
  }

  function signIn(refresh: boolean) {
    if (profile && tokenAuth) void vm.signInOAuth2Profile(profile.id, tokenAuth, collectionId, verifySsl, refresh);
  }
</script>

<span class="field-label">Profile</span>
<div class="oauth2-profile-row">
  <Select value={profileId} {options} {disabled} className="auth-field-select" ariaLabel="OAuth 2.0 profile" onChange={select} />
  {#if profile}
    <OverflowMenu label="Profile actions" resetKey={profileId}>
      {#snippet trigger()}<svg width="0.875rem" height="0.875rem" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true"><circle cx="3" cy="8" r="1.25"/><circle cx="8" cy="8" r="1.25"/><circle cx="13" cy="8" r="1.25"/></svg>{/snippet}
      {#snippet children(close)}
        <button class="menu-item" type="button" role="menuitem" {disabled} onclick={() => { close(); draft = { ...profile.auth }; }}><MenuIcon name="settings" />Edit settings</button>
        <button class="menu-item" type="button" role="menuitem" {disabled} onclick={() => { close(); void vm.renameOAuth2Profile(profile.id); }}><MenuIcon name="rename" />Rename</button>
        <button class="menu-item danger" type="button" role="menuitem" {disabled} onclick={() => { close(); void vm.deleteOAuth2Profile(profile.id); }}><MenuIcon name="trash" />Delete</button>
      {/snippet}
    </OverflowMenu>
  {:else if !profileId}
    <button class="btn btn-secondary" type="button" {disabled} onclick={saveAsProfile}>Save as profile…</button>
  {/if}
</div>

{#if profile && draft}
  <p class="field-label-hint">Changes apply everywhere this profile is selected ({uses}). Its tokens are removed when you save.</p>
  <OAuth2Fields bind:auth={() => draft as OAuth2FormFields, value => (draft = { ...(draft ?? emptyAuthState()), ...value })} idPrefix={`${idPrefix}-profile`} {suggestions} />
  <div class="oauth2-token-row">
    <button class="btn btn-primary" type="button" disabled={disabled || saving} onclick={saveDraft}>Save profile</button>
    <button class="btn btn-secondary" type="button" onclick={() => (draft = null)}>Cancel</button>
  </div>
{:else if profile && tokenAuth}
  <dl class="oauth2-profile-summary">
    {#each summary as [name, value] (name)}<dt>{name}</dt><dd>{value}</dd>{/each}
  </dl>
  <OAuth2TokenStatus auth={tokenAuth} busy={profileBusy} prompt={vm.oauth2RequestId === tokenOwner ? vm.oauth2DevicePrompt : null} {disabled} renews={profileCanSignInAlone(profile.auth)} label={tokenLabel} onFetch={() => signIn(false)} onRefresh={() => signIn(true)} />
  {#if !tokenAuth.oauth2Token}
    <span class="field-label-hint">{profileCanSignInAlone(profile.auth) ? `${tokenLabel}: Kurlo gets it on the next send.` : `${tokenLabel}: not signed in yet.`}</span>
  {/if}
{:else if profileId}
  <p class="oauth2-profile-missing" role="alert">This profile was deleted, so requests that use it fail. Choose another profile or custom settings.</p>
{:else}
  <OAuth2Fields bind:auth {idPrefix} {suggestions} />
  <OAuth2TokenStatus {auth} {busy} {prompt} {disabled} {onFetch} {onRefresh} />
{/if}
