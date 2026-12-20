import { SvelteMap } from 'svelte/reactivity';
import {
  clearSecretCache, connectSecretProvider, deleteSecretProvider, forgetSecretProviderCredentials, listSecretProviders, revokeSecretProviderTrust,
  saveSecretProvider, setSecretProviderCredential, testSecretProvider, trustSecretProvider,
} from '../secretProvidersBackend';
import type { SecretProviderStatus, SecretProviderView } from '../wire';
import { secretProviderState, type SecretProviderType } from '../secretProviderTypes';

export type SecretProviderDraft = { type: SecretProviderType; isNew: boolean };

export const secretProviders = $state({
  workspaceId: '',
  providers: [] as SecretProviderView[],
  cachedValues: 0,
  loading: false,
  loaded: false,
  error: '',
  statuses: {} as Record<string, SecretProviderStatus | 'checking'>,
  selectedId: '',
  draft: null as SecretProviderDraft | null,
  addOpen: false,
  trustPromptId: '',
  notice: '',
});

let loadSeq = 0;
let checkSeq = 0;
const latestChecks = new SvelteMap<string, { seq: number; settings: string }>();
let checkedWorkspace = '';
let noticeTimer: ReturnType<typeof setTimeout> | undefined;

export function showSecretNotice(text: string) {
  secretProviders.notice = text;
  if (noticeTimer) clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { secretProviders.notice = ''; }, 4000);
}

function clearProviderStatus(id: string) {
  latestChecks.delete(id);
  delete secretProviders.statuses[id];
}

function checkSettings(provider: SecretProviderView) {
  if (provider.type !== 'passwork') return provider.type;
  return JSON.stringify([provider.config, provider.trustChanged, provider.savedCredentials]);
}

export async function loadSecretProviders(workspaceId: string, options: { check?: boolean } = {}) {
  if (!workspaceId) return;
  const seq = ++loadSeq;
  if (secretProviders.workspaceId !== workspaceId) {
    latestChecks.clear();
    checkedWorkspace = '';
    secretProviders.workspaceId = workspaceId;
    secretProviders.providers = [];
    secretProviders.statuses = {};
    secretProviders.selectedId = '';
    secretProviders.trustPromptId = '';
    secretProviders.draft = null;
    secretProviders.loaded = false;
  }
  secretProviders.loading = true;
  try {
    const result = await listSecretProviders(workspaceId);
    if (seq !== loadSeq) return;
    const providers = result.providers ?? [];
    const byId = new SvelteMap(providers.map(provider => [provider.id, provider]));
    for (const id of Object.keys(secretProviders.statuses)) {
      const next = byId.get(id);
      if (!next?.valid || !next.trusted || latestChecks.get(id)?.settings !== checkSettings(next)) clearProviderStatus(id);
    }
    secretProviders.providers = providers;
    secretProviders.cachedValues = result.cachedValues ?? 0;
    secretProviders.error = result.error ?? '';
    secretProviders.loaded = true;
    if (secretProviders.selectedId && !byId.has(secretProviders.selectedId) && !secretProviders.draft) secretProviders.selectedId = '';
  } finally {
    if (seq === loadSeq) secretProviders.loading = false;
  }
  if (options.check) await checkAllSecretProviders();
}

export async function checkSecretProvider(providerId: string) {
  const workspaceId = secretProviders.workspaceId;
  const provider = secretProviders.providers.find(item => item.id === providerId);
  if (!workspaceId || !provider?.valid || !provider.trusted) return;
  const seq = ++checkSeq;
  latestChecks.set(providerId, { seq, settings: checkSettings(provider) });
  secretProviders.statuses[providerId] = 'checking';
  let status: SecretProviderStatus;
  try {
    status = await testSecretProvider(workspaceId, providerId);
  } catch {
    status = { providerId, ok: false, kind: 'unavailable', message: 'Could not check the connection. Try again.', durationMs: 0 };
  }
  if (secretProviders.workspaceId !== workspaceId || latestChecks.get(providerId)?.seq !== seq) return;
  secretProviders.statuses[providerId] = status;
  if (provider.type === 'passwork' && status.ok) await loadSecretProviders(workspaceId);
}

export async function ensureSecretProvidersChecked(workspaceId: string, reload = false) {
  if (!workspaceId) return;
  if (reload || secretProviders.workspaceId !== workspaceId || !secretProviders.loaded) await loadSecretProviders(workspaceId);
  if (secretProviders.workspaceId !== workspaceId || checkedWorkspace === workspaceId) return;
  checkedWorkspace = workspaceId;
  await checkAllSecretProviders();
}

export async function checkAllSecretProviders() {
  await Promise.all(secretProviders.providers.filter(provider => provider.type !== 'passwork' && provider.valid && provider.trusted).map(provider => checkSecretProvider(provider.id)));
}

export function secretProviderAttention() {
  let signin = 0;
  let untrusted = 0;
  for (const provider of secretProviders.providers) {
    const state = secretProviderState(provider, secretProviders.statuses[provider.id]);
    if (state === 'signin') signin += 1;
    if (state === 'untrusted' && providerInUse(provider)) untrusted += 1;
  }
  return { signin, untrusted };
}

export function providerInUse(provider: SecretProviderView) {
  return (provider.usedBy ?? []).length > 0;
}

export function selectSecretProvider(providerId: string) {
  secretProviders.draft = null;
  secretProviders.selectedId = providerId;
}

export function startSecretProviderDraft(type: SecretProviderType) {
  secretProviders.addOpen = false;
  secretProviders.selectedId = '';
  secretProviders.draft = { type, isNew: true };
}

export function cancelSecretProviderDraft() {
  secretProviders.draft = null;
}

async function afterAction(workspaceId: string, id: string, result: { ok: boolean; error?: string }, success: string) {
  if (!result.ok) return result.error || 'Something went wrong';
  if (secretProviders.workspaceId !== workspaceId) return 'The workspace changed.';
  clearProviderStatus(id);
  if (success) showSecretNotice(success);
  await loadSecretProviders(workspaceId);
  if (secretProviders.workspaceId !== workspaceId) return 'The workspace changed.';
  return '';
}

async function autoCheckProvider(id: string) {
  const provider = secretProviders.providers.find(item => item.id === id);
  if (provider && provider.type !== 'passwork') await checkSecretProvider(id);
}

export async function saveSecretProviderConfig(config: Record<string, unknown>) {
  const workspaceId = secretProviders.workspaceId;
  const id = String(config.id ?? '');
  const result = await saveSecretProvider(workspaceId, config);
  const error = await afterAction(workspaceId, id, result, 'Provider saved');
  if (!error) {
    secretProviders.draft = null;
    secretProviders.selectedId = id;
    if (config.type !== 'passwork') await autoCheckProvider(id);
  }
  return error;
}

export async function removeSecretProvider(providerId: string) {
  const workspaceId = secretProviders.workspaceId;
  const error = await afterAction(workspaceId, providerId, await deleteSecretProvider(workspaceId, providerId), 'Provider deleted');
  if (!error && secretProviders.selectedId === providerId) secretProviders.selectedId = '';
  return error;
}

export async function trustProvider(providerId: string) {
  const workspaceId = secretProviders.workspaceId;
  const error = await afterAction(workspaceId, providerId, await trustSecretProvider(workspaceId, providerId), '');
  if (!error) {
    secretProviders.trustPromptId = '';
    await autoCheckProvider(providerId);
  }
  return error;
}

export async function revokeProviderTrust(providerId: string) {
  const workspaceId = secretProviders.workspaceId;
  return afterAction(workspaceId, providerId, await revokeSecretProviderTrust(workspaceId, providerId), 'Trust revoked on this device');
}

export async function saveProviderCredential(providerId: string, name: string, value: string) {
  const workspaceId = secretProviders.workspaceId;
  const result = await setSecretProviderCredential(workspaceId, providerId, name, value);
  const error = await afterAction(workspaceId, providerId, result, name === 'mfaCode' ? 'MFA code sent · used once for a one-hour session' : value ? 'Saved on this device' : 'Removed from this device');
  if (!error) await autoCheckProvider(providerId);
  return error;
}

export async function connectProvider(providerId: string) {
  const workspaceId = secretProviders.workspaceId;
  const status = await connectSecretProvider(workspaceId, providerId);
  if (!status.ok) return status.message || 'Something went wrong';
  const error = await afterAction(workspaceId, providerId, status, status.detail || 'Connected');
  if (!error) await autoCheckProvider(providerId);
  return error;
}

export async function forgetProviderCredentials(providerId: string) {
  const workspaceId = secretProviders.workspaceId;
  const error = await afterAction(workspaceId, providerId, await forgetSecretProviderCredentials(workspaceId, providerId), 'Credentials removed from this device');
  if (!error) await autoCheckProvider(providerId);
  return error;
}

export async function clearSecretValues() {
  const count = await clearSecretCache();
  secretProviders.cachedValues = 0;
  showSecretNotice(count === 1 ? 'Secret cache cleared · 1 value' : `Secret cache cleared · ${count} values`);
  return count;
}
