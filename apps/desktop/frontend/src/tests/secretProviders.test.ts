import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildPaletteCommands, filterPaletteCommands, type PaletteContext } from '../lib/commandPalette';
import {
  passworkFieldKey, passworkFieldLabel, passworkFieldTitle, passworkItemName, secretTarget,
  SECRET_PROVIDER_TYPES, groupSecretUsages, joinCommand, secretCredentialLabels, secretKindAction, secretLinkDraft, secretUsageTitle, secretProviderState, secretProviderSummary, secretProviderTypeInfo, secretYamlScalar, splitCommand, supportsSecretSources,
} from '../lib/secretProviderTypes';
import { secretProviderLogo } from '../lib/secretProviderLogos';
import passworkLogo from '../lib/assets/secret-providers/passwork.svg';
import { browseSecretProvider } from '../lib/secretProvidersBackend';
import { variableDisplayValue } from '../lib/variables';
import type { SecretProviderStatus, SecretProviderView } from '../lib/wire';
import {
  checkAllSecretProviders, checkSecretProvider, clearSecretValues, connectProvider, ensureSecretProvidersChecked, forgetProviderCredentials, loadSecretProviders,
  revokeProviderTrust, saveProviderCredential, saveSecretProviderConfig, secretProviderAttention, secretProviders, trustProvider,
} from '../lib/stores/secretProviders.svelte';

function provider(overrides: Partial<SecretProviderView> = {}): SecretProviderView {
  return {
    id: 'vault-prod', type: 'vault', name: 'Vault (prod)', valid: true, trusted: true, trustChanged: false,
    config: { id: 'vault-prod', type: 'vault', address: 'https://vault.example.com', namespace: 'team-a', auth: { method: 'approle', roleId: 'r' } },
    savedCredentials: [], usedBy: [], ...overrides,
  };
}

function passwork(overrides: Partial<SecretProviderView> = {}) {
  return provider({
    id: 'pw', type: 'passwork', name: 'Payments',
    config: { id: 'pw', type: 'passwork', address: 'HTTPS://Vault.example.test:443/', auth: { method: 'token-master-key' } },
    savedCredentials: ['passworkToken', 'passworkMasterKey'], ...overrides,
  });
}

const host = globalThis as { window?: { go?: unknown } };
host.window ??= {};

afterEach(() => {
  delete host.window!.go;
});

describe('secret provider states', () => {
  it('maps provider and check results to one state', () => {
    expect(secretProviderState(provider({ valid: false }), undefined)).toBe('invalid');
    expect(secretProviderState(provider({ trusted: false }), { providerId: 'vault-prod', ok: true, durationMs: 1 })).toBe('untrusted');
    expect(secretProviderState(provider(), 'checking')).toBe('checking');
    expect(secretProviderState(provider(), undefined)).toBe('unknown');
    expect(secretProviderState(provider(), { providerId: 'vault-prod', ok: true, durationMs: 1 })).toBe('ok');
    expect(secretProviderState(provider({ type: 'env' }), { providerId: 'ci', ok: true, durationMs: 1 })).toBe('ready');
    expect(secretProviderState(provider(), { providerId: 'vault-prod', ok: false, kind: 'not_authenticated', durationMs: 1 })).toBe('signin');
    expect(secretProviderState(provider(), { providerId: 'vault-prod', ok: false, kind: 'tool_missing', durationMs: 1 })).toBe('nocli');
    expect(secretProviderState(provider(), { providerId: 'vault-prod', ok: false, kind: 'timeout', durationMs: 1 })).toBe('error');
  });

  it('offers the action that fixes each failure', () => {
    expect(secretKindAction('not_authenticated')).toBe('signin');
    expect(secretKindAction('untrusted')).toBe('trust');
    expect(secretKindAction('tool_missing')).toBe('install');
    expect(secretKindAction('forbidden')).toBe('open');
    expect(secretKindAction('not_found')).toBe('edit');
    expect(secretKindAction('invalid_ref')).toBe('edit');
    expect(secretKindAction('timeout')).toBe('retry');
    expect(secretKindAction('unavailable')).toBe('retry');
  });

  it('summarises a provider without credentials', () => {
    expect(secretProviderSummary(provider())).toBe('HashiCorp Vault · vault.example.com · namespace team-a · AppRole');
    expect(secretProviderSummary(provider({ type: 'aws-ssm', config: { region: 'eu-central-1', profile: 'dev' } }))).toBe('AWS Parameter Store · eu-central-1 · profile dev');
    expect(secretProviderSummary(provider({ type: '1password', config: {} }))).toBe('1Password · default account · op CLI');
  });

  it('summarises the providers added in stage five', () => {
    expect(secretProviderSummary(provider({ type: 'gcp-secret-manager', config: { project: 'shop-prod' } }))).toBe('Google Secret Manager · shop-prod · default credentials');
    expect(secretProviderSummary(provider({ type: 'azure-key-vault', config: { address: 'https://team.vault.azure.net/', auth: { method: 'client-secret' } } }))).toBe('Azure Key Vault · team.vault.azure.net · client secret');
    expect(secretProviderSummary(provider({ type: 'bitwarden', config: {} }))).toBe('Bitwarden Secrets Manager · bitwarden.com · bws CLI');
    expect(secretProviderSummary(provider({ type: 'doppler', config: {} }))).toBe('Doppler · api.doppler.com');
    expect(secretProviderSummary(provider({ type: 'infisical', config: { project: 'p1', auth: { method: 'universal' } } }))).toBe('Infisical · app.infisical.com · project p1 · machine identity');
    expect(secretProviderSummary(provider({ type: 'command', config: { command: ['pass', 'show', '{path}'] } }))).toBe('Runs pass show {path}');
    expect(secretProviderSummary(provider({ config: { address: 'https://vault.example.com', auth: { method: 'oidc' } } }))).toBe('HashiCorp Vault · vault.example.com · OIDC');
    expect(secretProviderSummary(provider({ config: { address: 'https://vault.example.com', auth: { method: 'ldap' } } }))).toBe('HashiCorp Vault · vault.example.com · LDAP');
    expect(secretProviderSummary(provider({ config: { address: 'https://vault.example.com', auth: { method: 'userpass' } } }))).toBe('HashiCorp Vault · vault.example.com · Userpass');
    expect(secretProviderState(provider({ type: 'command' }), { providerId: 'pass', ok: true, durationMs: 1 })).toBe('ready');
  });

  it('has a logo or a monogram for every provider type', () => {
    expect(SECRET_PROVIDER_TYPES.map(item => item.type)).toEqual(['vault', '1password', 'aws-secrets-manager', 'aws-ssm', 'gcp-secret-manager', 'azure-key-vault', 'bitwarden', 'passwork', 'doppler', 'infisical', 'keepassxc', 'command', 'env']);
    for (const item of SECRET_PROVIDER_TYPES) {
      expect(Boolean(secretProviderLogo(item.type)) || item.monogram.length > 0).toBe(true);
      expect(supportsSecretSources(provider({ type: item.type }))).toBe(item.type !== 'passwork');
    }
    expect(secretProviderLogo('bitwarden')?.mono).toBe(true);
    expect(secretProviderLogo('passwork')).toEqual({ src: passworkLogo, mono: false });
    expect(secretProviderLogo('keepassxc')?.mono).toBe(true);
    expect(secretProviderLogo('gcp-secret-manager')?.mono).toBe(false);
  });

  it('describes individual Passwork fields and both destinations without credentials', () => {
    expect(secretProviderTypeInfo('passwork')).toMatchObject({
      name: 'Passwork', short: 'Passwork', monogram: 'P', pathLabel: 'Item ID', pathPlaceholder: 'Item ID from Passwork',
      fieldDefault: 'password', fieldRequired: true, fieldSuggestions: ['password', 'login'], versionHint: '', browse: false, supportsSources: false,
    });
    expect(secretProviderSummary(passwork())).toBe('Passwork · vault.example.test · Token + master key');
    expect(secretProviderSummary(passwork({ config: { address: 'https://vault.example.test:8443/', auth: { method: 'token' } } }))).toBe('Passwork · vault.example.test:8443 · Token');
    expect(secretProviderSummary(passwork({ config: { address: 'https://vault.example.test/?private-value' } }))).not.toContain('private-value');
    expect(secretCredentialLabels(['passworkToken', 'passworkMasterKey'])).toBe('Access token, Master key');
  });

  it('keeps Passwork field translations out of references and leaves custom names alone', () => {
    const names = ['password', 'login', 'Пароль', 'API_KEY'];
    expect(passworkFieldLabel('password', 'ru-RU')).toBe('Пароль');
    expect(passworkFieldTitle('login', 'ru')).toBe('Логин');
    expect(passworkFieldTitle('Пароль', 'ru')).toBe('Пароль (custom)');
    expect(passworkFieldKey('Логин', names, 'ru')).toBe('login');
    expect(passworkFieldKey('Пароль', names, 'ru')).toBe('Пароль');
    expect(passworkFieldKey('Пароль', null, 'ru')).toBe('password');
    expect(passworkFieldKey('Пароль', null, 'en')).toBe('Пароль');
    expect(passworkFieldLabel('API_KEY', 'ru')).toBe('API_KEY');
    expect(passworkFieldKey('api_key', names, 'ru')).toBe('api_key');
    vi.stubGlobal('navigator', { language: 'ru-RU' });
    try {
      expect(passworkFieldLabel('login')).toBe('Логин');
      expect(passworkFieldLabel('login', 'en')).toBe('login');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('displays item names only for valid trusted Passwork connections', () => {
    const meta = { itemNames: { '123': 'Jenkins' }, fieldLanguage: 'ru' };
    const ref = { path: '123', field: 'password' };
    expect(secretTarget(ref, passwork(meta))).toBe('Jenkins#Пароль');
    expect(secretTarget({ ...ref, field: 'Пароль' }, passwork(meta))).toBe('Jenkins#Пароль (custom)');
    expect(secretTarget({ ...ref, field: 'LOGIN' }, passwork(meta))).toBe('Jenkins#LOGIN');
    expect(secretTarget(ref, provider(meta))).toBe('123#password');
    expect(secretTarget(ref)).toBe('123#password');
    expect(passworkItemName(passwork({ ...meta, valid: false }), '123')).toBe('');
    expect(passworkItemName(passwork({ ...meta, trusted: false }), '123')).toBe('');
    expect(passworkItemName(passwork(meta), 'constructor')).toBe('');
    expect(secretCredentialLabels(['passworkRefreshToken', 'passworkToken'])).toBe('Access token, Refresh token');
  });

  it('drops the automatic Passwork field when switching to a plain environment variable', () => {
    const input = { provider: 'pw', path: '123456' };
    const selected = secretLinkDraft(input, secretProviderTypeInfo('passwork'));
    expect(selected.field).toBe('password');
    expect(selected.ref).toEqual({ provider: 'pw', path: '123456', field: 'password' });
    const switched = secretLinkDraft({ ...input, provider: 'env', path: 'KURLO_CI_TOKEN' }, secretProviderTypeInfo('env'));
    expect(switched.field).toBe('');
    expect(switched.ref).toEqual({ provider: 'env', path: 'KURLO_CI_TOKEN' });
    expect(switched.ref).not.toHaveProperty('field');
  });

  it('preserves explicit fields across providers even when they match the Passwork default', () => {
    for (const field of ['password', 'login', 'API_KEY']) {
      const input = { provider: 'pw', path: '123456', field };
      expect(secretLinkDraft(input, secretProviderTypeInfo('passwork')).field).toBe(field);
      const switched = secretLinkDraft({ ...input, provider: 'env', path: 'KURLO_JSON' }, secretProviderTypeInfo('env'));
      expect(switched.field).toBe(field);
      expect(switched.ref).toEqual({ provider: 'env', path: 'KURLO_JSON', field });
    }
    const cleared = secretLinkDraft({ provider: 'pw', path: '123456', field: '' }, secretProviderTypeInfo('passwork'));
    expect(cleared.field).toBe('');
    expect(cleared.ref).not.toHaveProperty('field');
  });

  it('keeps reference preview values single-line YAML strings even for numeric IDs and special names', () => {
    for (const value of ['passwork', 'password', 'API_KEY', 'secret/data/token']) expect(secretYamlScalar(value)).toBe(value);
    expect(secretYamlScalar('123456')).toBe('"123456"');
    for (const value of [
      '', '123456', '01234', '1e10', '.inf', 'null', 'NULL', '~', 'yes', 'No', 'TRUE', 'false', 'On', 'off', 'a:b', 'a: b', 'a#b',
      ' key', 'key ', 'a "quoted" field', "team's", 'a\\b', '[path]', '{token}', '&alias', '*ref', 'path\n  secret: false', '\r\t', '\u0085\u2028\u2029',
    ]) {
      const scalar = secretYamlScalar(value);
      expect(scalar).toMatch(/^".*"$/);
      expect(scalar).not.toMatch(/[\r\n\u0085\u2028\u2029]/);
      expect(JSON.parse(scalar)).toBe(value);
    }
  });

  it('splits and joins a command without a shell', () => {
    expect(splitCommand('pass show {path}')).toEqual(['pass', 'show', '{path}']);
    expect(splitCommand(`"/Applications/My Tool/helper" get --name '{path}' ""`)).toEqual(['/Applications/My Tool/helper', 'get', '--name', '{path}', '']);
    expect(splitCommand('  ')).toEqual([]);
    const args = ['/opt/my tool', "it's", '', '{path}'];
    expect(splitCommand(joinCommand(args))).toEqual(args);
  });

  it('browses a provider through the bridge', async () => {
    const BrowseSecretProvider = vi.fn(async (_workspace: string, _id: string, prefix: string) => ({ ok: true, prefix, entries: [{ name: 'app', path: 'secret/data/app' }], durationMs: 3 }));
    host.window!.go = { api: { App: { BrowseSecretProvider } } };
    expect((await browseSecretProvider('ws-1', 'vault', 'secret/')).entries[0].path).toBe('secret/data/app');
    expect(BrowseSecretProvider).toHaveBeenCalledWith('ws-1', 'vault', 'secret/');
    delete host.window!.go;
    expect(await browseSecretProvider('ws-1', 'vault', '')).toMatchObject({ ok: false, kind: 'unavailable', entries: [] });
  });

  it('shows where a linked variable comes from instead of a mask', () => {
    expect(variableDisplayValue({ key: 'dbPassword', value: '', secret: true, linked: { provider: 'vault-prod', path: 'secret/data/app', field: 'password' } })).toBe('vault-prod · secret/data/app#password');
    expect(variableDisplayValue({ key: 'token', value: 'abc', secret: true })).toBe('••••••');
  });
});

describe('secret provider store', () => {
  it('checks Passwork only on explicit request and invalidates a check even on same-name credential replacement', async () => {
    const TestSecretProvider = vi.fn(async (_workspace: string, id: string) => ({ providerId: id, ok: true, durationMs: 1 }));
    const success = async () => ({ ok: true });
    host.window!.go = { api: { App: {
      ListSecretProviders: async () => ({ providers: [passwork(), provider()], cachedValues: 1 }),
      TestSecretProvider, SaveSecretProvider: success, TrustSecretProvider: success, RevokeSecretProviderTrust: success,
      SetSecretProviderCredential: success, ForgetSecretProviderCredentials: success, ClearSecretCache: async () => 1,
    } } };
    const workspace = 'ws-pw-actions';
    await loadSecretProviders(workspace, { check: true });
    await ensureSecretProvidersChecked(workspace);
    await clearSecretValues();
    await checkAllSecretProviders();
    expect(TestSecretProvider.mock.calls).toEqual(Array(3).fill([workspace, 'vault-prod']));
    expect(secretProviderState(passwork(), secretProviders.statuses.pw)).toBe('unknown');

    for (const action of [
      () => saveSecretProviderConfig(passwork().config),
      () => saveProviderCredential('pw', 'passworkToken', 'replacement'),
      () => saveProviderCredential('pw', 'passworkRefreshToken', 'replacement'),
      () => saveProviderCredential('pw', 'passworkMasterKey', 'replacement'),
      () => forgetProviderCredentials('pw'),
      () => revokeProviderTrust('pw'),
      () => trustProvider('pw'),
    ]) {
      TestSecretProvider.mockClear();
      await checkSecretProvider('pw');
      expect(secretProviderState(passwork(), secretProviders.statuses.pw)).toBe('ok');
      expect(await action()).toBe('');
      expect(TestSecretProvider.mock.calls).toEqual([[workspace, 'pw']]);
      expect(secretProviders.statuses.pw).toBeUndefined();
    }
    await saveProviderCredential('vault-prod', 'token', 'replacement');
    expect(TestSecretProvider).toHaveBeenLastCalledWith(workspace, 'vault-prod');
  });

  it('keeps an unchanged Passwork check across reloads and drops it on settings, trust, type or credential changes', async () => {
    let views = [passwork()];
    const TestSecretProvider = vi.fn(async () => ({ providerId: 'pw', ok: true, durationMs: 1 }));
    host.window!.go = { api: { App: { ListSecretProviders: async () => ({ providers: views }), TestSecretProvider } } };
    const workspace = 'ws-pw-reload';
    for (const changed of [
      [passwork({ config: { ...passwork().config, address: 'https://other.example.test' } })],
      [passwork({ config: { ...passwork().config, auth: { method: 'token' } } })],
      [passwork({ config: { ...passwork().config, cacheTtl: '2m' } })],
      [passwork({ savedCredentials: ['passworkToken'] })], [passwork({ trusted: false, trustChanged: true })],
      [passwork({ valid: false })], [provider({ id: 'pw' })], [],
    ]) {
      views = [passwork()];
      await loadSecretProviders(workspace);
      await checkSecretProvider('pw');
      views = [passwork({ usedBy: [{ environmentId: 'prod', environmentName: 'Prod', key: 'token', path: '123' }] })];
      await loadSecretProviders(workspace, { check: true });
      expect(secretProviders.statuses.pw).toMatchObject({ ok: true });
      views = changed;
      await loadSecretProviders(workspace);
      expect(secretProviders.statuses.pw).toBeUndefined();
    }
  });

  it('accepts only the latest check per provider when responses arrive out of order', async () => {
    const first = Promise.withResolvers<SecretProviderStatus>();
    const second = Promise.withResolvers<SecretProviderStatus>();
    const TestSecretProvider = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
      .mockResolvedValueOnce({ providerId: 'vault-prod', ok: true, durationMs: 1 });
    host.window!.go = { api: { App: { ListSecretProviders: async () => ({ providers: [passwork(), provider()] }), TestSecretProvider } } };
    await loadSecretProviders('ws-pw-race');
    const older = checkSecretProvider('pw');
    const newer = checkSecretProvider('pw');
    await checkSecretProvider('vault-prod');
    expect(secretProviders.statuses.pw).toBe('checking');
    second.resolve({ providerId: 'pw', ok: false, kind: 'not_authenticated', durationMs: 2 });
    await newer;
    first.resolve({ providerId: 'pw', ok: true, durationMs: 50 });
    await older;
    expect(secretProviderState(passwork(), secretProviders.statuses.pw)).toBe('signin');
    expect(secretProviders.statuses['vault-prod']).toMatchObject({ ok: true });
  });

  it('clears a previous check when a client reuses and updates the same provider view', async () => {
    const view = passwork();
    const TestSecretProvider = vi.fn(async () => ({ providerId: 'pw', ok: true, durationMs: 1 }));
    host.window!.go = { api: { App: { ListSecretProviders: async () => ({ providers: [view] }), TestSecretProvider } } };
    const workspace = 'ws-pw-updated';
    await loadSecretProviders(workspace);
    await checkSecretProvider('pw');
    view.savedCredentials.pop();
    await loadSecretProviders(workspace);
    expect(secretProviders.statuses.pw).toBeUndefined();
    await checkSecretProvider('pw');
    view.config.address = 'https://other.example.test';
    await loadSecretProviders(workspace);
    expect(secretProviders.statuses.pw).toBeUndefined();
    expect(TestSecretProvider).toHaveBeenCalledTimes(2);
  });

  it('maps a rejected connection check to a retry without displaying the raw bridge error', async () => {
    const TestSecretProvider = vi.fn().mockRejectedValue(new Error('private-value'));
    host.window!.go = { api: { App: { ListSecretProviders: async () => ({ providers: [passwork()] }), TestSecretProvider } } };
    await loadSecretProviders('ws-pw-failure');
    await checkSecretProvider('pw');
    const result = secretProviders.statuses.pw;
    expect(secretProviderState(passwork(), result)).toBe('error');
    expect(result).toMatchObject({ ok: false, kind: 'unavailable' });
    expect(JSON.stringify(result)).not.toContain('private-value');
    expect(secretKindAction(result === 'checking' ? '' : result.kind ?? '')).toBe('retry');
  });

  it('discards late checks after credential replacement, trust revocation and workspace round trips', async () => {
    let view = passwork();
    const TestSecretProvider = vi.fn();
    host.window!.go = { api: { App: {
      ListSecretProviders: async () => ({ providers: [view] }), TestSecretProvider,
      SetSecretProviderCredential: async () => ({ ok: true }),
    } } };
    const workspace = 'ws-pw-stale';
    for (const invalidate of [
      () => saveProviderCredential('pw', 'passworkToken', 'new'),
      async () => { view = passwork({ trusted: false }); await loadSecretProviders(workspace); },
      async () => { await loadSecretProviders('other'); await loadSecretProviders(workspace); },
    ]) {
      view = passwork();
      await loadSecretProviders(workspace);
      const deferred = Promise.withResolvers<SecretProviderStatus>();
      TestSecretProvider.mockReturnValueOnce(deferred.promise);
      const pending = checkSecretProvider('pw');
      expect(secretProviders.statuses.pw).toBe('checking');
      await invalidate();
      deferred.resolve({ providerId: 'pw', ok: true, durationMs: 50 });
      await pending;
      expect(secretProviders.statuses.pw).toBeUndefined();
    }
  });

  it('loads providers, checks the trusted ones and counts what needs the user', async () => {
    const TestSecretProvider = vi.fn(async (_workspace: string, id: string) => (
      id === 'op' ? { providerId: id, ok: false, kind: 'not_authenticated', message: 'not signed in', durationMs: 3 } : { providerId: id, ok: true, durationMs: 2 }
    ));
    host.window!.go = { api: { App: {
      ListSecretProviders: vi.fn(async () => ({ cachedValues: 4, providers: [
        provider(),
        provider({ id: 'op', type: '1password', name: '1Password', config: {} }),
        provider({ id: 'aws', type: 'aws-secrets-manager', name: 'AWS', trusted: false, usedBy: [{ environmentId: 'e', environmentName: 'Prod', key: 'k', path: 'p' }] }),
      ] })),
      TestSecretProvider,
      SaveSecretProvider: vi.fn(async () => ({ ok: false, error: 'provider "x": region is required' })),
    } } };
    await loadSecretProviders('ws-1');
    await checkAllSecretProviders();
    expect(secretProviders.providers.map(item => item.id)).toEqual(['vault-prod', 'op', 'aws']);
    expect(secretProviders.cachedValues).toBe(4);
    expect(TestSecretProvider).toHaveBeenCalledTimes(2);
    expect(secretProviderAttention()).toEqual({ signin: 1, untrusted: 1 });
    expect(await saveSecretProviderConfig({ id: 'x', type: 'aws-ssm' })).toBe('provider "x": region is required');
  });
});

describe('provider usage list', () => {
  it('groups variables by environment and counts them in the title', () => {
    const usage = (environmentId: string, key: string) => ({ environmentId, environmentName: environmentId.toUpperCase(), key, path: `p/${key}` });
    const usages = [usage('dev', 'a'), usage('prod', 'b'), usage('dev', 'c')];
    expect(groupSecretUsages(usages).map(group => [group.environmentName, group.usages.map(item => item.key)])).toEqual([['DEV', ['a', 'c']], ['PROD', ['b']]]);
    expect(secretUsageTitle(usages)).toBe('Used by 3 variables in 2 environments');
    expect(secretUsageTitle([usage('dev', 'a')])).toBe('Used by 1 variable');
    expect(secretUsageTitle([])).toBe('Used by 0 variables');
  });

  it('names saved credentials for people', () => {
    expect(secretCredentialLabels(['associationId', 'associationKey'])).toBe('KeePassXC connection name, KeePassXC connection key');
    expect(secretCredentialLabels(['secretAccessKey', 'custom'])).toBe('Secret access key, custom');
  });
});

describe('KeePassXC provider', () => {
  it('is offered with an entry selector instead of a version', () => {
    const info = SECRET_PROVIDER_TYPES.find(item => item.type === 'keepassxc');
    expect(info).toMatchObject({ name: 'KeePassXC', versionLabel: 'Entry', browse: false });
    expect(info?.versionHint).not.toBe('');
    expect(secretProviderSummary(provider({ id: 'kp', type: 'keepassxc', config: { id: 'kp', type: 'keepassxc' } }))).toBe('KeePassXC · keepassxc-proxy');
  });

  it('connects through the app and checks the provider again', async () => {
    const ConnectSecretProvider = vi.fn(async (_workspace: string, id: string) => ({ providerId: id, ok: true, detail: 'Connected to KeePassXC as kurlo laptop', durationMs: 5 }));
    const TestSecretProvider = vi.fn(async (_workspace: string, id: string) => ({ providerId: id, ok: true, durationMs: 1 }));
    host.window!.go = { api: { App: {
      ListSecretProviders: vi.fn(async () => ({ cachedValues: 0, providers: [provider({ id: 'kp', type: 'keepassxc', config: { id: 'kp', type: 'keepassxc' }, savedCredentials: ['associationId', 'associationKey'] })] })),
      ConnectSecretProvider,
      TestSecretProvider,
    } } };
    await loadSecretProviders('ws-kp');
    expect(await connectProvider('kp')).toBe('');
    expect(ConnectSecretProvider).toHaveBeenCalledWith('ws-kp', 'kp');
    expect(TestSecretProvider).toHaveBeenCalledWith('ws-kp', 'kp');

    ConnectSecretProvider.mockResolvedValueOnce({ providerId: 'kp', ok: false, kind: 'forbidden', message: 'kp: the connection was not approved in KeePassXC', durationMs: 5 } as never);
    expect(await connectProvider('kp')).toBe('kp: the connection was not approved in KeePassXC');
  });
});

describe('palette', () => {
  it('lists secret commands only when the app provides them', () => {
    const base = { hasActiveRequest: true, canCopyCurl: true, autosave: false, codePanelAvailable: true, codePanelOpen: false, sidebarHidden: false, responseLayout: 'right', themeMode: 'system', whatsNewAvailable: false } as const;
    const fns = { showSidebarView: vi.fn(), showSpecs: vi.fn(), openGlobals: vi.fn(), openCollectionRunner: vi.fn(), openMockServer: vi.fn(), openGit: vi.fn(), openCookies: vi.fn(), openSettings: vi.fn(), runShortcut: vi.fn(), createRequest: vi.fn(), createCollection: vi.fn(), createEnvironment: vi.fn(), importCollection: vi.fn(), copyCurl: vi.fn(), setResponseLayout: vi.fn(), setThemeMode: vi.fn(), showWhatsNew: vi.fn() };
    const without = buildPaletteCommands({ ...base, ...fns } as PaletteContext);
    expect(without.some(command => command.id.startsWith('secrets-'))).toBe(false);
    const refresh = vi.fn();
    const withSecrets = buildPaletteCommands({ ...base, ...fns, openSecretProviders: vi.fn(), addSecretProvider: vi.fn(), refreshSecrets: refresh, clearSecretCache: vi.fn() } as PaletteContext);
    const found = filterPaletteCommands(withSecrets, 'vault');
    expect(found.map(command => command.id)).toEqual(expect.arrayContaining(['go-secret-providers', 'secrets-refresh', 'secrets-clear-cache', 'create-secret-provider']));
    expect(withSecrets.filter(command => command.id.startsWith('secrets-')).map(command => command.group)).toEqual(['Secrets', 'Secrets']);
    withSecrets.find(command => command.id === 'secrets-refresh')?.run();
    expect(refresh).toHaveBeenCalled();
  });
});
