import type { AuthState, Collection, OAuth2Profile, OAuth2ProfileToken, OAuth2ProfileTokens, SavedRequest } from './types/models';
import { emptyAuthState, newEntityId } from './utils';
import { inheritedAuth, sanitizeAuthState } from './collectionDefaults';

export const OAUTH2_SETTING_KEYS = [
  'oauth2GrantType', 'oauth2AuthURL', 'oauth2DeviceAuthURL', 'oauth2TokenURL', 'oauth2ClientID', 'oauth2Secret', 'oauth2Scope',
  'oauth2Audience', 'oauth2UsePKCE', 'oauth2Username', 'oauth2Password', 'oauth2ClientAuth', 'oauth2AssertionAlgorithm',
  'oauth2AssertionPrivateKey', 'oauth2AssertionKeyID', 'oauth2AssertionAudience', 'oauth2RefreshToken',
] as const satisfies readonly (keyof AuthState)[];

export const OAUTH2_EDITOR_KEYS = [...OAUTH2_SETTING_KEYS, 'oauth2ProfileId', 'oauth2Token', 'oauth2TokenExpiry'] as const satisfies readonly (keyof AuthState)[];

const UNATTENDED_GRANTS = new Set(['client_credentials', 'password']);

export class OAuth2ProfileError extends Error {
  override toString() {
    return this.message;
  }
}

export function pickAuthFields<K extends keyof AuthState>(auth: Pick<AuthState, K>, keys: readonly K[]): Pick<AuthState, K> {
  return Object.fromEntries(keys.map(key => [key, auth[key]])) as Pick<AuthState, K>;
}

export function profileSettings(auth: AuthState): AuthState {
  return { ...emptyAuthState(), ...pickAuthFields(auth, OAUTH2_SETTING_KEYS), type: 'oauth2' };
}

export function profileReference(profileId: string): AuthState {
  return { ...emptyAuthState(), type: 'oauth2', oauth2ProfileId: profileId };
}

export function makeOAuth2Profile(name: string, auth: AuthState): OAuth2Profile {
  return { id: newEntityId('oauth2'), name, auth: { ...profileSettings(auth), oauth2RefreshToken: '' } };
}

export function normalizeOAuth2Profiles(raw: unknown): OAuth2Profile[] {
  const profiles = new Map<string, OAuth2Profile>();
  for (const item of Array.isArray(raw) ? raw : []) {
    if (!item || typeof item !== 'object') continue;
    const { id, name, auth } = item as Partial<OAuth2Profile>;
    if (typeof id !== 'string' || !id.trim() || profiles.has(id)) continue;
    profiles.set(id, { id, name: typeof name === 'string' && name.trim() ? name : id, auth: profileSettings(sanitizeAuthState(auth)) });
  }
  return [...profiles.values()];
}

export function normalizeOAuth2Tokens(raw: unknown): OAuth2ProfileTokens {
  const tokens: OAuth2ProfileTokens = {};
  if (!raw || typeof raw !== 'object') return tokens;
  for (const [profileId, environments] of Object.entries(raw)) {
    if (!environments || typeof environments !== 'object') continue;
    for (const [environmentId, value] of Object.entries(environments as Record<string, Partial<OAuth2ProfileToken> | null>)) {
      if (typeof value?.accessToken !== 'string' || !value.accessToken) continue;
      (tokens[profileId] ??= {})[environmentId] = {
        accessToken: value.accessToken,
        refreshToken: typeof value.refreshToken === 'string' ? value.refreshToken : '',
        expiresAt: typeof value.expiresAt === 'number' ? value.expiresAt : 0,
      };
    }
  }
  return tokens;
}

export function keptOAuth2Tokens(tokens: OAuth2ProfileTokens, profileIds: Set<string>, environmentIds: Set<string>): OAuth2ProfileTokens {
  return Object.fromEntries(Object.entries(tokens).flatMap(([profileId, environments]) => {
    if (!profileIds.has(profileId)) return [];
    const kept = Object.entries(environments).filter(([environmentId]) => !environmentId || environmentIds.has(environmentId));
    return kept.length ? [[profileId, Object.fromEntries(kept)]] : [];
  }));
}

export function authFromProfile(profile: OAuth2Profile, token?: OAuth2ProfileToken): AuthState {
  if (!token) return { ...profile.auth };
  return {
    ...profile.auth,
    oauth2Token: token.accessToken,
    bearerToken: token.accessToken,
    oauth2RefreshToken: token.refreshToken || profile.auth.oauth2RefreshToken,
    oauth2TokenExpiry: token.expiresAt,
  };
}

export function resolveProfileAuth(auth: AuthState, profiles: OAuth2Profile[] | undefined, tokens: OAuth2ProfileTokens = {}, environmentId = ''): AuthState {
  if (auth.type !== 'oauth2' || !auth.oauth2ProfileId) return auth;
  const profile = profiles?.find(candidate => candidate.id === auth.oauth2ProfileId);
  return profile ? authFromProfile(profile, tokens[profile.id]?.[environmentId]) : profileReference(auth.oauth2ProfileId);
}

export function requestProfileId(req: Pick<SavedRequest, 'auth' | 'folderPath'>, collection: Collection | undefined): string {
  const auth = req.auth.type === 'inherit' ? inheritedAuth(collection, req.folderPath) : req.auth;
  return auth?.type === 'oauth2' ? auth.oauth2ProfileId ?? '' : '';
}

export function profileCanSignInAlone(auth: AuthState): boolean {
  return UNATTENDED_GRANTS.has(auth.oauth2GrantType || 'client_credentials');
}

export function withInlineOAuth2Profiles(
  collection: Collection,
  requests: SavedRequest[],
  profiles: OAuth2Profile[] | undefined,
  tokens: OAuth2ProfileTokens = {},
  environmentId = '',
): { collection: Collection; requests: SavedRequest[] } {
  const inline = <T extends { auth: AuthState }>(owner: T): T => {
    const auth = resolveProfileAuth(owner.auth, profiles, tokens, environmentId);
    return auth === owner.auth ? owner : { ...owner, auth };
  };
  return {
    collection: {
      ...collection,
      defaults: inline(collection.defaults),
      ...(collection.folderDefaults ? { folderDefaults: collection.folderDefaults.map(inline) } : {}),
    },
    requests: requests.map(inline),
  };
}
