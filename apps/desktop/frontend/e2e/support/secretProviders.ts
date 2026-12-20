import { expect, type Locator, type Page } from '@playwright/test';

export type MockSecretProvider = {
  id: string;
  type: string;
  name?: string;
  config?: Record<string, unknown>;
  trusted?: boolean;
  trustChanged?: boolean;
  savedCredentials?: string[];
  passworkFailures?: Array<'tls' | 'auth'>;
  passworkItems?: Array<{ path: string; name: string; detail: string }>;
  itemNames?: Record<string, string>;
  fieldLanguage?: string;
};

export type MockSecretState = {
  providers: MockSecretProvider[];
  secrets: Record<string, Record<string, string>>;
  calls: string[];
};

declare global {
  interface Window {
    __kurloSecrets: MockSecretState;
  }
}

export async function openSecretTestWindow(page: Page, theme: 'light' | 'dark', scale: 100 | 125) {
  await page.setViewportSize({ width: 1120, height: 680 });
  await page.emulateMedia({ colorScheme: theme });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
  if (scale === 125) {
    const zoomIn = await page.locator('html').getAttribute('data-platform') === 'darwin' ? 'Meta+=' : 'Control+=';
    await page.keyboard.press(zoomIn);
    await page.keyboard.press(zoomIn);
  }
  await expect(page.locator('html')).toHaveCSS('font-size', scale === 125 ? '20px' : '16px');
}

export async function expectUnobstructed(target: Locator) {
  await expect(target).toBeInViewport({ ratio: 1 });
  await expect.poll(() => target.evaluate(element => {
    const rect = element.getBoundingClientRect();
    return [rect.left + 5, rect.right - 5].every(x =>
      [rect.top + 5, rect.bottom - 5].every(y => element.contains(document.elementFromPoint(x, y))));
  }), { message: `Expected ${target} to be fully reachable` }).toBe(true);
}

export async function expectNoOverflow(containers: Locator) {
  await expect(containers.first()).toBeVisible();
  expect(await containers.evaluateAll(elements => elements
    .filter(element => element.scrollWidth > element.clientWidth + 1)
    .map(element => [element.className, element.scrollWidth, element.clientWidth]))).toEqual([]);
}

export async function installSecretProviderBridge(page: Page, initial: { providers?: MockSecretProvider[]; secrets?: Record<string, Record<string, string>> } = {}) {
  await page.addInitScript(({ providers, secrets }) => {
    const state: MockSecretState = { providers, secrets, calls: [] };
    window.__kurloSecrets = state;
    const key = (provider: string, path: string) => `${provider}:${path}`;
    const find = (id: string) => state.providers.find(provider => provider.id === id);
    const method = (config?: Record<string, unknown>) => (config?.auth as { method?: string } | undefined)?.method;
    const passworkCredentials = (provider: MockSecretProvider) => method(provider.config) === 'token' ? ['passworkToken'] : ['passworkToken', 'passworkMasterKey'];
    const passworkError = (provider: MockSecretProvider) => {
      if (passworkCredentials(provider).some(name => !provider.savedCredentials?.includes(name))) {
        return { kind: 'not_authenticated', message: 'Missing Passwork credentials' };
      }
      const failure = provider.passworkFailures?.shift();
      if (failure === 'tls') return { kind: 'unavailable', message: 'Passwork TLS certificate verification failed' };
      if (failure === 'auth') return { kind: 'not_authenticated', message: 'The Passwork access token has expired' };
    };
    const usedBy = (id: string) => {
      const store = window.__kurloE2E?.store as { environments?: Array<{ id: string; name: string; values?: Array<{ key: string; secretRef?: { provider: string; path: string; field?: string } }> }> } | undefined;
      return (store?.environments ?? []).flatMap(environment => (environment.values ?? [])
        .filter(row => row.secretRef?.provider === id)
        .map(row => ({ environmentId: environment.id, environmentName: environment.name, key: row.key, path: row.secretRef!.path, field: row.secretRef!.field })));
    };
    const view = (provider: MockSecretProvider) => ({
      id: provider.id,
      type: provider.type,
      name: provider.name ?? '',
      config: { id: provider.id, type: provider.type, ...(provider.name ? { name: provider.name } : {}), ...(provider.config ?? {}) },
      valid: true,
      trusted: provider.trusted ?? false,
      trustChanged: provider.trustChanged ?? false,
      savedCredentials: provider.savedCredentials ?? [],
      usedBy: usedBy(provider.id),
      itemNames: provider.trusted && provider.itemNames
        ? Object.fromEntries(usedBy(provider.id).filter(usage => provider.itemNames?.[usage.path]).map(usage => [usage.path, provider.itemNames?.[usage.path]]))
        : undefined,
      fieldLanguage: provider.trusted ? provider.fieldLanguage : undefined,
    });
    const lookup = (provider: string, path: string, field?: string) => {
      const target = find(provider);
      if (!target) return { kind: 'invalid_ref', message: `no secret provider "${provider}"` };
      if (!target.trusted) return { kind: 'untrusted', message: `${provider} is not trusted on this device` };
      if (target.type === 'passwork') {
        if (!field?.trim()) return { kind: 'invalid_ref', message: 'Passwork requires a field' };
        const error = passworkError(target);
        if (error) return error;
      }
      const secret = state.secrets[key(provider, path)];
      const itemName = target.passworkItems?.find(entry => entry.path === path)?.name;
      if (itemName) target.itemNames = { ...target.itemNames, [path]: itemName };
      if (!secret) return { kind: 'not_found', message: `${path} was not found` };
      if (field && !Object.hasOwn(secret, field)) return { kind: target.type === 'passwork' ? 'not_found' : 'field_missing', message: `${path} has no field ${field}`, fields: Object.keys(secret).sort() };
      if (target.type === 'passwork' && field && !secret[field]) return { kind: 'invalid_ref', message: `${field} is empty`, fields: Object.keys(secret).sort() };
      return { secret, itemName, value: field ? secret[field] : Object.values(secret)[0] ?? '' };
    };
    const install = () => {
      const app = window.go?.api?.App as Record<string, unknown> | undefined;
      if (!app) return false;
      Object.assign(app, {
        ListSecretProviders: async () => ({ providers: state.providers.map(view), cachedValues: 0 }),
        SaveSecretProvider: async (_workspaceId: string, config: Record<string, unknown>) => {
          state.calls.push(`save:${JSON.stringify(config)}`);
          const { id, type, name, ...rest } = config as { id: string; type: string; name?: string };
          const existing = find(id);
          const reset = existing && (type === 'passwork' || existing.type === 'passwork') &&
            (type !== existing.type || config.address !== existing.config?.address || method(config) !== method(existing.config));
          const next = { id, type, name, config: rest, trusted: true, savedCredentials: reset ? [] : existing?.savedCredentials ?? [] };
          state.providers = existing ? state.providers.map(item => (item.id === id ? next : item)) : [...state.providers, next];
          return { ok: true };
        },
        DeleteSecretProvider: async (_workspaceId: string, id: string) => {
          state.calls.push(`delete:${id}`);
          state.providers = state.providers.filter(item => item.id !== id);
          return { ok: true };
        },
        TestSecretProvider: async (_workspaceId: string, id: string) => {
          state.calls.push(`test:${id}`);
          const provider = find(id);
          if (!provider?.trusted) return { providerId: id, ok: false, kind: 'untrusted', message: 'Not trusted on this device', durationMs: 3 };
          if (provider.type === 'passwork') {
            const error = passworkError(provider);
            return error ? { providerId: id, ok: false, ...error, durationMs: 3 } : { providerId: id, ok: true, detail: 'Connected to Passwork', durationMs: 12 };
          }
          if (provider.type === 'keepassxc' && !(provider.savedCredentials ?? []).includes('associationKey')) return { providerId: id, ok: false, kind: 'not_authenticated', message: `${id}: Kurlo is not connected to KeePassXC: click Connect to KeePassXC`, durationMs: 3 };
          const detail = provider.type === 'keepassxc' ? 'Connected to KeePassXC 2.7.10 as kurlo laptop' : provider.type === 'vault' ? 'token valid' : provider.type.startsWith('aws') ? `Credentials from profile ${String(provider.config?.profile ?? 'default')}` : provider.type === '1password' ? 'Signed in with the op CLI' : 'Credentials found';
          return { providerId: id, ok: true, detail, ...(provider.type === 'vault' ? { policies: ['default', 'payments-read'], expiresInSeconds: 7200 } : {}), durationMs: 12 };
        },
        TestSecretRef: async (_workspaceId: string, ref: { provider: string; path: string; field?: string }) => {
          state.calls.push(`testRef:${ref.provider}:${ref.path}#${ref.field ?? ''}`);
          const found = lookup(ref.provider, ref.path, ref.field);
          if ('kind' in found) return { ok: false, kind: found.kind, message: found.message, length: 0, fields: 'fields' in found ? found.fields : [], durationMs: 4 };
          return { ok: true, itemName: found.itemName, length: [...found.value].length, fields: Object.keys(found.secret).sort(), durationMs: 9 };
        },
        RevealSecretRef: async (_workspaceId: string, ref: { provider: string; path: string; field?: string }) => {
          const found = lookup(ref.provider, ref.path, ref.field);
          return 'kind' in found ? { value: '', kind: found.kind, message: found.message } : { value: found.value };
        },
        TrustSecretProvider: async (_workspaceId: string, id: string) => {
          state.calls.push(`trust:${id}`);
          const provider = find(id);
          if (provider) {
            provider.trusted = true;
            provider.trustChanged = false;
          }
          return { ok: true };
        },
        RevokeSecretProviderTrust: async (_workspaceId: string, id: string) => {
          state.calls.push(`revoke:${id}`);
          const provider = find(id);
          if (provider) {
            provider.trusted = false;
            delete provider.itemNames;
          }
          return { ok: true };
        },
        SetSecretProviderCredential: async (_workspaceId: string, id: string, name: string, value: string) => {
          state.calls.push(`credential:${id}:${name}:${value.length}`);
          const provider = find(id);
          if (provider?.type === 'passwork') {
            if (name !== 'passworkRefreshToken' && !passworkCredentials(provider).includes(name)) return { ok: false, error: 'Unexpected Passwork credential' };
            if (!value) provider.savedCredentials = provider.savedCredentials?.filter(key => key !== name);
            if (name === 'passworkToken' && provider.savedCredentials?.includes(name)) {
              provider.savedCredentials = provider.savedCredentials.filter(key => key !== 'passworkRefreshToken');
              delete provider.itemNames;
            }
          }
          if (provider && value && name !== 'mfaCode') provider.savedCredentials = [...new Set([...(provider.savedCredentials ?? []), name])];
          return { ok: true };
        },
        ConnectSecretProvider: async (_workspaceId: string, id: string) => {
          state.calls.push(`connect:${id}`);
          const provider = find(id);
          if (!provider || provider.type !== 'keepassxc') return { providerId: id, ok: false, kind: 'invalid_ref', message: `${id} does not connect this way`, durationMs: 2 };
          provider.savedCredentials = ['associationId', 'associationKey'];
          return { providerId: id, ok: true, detail: 'Connected to KeePassXC as kurlo laptop', durationMs: 900 };
        },
        ForgetSecretProviderCredentials: async (_workspaceId: string, id: string) => {
          state.calls.push(`forget:${id}`);
          const provider = find(id);
          if (provider) {
            provider.savedCredentials = [];
            delete provider.itemNames;
          }
          return { ok: true };
        },
        ClearSecretCache: async () => {
          state.calls.push('clearCache');
          return 3;
        },
        BrowseSecretProvider: async (_workspaceId: string, id: string, prefix: string) => {
          state.calls.push(`browse:${id}:${prefix}`);
          const provider = find(id);
          if (provider?.type === 'passwork') {
            if (!provider.trusted || !prefix.trim()) return { ok: false, kind: 'invalid_ref', message: 'Enter an item name', entries: [] };
            const error = passworkError(provider);
            if (error) return { ok: false, ...error, entries: [] };
            const entries = provider.passworkItems?.filter(entry => entry.name.toLowerCase().includes(prefix.trim().toLowerCase())) ?? [];
            provider.itemNames = { ...provider.itemNames, ...Object.fromEntries(entries.map(entry => [entry.path, entry.name])) };
            return { ok: true, prefix, entries, durationMs: 8 };
          }
          const paths = Object.keys(state.secrets).filter(item => item.startsWith(`${id}:${prefix}`)).map(item => item.slice(id.length + 1));
          const entries = new Map<string, { name: string; path?: string; browse?: string }>();
          for (const path of paths) {
            const rest = path.slice(prefix.length);
            const slash = rest.indexOf('/');
            if (slash >= 0) entries.set(rest.slice(0, slash + 1), { name: rest.slice(0, slash + 1), browse: prefix + rest.slice(0, slash + 1) });
            else entries.set(rest, { name: rest, path });
          }
          return { ok: true, prefix, entries: [...entries.values()], durationMs: 7 };
        },
        PreviewSecretProviderEnv: async (_workspaceId: string, id: string) => {
          state.calls.push(`previewEnv:${id}`);
          const provider = find(id);
          if (provider?.type === 'passwork') return { ok: false, error: 'Passwork credentials cannot be exported.', variables: [] };
          if (!provider || provider.type === 'env') return { ok: false, error: `${id} needs no credentials in CI`, variables: [] };
          const names = provider.type === 'vault' ? [{ name: 'VAULT_TOKEN', credential: 'token' }] : [{ name: 'AWS_ACCESS_KEY_ID', credential: 'accessKeyId' }, { name: 'AWS_SECRET_ACCESS_KEY', credential: 'secretAccessKey' }, { name: 'AWS_SESSION_TOKEN', credential: 'sessionToken' }];
          return { ok: true, variables: names.map(item => ({ ...item, saved: (provider.savedCredentials ?? []).includes(item.credential) })) };
        },
        ExportSecretProviderEnv: async (_workspaceId: string, id: string) => {
          state.calls.push(`exportEnv:${id}`);
          if (find(id)?.type === 'passwork') return { ok: false, error: 'Passwork credentials cannot be exported.', variables: [] };
          return { ok: true, path: `/Users/e2e/${id}.ci.env`, variables: [] };
        },
        ListSecretImportKeys: async () => [],
        LoadSecretImportKeys: async (_workspaceId: string, input: { provider: string; path: string; version?: string }) => {
          state.calls.push(`loadKeys:${input.provider}:${input.path}`);
          if (find(input.provider)?.type === 'passwork') return { ok: false, kind: 'invalid_ref', message: 'Passwork does not support secretSources', keys: [], loadedAt: 0, durationMs: 0 };
          const found = lookup(input.provider, input.path);
          if ('kind' in found) return { ok: false, kind: found.kind, message: found.message, keys: [], loadedAt: 0, durationMs: 5 };
          return { ok: true, keys: Object.keys(found.secret), loadedAt: Date.now(), durationMs: 8 };
        },
      });
      return true;
    };
    if (!install()) {
      const timer = setInterval(() => { if (install()) clearInterval(timer); }, 0);
    }
  }, { providers: initial.providers ?? [], secrets: initial.secrets ?? {} });
}
