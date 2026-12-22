import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/backend', () => ({
  authorizeOAuth2: vi.fn(),
  authorizeOAuth2Device: vi.fn(),
  fetchOAuth2Token: vi.fn(),
  refreshOAuth2Token: vi.fn(),
}));

import { fetchOAuth2Token, refreshOAuth2Token, type OAuth2TokenResponse } from '../lib/backend';
import { emptyCollectionDefaults, emptyFolderDefaults } from '../lib/collectionDefaults';
import { normalizeSavedRequest, normalizeWorkspace } from '../lib/normalizers';
import { keptOAuth2Tokens, makeOAuth2Profile, normalizeOAuth2Tokens, OAuth2ProfileError, profileReference, withInlineOAuth2Profiles } from '../lib/oauth2Profiles';
import { buildPostmanCollection } from '../lib/postman';
import { describeWorkspaceSecret } from '../lib/secretLabels';
import { authFeature } from '../lib/stores/features/auth';
import { collectionDefaultsFeature } from '../lib/stores/features/collectionDefaults';
import { oauth2ProfilesFeature } from '../lib/stores/features/oauth2Profiles';
import type { AuthState, Collection, OAuth2ProfileTokens, SavedRequest } from '../lib/types/models';
import { emptyAuthState } from '../lib/utils';

const mockFetch = vi.mocked(fetchOAuth2Token);
const mockRefresh = vi.mocked(refreshOAuth2Token);

const response = (over: Partial<OAuth2TokenResponse> = {}): OAuth2TokenResponse => ({
  access_token: 'new', refresh_token: '', expires_in: 3600, token_type: 'Bearer', scope: '', error: '', error_description: '', ...over,
} as OAuth2TokenResponse);

const settings = (over: Partial<AuthState> = {}): AuthState => ({
  ...emptyAuthState(), type: 'oauth2', oauth2GrantType: 'password', oauth2TokenURL: '{{oauth_url}}', oauth2ClientID: 'shop', oauth2Username: 'alice', oauth2Password: 'pw', ...over,
});

function makeHost(over: { auth?: AuthState; tokens?: OAuth2ProfileTokens; requestAuth?: AuthState } = {}) {
  const profile = { id: 'admin', name: 'Admin', auth: over.auth ?? settings() };
  const collection: Collection = {
    id: 'c1', workspaceId: 'ws', name: 'Shop', filesystemName: 'Shop', description: '', collapsed: false,
    defaults: { ...emptyCollectionDefaults(), auth: profileReference('admin') },
  };
  const request = normalizeSavedRequest({ id: 'r1', name: 'Orders', collectionId: 'c1', url: 'https://api.test', auth: over.requestAuth ?? { ...emptyAuthState(), type: 'inherit' } } as Partial<SavedRequest>, [collection], 'ws');
  const host = {
    ...authFeature, ...oauth2ProfilesFeature,
    collectionForRequest: collectionDefaultsFeature.collectionForRequest,
    requestWithCollectionDefaults: collectionDefaultsFeature.requestWithCollectionDefaults,
    activeEnvironmentId: 'dev', activeWorkspaceId: 'ws', activeRequestId: 'r1', autosave: true,
    workspaces: [{ id: 'ws', name: 'W', filesystemName: 'W', description: '', oauth2Profiles: [profile] }],
    collections: [collection], requests: [request], oauth2ProfileTokens: over.tokens ?? {},
    oauth2Loading: false, oauth2RequestId: '', oauth2DevicePrompt: null,
    environmentValuesForRequest: () => ({}), resolveTemplate: (value: string) => value,
    requestForEditing: () => undefined,
    guardWorkspaceWritable: () => true, persistRequestStore: vi.fn().mockResolvedValue(true), scheduleRequestStorePersist: vi.fn(),
    openNameDialog: vi.fn(), openConfirmDialog: vi.fn().mockResolvedValue(true), openAlertDialog: vi.fn(),
  } as any;
  return { host, request, collection };
}

beforeEach(() => {
  mockFetch.mockReset();
  mockRefresh.mockReset();
});

describe('OAuth 2.0 profile tokens', () => {
  const both: OAuth2ProfileTokens = { admin: { dev: { accessToken: 'dev-token', refreshToken: '', expiresAt: 0 }, prod: { accessToken: 'prod-token', refreshToken: '', expiresAt: 0 } } };

  it('sends the token of the active environment', () => {
    const { host, request } = makeHost({ tokens: both });
    expect(host.requestWithCollectionDefaults(request).auth).toMatchObject({ type: 'oauth2', oauth2Token: 'dev-token', oauth2ProfileId: '' });
    host.activeEnvironmentId = 'prod';
    expect(host.requestWithCollectionDefaults(request).auth.oauth2Token).toBe('prod-token');
    host.activeEnvironmentId = '';
    expect(host.requestWithCollectionDefaults(request).auth.oauth2Token).toBe('');
  });

  it('gets a missing token on send, once for parallel requests, and keeps other environments', async () => {
    mockFetch.mockResolvedValue(response());
    const { host, request } = makeHost({ tokens: { admin: { prod: both.admin.prod } } });
    const [first, second] = await Promise.all([host.ensureValidOAuth2TokenForRequest(request), host.ensureValidOAuth2TokenForRequest(request)]);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(first.auth.oauth2Token).toBe('new');
    expect(second.auth.oauth2Token).toBe('new');
    expect(host.oauth2ProfileTokens.admin.dev.accessToken).toBe('new');
    expect(host.oauth2ProfileTokens.admin.prod.accessToken).toBe('prod-token');
    expect(host.collections[0].defaults.auth).toEqual(profileReference('admin'));
  });

  it('refreshes an expired token and signs in again when the refresh token is rejected', async () => {
    const expired = { admin: { dev: { accessToken: 'old', refreshToken: 'R1', expiresAt: 1 } } };
    mockRefresh.mockResolvedValueOnce(response({ access_token: 'refreshed' }));
    const first = makeHost({ tokens: expired });
    expect((await first.host.ensureValidOAuth2TokenForRequest(first.request)).auth.oauth2Token).toBe('refreshed');
    expect(mockRefresh.mock.calls[0][0].oauth2RefreshToken).toBe('R1');
    expect(first.host.oauth2ProfileTokens.admin.dev.refreshToken).toBe('R1');
    expect(mockFetch).not.toHaveBeenCalled();

    mockRefresh.mockResolvedValueOnce(response({ access_token: '', error: 'invalid_grant' }));
    mockFetch.mockResolvedValueOnce(response({ access_token: 'signed-in' }));
    const second = makeHost({ tokens: expired });
    expect((await second.host.ensureValidOAuth2TokenForRequest(second.request)).auth.oauth2Token).toBe('signed-in');
  });

  it('stops the send with a reason instead of sending without auth', async () => {
    mockFetch.mockResolvedValue(response({ access_token: '', error: 'invalid_client', error_description: 'bad secret' }));
    const failing = makeHost();
    await expect(failing.host.ensureValidOAuth2TokenForRequest(failing.request)).rejects.toThrow('invalid_client — bad secret');
    const browser = makeHost({ auth: settings({ oauth2GrantType: 'authorization_code' }) });
    await expect(browser.host.ensureValidOAuth2TokenForRequest(browser.request)).rejects.toThrow('Sign in to the OAuth 2.0 profile “Admin”');
    const deleted = makeHost({ requestAuth: profileReference('gone') });
    const failure = await deleted.host.ensureValidOAuth2TokenForRequest(deleted.request).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(OAuth2ProfileError);
    expect(String(failure)).toBe('The OAuth 2.0 profile of this request was deleted. Choose another one in Auth.');
  });

  it('asks to sign in again when a browser token expired and cannot be refreshed', async () => {
    const auth = settings({ oauth2GrantType: 'authorization_code' });
    const expired = (refreshToken: string) => ({ admin: { dev: { accessToken: 'old', refreshToken, expiresAt: 1 } } });
    const plain = makeHost({ auth, tokens: expired('') });
    await expect(plain.host.ensureValidOAuth2TokenForRequest(plain.request)).rejects.toThrow('The token of this OAuth 2.0 profile expired. Sign in again in Auth.');
    mockRefresh.mockResolvedValueOnce(response({ access_token: '', error: 'invalid_grant', error_description: 'revoked' }));
    const rejected = makeHost({ auth, tokens: expired('R1') });
    await expect(rejected.host.ensureValidOAuth2TokenForRequest(rejected.request)).rejects.toThrow('could not be refreshed: invalid_grant — revoked. Sign in again');
    mockRefresh.mockRejectedValueOnce(new Error('connection refused'));
    const offline = makeHost({ auth, tokens: expired('R1') });
    await expect(offline.host.ensureValidOAuth2TokenForRequest(offline.request)).rejects.toThrow('connection refused');
    expect(mockFetch).not.toHaveBeenCalled();
  });

  it('drops a sign-in that finishes after the settings changed', async () => {
    let finish!: (value: OAuth2TokenResponse) => void;
    mockFetch.mockReturnValueOnce(new Promise(resolve => { finish = resolve; }));
    const { host } = makeHost({ tokens: both });
    const signIn = host.signInOAuth2Profile('admin', settings(), 'c1', true, false);
    expect(await host.updateOAuth2Profile('admin', settings({ oauth2Username: 'bob' }))).toBe(true);
    expect(host.oauth2ProfileTokens).toEqual({});
    finish(response());
    await signIn;
    expect(host.oauth2ProfileTokens).toEqual({});
  });
});

describe('OAuth 2.0 profile management', () => {
  it('saves custom settings as a profile and moves the token to the active environment', async () => {
    const { host } = makeHost();
    host.openNameDialog.mockResolvedValue(' Customer ');
    const id = await host.createOAuth2Profile(settings({ oauth2Token: 'T', oauth2RefreshToken: 'R', oauth2TokenExpiry: 9 }));
    const created = host.oauth2Profiles().find((profile: { id: string }) => profile.id === id);
    expect(created).toMatchObject({ name: 'Customer', auth: { oauth2Username: 'alice', oauth2Token: '', oauth2RefreshToken: '' } });
    expect(host.oauth2ProfileTokens[id]).toEqual({ dev: { accessToken: 'T', refreshToken: 'R', expiresAt: 9 } });
  });

  it('warns how many places use a profile before deleting it', async () => {
    const { host } = makeHost({ requestAuth: profileReference('admin') });
    host.activeRequestId = 'other';
    expect(host.oauth2ProfileUses('admin')).toBe(2);
    host.activeRequestId = 'r1';
    host.currentAuthState = () => emptyAuthState();
    expect(host.oauth2ProfileUses('admin')).toBe(1);
    host.currentAuthState = () => profileReference('admin');
    expect(await host.deleteOAuth2Profile('admin')).toBe(true);
    expect(host.openConfirmDialog.mock.calls[0][1]).toContain('selected in 2 places');
    expect(host.workspaces[0].oauth2Profiles).toBeUndefined();
  });

  it('restores the previous profiles when saving fails', async () => {
    const { host } = makeHost();
    host.activeRequestId = '';
    host.persistRequestStore.mockResolvedValue(false);
    expect(await host.deleteOAuth2Profile('admin')).toBe(false);
    expect(host.oauth2Profiles()).toHaveLength(1);
  });
});

describe('OAuth 2.0 profile data', () => {
  it('normalizes hand-written profiles and drops broken ones', () => {
    const workspace = normalizeWorkspace({ id: 'ws', name: 'W', oauth2Profiles: [{ id: 'a', auth: { type: 'oauth2', oauth2ClientID: 'x', oauth2Token: 'no' } }, { id: 'a' }, { name: 'no id' }, null] } as never);
    expect(workspace.oauth2Profiles).toHaveLength(1);
    expect(workspace.oauth2Profiles?.[0]).toMatchObject({ id: 'a', name: 'a', auth: { oauth2ClientID: 'x', oauth2Token: '', oauth2ClientAuth: 'basic' } });
    expect(normalizeWorkspace({ id: 'ws', name: 'W' }).oauth2Profiles).toBeUndefined();
  });

  it('keeps tokens only for existing profiles and environments', () => {
    const tokens = normalizeOAuth2Tokens({ a: { '': { accessToken: '1' }, dev: { accessToken: '2' }, gone: { accessToken: '3' }, bad: null }, b: { dev: { accessToken: '4' } }, c: 'x' });
    expect(keptOAuth2Tokens(tokens, new Set(['a']), new Set(['dev']))).toEqual({
      a: { '': { accessToken: '1', refreshToken: '', expiresAt: 0 }, dev: { accessToken: '2', refreshToken: '', expiresAt: 0 } },
    });
  });

  it('writes the profile settings into a Postman export', () => {
    const { collection, request } = makeHost({ requestAuth: profileReference('admin') });
    collection.folderDefaults = [{ ...emptyFolderDefaults(['A']), auth: profileReference('admin') }];
    const profile = { ...makeOAuth2Profile('Admin', settings()), id: 'admin' };
    const inlined = withInlineOAuth2Profiles(collection, [request], [profile]);
    expect(inlined.collection.folderDefaults?.[0].auth.oauth2ClientID).toBe('shop');
    const text = JSON.stringify(buildPostmanCollection('Shop', '', inlined.requests, value => value, false, inlined.collection.defaults, inlined.collection.folderDefaults ?? []));
    expect(text).toContain('{{oauth_url}}');
    expect(text).not.toContain('"pw"');
  });

  it('names the profile a missing secret belongs to', () => {
    const { host } = makeHost();
    expect(describeWorkspaceSecret('workspace.ws.oauth2Profile.admin.auth.oauth2Password', { requests: [], collections: [], environments: [], workspaces: host.workspaces, cookies: [] }))
      .toMatchObject({ groupTitle: 'OAuth 2.0 profile “Admin”', title: 'OAuth 2.0 password' });
  });
});
