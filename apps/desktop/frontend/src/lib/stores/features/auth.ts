import { authorizeOAuth2 as requestOAuth2Authorize, authorizeOAuth2Device as requestOAuth2Device, fetchOAuth2Token as requestOAuth2Token, previewJWTBearer as requestJwtPreview, refreshOAuth2Token as requestOAuth2Refresh } from '../../backend';
import { emptyAuthConfig } from '../../wire';
import type { AuthConfig, JWTBearerPreview, OAuth2DevicePrompt, OAuth2TokenResponse } from '../../backend';
import { AUTH_OPTIONS } from '../../constants';
import { OAuth2ProfileError, profileCanSignInAlone, requestProfileId } from '../../oauth2Profiles';
import { folderDefaultsFor, inheritedAuth, withFolderDefaults, withInheritedAuth } from '../../collectionDefaults';
import type { AuthType, OAuth2ClientAuth, OAuth2GrantType, RequestType, SavedRequest } from '../../types/models';
import { authForPersistence as resolveAuthForPersistence, authStateHasData as authHasPersistableData, base64Encode, jwtAlgorithmUsesSecret, jwtAuthFields, jwtConfigFields, oauth1AuthFields, type JwtFields, type OAuth1Fields } from '../../utils';

type AuthHost = {
  activeRequestId: string;
  autosave: boolean;
  apiKeyIn: 'header' | 'query';
  apiKeyName: string;
  apiKeyValue: string;
  authType: AuthType;
  awsAccessKey: string;
  awsRegion: string;
  awsSecretKey: string;
  awsSessionToken: string;
  awsService: string;
  oauth1: OAuth1Fields;
  jwt: JwtFields;
  natsSeed: string;
  natsCredentials: string;
  basicPass: string;
  basicUser: string;
  bearerToken: string;
  enableSSLVerification: boolean;
  oauth2ProfileId: string;
  oauth2ProfileTokens: import('../../types/models').OAuth2ProfileTokens;
  activeEnvironmentId: string;
  activeWorkspaceId: string;
  oauth2Profiles: (workspaceId?: string) => import('../../types/models').OAuth2Profile[];
  setOAuth2ProfileToken: (profileId: string, environmentId: string, result: OAuth2TokenResponse) => void;
  assertOAuth2ProfileReady: (profileId: string, workspaceId: string, auth: SavedRequest['auth']) => void;
  oauth2ClientID: string;
  oauth2Loading: boolean;
  oauth2Scope: string;
  oauth2Secret: string;
  oauth2Token: string;
  oauth2TokenURL: string;
  oauth2GrantType: OAuth2GrantType;
  oauth2AuthURL: string;
  oauth2DeviceAuthURL: string;
  oauth2Audience: string;
  oauth2RefreshToken: string;
  oauth2TokenExpiry: number;
  oauth2UsePKCE: boolean;
  oauth2Username: string;
  oauth2Password: string;
  oauth2ClientAuth: OAuth2ClientAuth;
  oauth2AssertionAlgorithm: string;
  oauth2AssertionPrivateKey: string;
  oauth2AssertionKeyID: string;
  oauth2AssertionAudience: string;
  oauth2DevicePrompt: OAuth2DevicePrompt | null;
  oauth2RequestId: string;
  requestType: RequestType;
  requests: SavedRequest[];
  requestsById: Map<string, SavedRequest>;
  collections: import('../../types/models').Collection[];
  savedRequestSnapshots: Map<string, SavedRequest>;
  requestWithCollectionDefaults: (req: SavedRequest) => SavedRequest;
  ensureValidOAuth2TokenForRequest: (req: SavedRequest, values?: Record<string, string>) => Promise<SavedRequest>;
  oauth2ConfigForAuthState: (auth: SavedRequest['auth'], values: Record<string, string>, verifySsl: boolean) => AuthConfig;
  collectionForRequest: (req: Pick<SavedRequest, 'collectionId'>) => import('../../types/models').Collection | undefined;
  currentAuthState: () => SavedRequest['auth'];
  oauth2ConfigForRequest: () => AuthConfig;
  applyOAuth2Result: (result: OAuth2TokenResponse, requestId?: string) => void;
  requestForEditing: (id: string) => SavedRequest | undefined;
  updateRequestDirtyState: (id: string, req?: SavedRequest) => void;
  scheduleRequestStorePersist: () => void;
  openAlertDialog: (title: string, message: string) => Promise<void>;
  resolveTemplate: (value: string, values?: Record<string, string>) => string;
  snapshotActiveRequest: (options?: { forPersistence?: boolean }) => SavedRequest;
  environmentValuesForRequest: (req: Pick<SavedRequest, 'collectionId'>, envValues?: Record<string, string>, globals?: Record<string, string>, iterationData?: Record<string, string>) => Record<string, string>;
};

function requestOAuth2ForGrant(grant: OAuth2GrantType, cfg: AuthConfig): Promise<OAuth2TokenResponse | null> {
  switch (grant) {
    case 'authorization_code': return requestOAuth2Authorize(cfg);
    case 'device_code': return requestOAuth2Device(cfg);
    default: return requestOAuth2Token(cfg);
  }
}

export function authWithOAuth2Result(auth: SavedRequest['auth'], result: OAuth2TokenResponse): SavedRequest['auth'] {
  return {
    ...auth,
    oauth2Token: result.access_token,
    bearerToken: result.access_token,
    oauth2TokenExpiry: result.expires_in > 0 ? Date.now() + result.expires_in * 1000 : 0,
    oauth2RefreshToken: result.refresh_token || auth.oauth2RefreshToken,
  };
}

const profileTokenFlights = new Map<string, Promise<OAuth2TokenResponse>>();

async function requestProfileToken(auth: SavedRequest['auth'], config: AuthConfig): Promise<OAuth2TokenResponse> {
  let result: OAuth2TokenResponse | null = null;
  let failure = '';
  if (auth.oauth2RefreshToken) {
    try {
      result = await requestOAuth2Refresh(config);
    } catch (error) {
      failure = error instanceof Error ? error.message : String(error);
    }
  }
  const signsInAlone = profileCanSignInAlone(auth);
  if (!result?.access_token && signsInAlone) result = await requestOAuth2Token(config);
  if (result?.access_token) return result;
  const reason = result?.error ? `${result.error}${result.error_description ? ` — ${result.error_description}` : ''}` : failure;
  if (!signsInAlone) throw new OAuth2ProfileError(`The token of this OAuth 2.0 profile expired${reason ? ` and could not be refreshed: ${reason}` : ''}. Sign in again in Auth.`);
  throw new OAuth2ProfileError(`Could not get an OAuth 2.0 token: ${reason || 'the token endpoint returned no access token'}`);
}

async function freshProfileToken(key: string, auth: SavedRequest['auth'], config: AuthConfig): Promise<OAuth2TokenResponse | null> {
  const expired = Boolean(auth.oauth2TokenExpiry) && Date.now() >= (auth.oauth2TokenExpiry ?? 0) - 30_000;
  if (auth.oauth2Token && !expired) return null;
  const flightKey = `${key}\n${JSON.stringify(config)}`;
  const flight = profileTokenFlights.get(flightKey) ?? requestProfileToken(auth, config).finally(() => profileTokenFlights.delete(flightKey));
  profileTokenFlights.set(flightKey, flight);
  return flight;
}

export const authFeature = {
  authLabel(this: AuthHost, type: AuthType = this.authType) {
    if (this.requestType === 'grpc' && type === 'oauth2') return 'OAuth 2.0';
    return AUTH_OPTIONS.find(o => o.value === type)?.label ?? 'No auth';
  },

  currentAuthState(this: AuthHost): SavedRequest['auth'] {
    return {
      type: this.authType,
      bearerToken: this.bearerToken,
      basicUser: this.basicUser,
      basicPass: this.basicPass,
      apiKeyName: this.apiKeyName,
      apiKeyValue: this.apiKeyValue,
      apiKeyIn: this.apiKeyIn,
      oauth2ProfileId: this.oauth2ProfileId,
      oauth2TokenURL: this.oauth2TokenURL,
      oauth2ClientID: this.oauth2ClientID,
      oauth2Secret: this.oauth2Secret,
      oauth2Scope: this.oauth2Scope,
      oauth2Token: this.oauth2Token,
      oauth2GrantType: this.oauth2GrantType,
      oauth2AuthURL: this.oauth2AuthURL,
      oauth2DeviceAuthURL: this.oauth2DeviceAuthURL,
      oauth2Audience: this.oauth2Audience,
      oauth2RefreshToken: this.oauth2RefreshToken,
      oauth2TokenExpiry: this.oauth2TokenExpiry,
      oauth2UsePKCE: this.oauth2UsePKCE,
      oauth2Username: this.oauth2Username,
      oauth2Password: this.oauth2Password,
      oauth2ClientAuth: this.oauth2ClientAuth,
      oauth2AssertionAlgorithm: this.oauth2AssertionAlgorithm,
      oauth2AssertionPrivateKey: this.oauth2AssertionPrivateKey,
      oauth2AssertionKeyID: this.oauth2AssertionKeyID,
      oauth2AssertionAudience: this.oauth2AssertionAudience,
      awsAccessKey: this.awsAccessKey,
      awsSecretKey: this.awsSecretKey,
      awsSessionToken: this.awsSessionToken,
      awsRegion: this.awsRegion,
      awsService: this.awsService,
      ...oauth1AuthFields(this.oauth1),
      ...jwtAuthFields(this.jwt),
      natsSeed: this.natsSeed,
      natsCredentials: this.natsCredentials,
    };
  },

  selectAuthType(this: AuthHost, type: AuthType) {
    this.authType = type;
  },

  authHasConfig(this: AuthHost) {
    if (this.authType === 'inherit') {
      const request = this.snapshotActiveRequest();
      const auth = inheritedAuth(this.collectionForRequest(request), request.folderPath);
      return Boolean(auth && authHasPersistableData(auth, auth.type));
    }
    if (this.authType === 'bearer') return Boolean(this.bearerToken);
    if (this.authType === 'basic' || this.authType === 'digest' || this.authType === 'ntlm') return Boolean(this.basicUser || this.basicPass);
    if (this.authType === 'apikey') return Boolean(this.apiKeyName && this.apiKeyValue);
    if (this.authType === 'oauth2') {
      if (this.oauth2ProfileId) return this.oauth2Profiles().some(profile => profile.id === this.oauth2ProfileId);
      if (this.oauth2Token) return true;
      if (this.oauth2GrantType === 'authorization_code') return Boolean(this.oauth2AuthURL && this.oauth2TokenURL && this.oauth2ClientID);
      if (this.oauth2GrantType === 'device_code') return Boolean(this.oauth2DeviceAuthURL && this.oauth2TokenURL && this.oauth2ClientID);
      if (this.oauth2GrantType === 'password') return Boolean(this.oauth2TokenURL && this.oauth2Username);
      return Boolean(this.oauth2TokenURL && this.oauth2ClientID);
    }
    if (this.authType === 'aws') return Boolean(this.awsAccessKey && this.awsSecretKey && this.awsRegion && this.awsService);
    if (this.authType === 'clientcert') return true;
    if (this.authType === 'nkey') return Boolean(this.natsSeed);
    if (this.authType === 'natscreds') return Boolean(this.natsCredentials);
    if (this.authType === 'oauth1') return Boolean(this.oauth1.consumerKey);
    if (this.authType === 'jwt') return Boolean(jwtAlgorithmUsesSecret(this.jwt.algorithm) ? this.jwt.secret : this.jwt.privateKey);
    return false;
  },

  authStateHasData(this: AuthHost, auth: SavedRequest['auth'], type: AuthType = auth.type) {
    return authHasPersistableData(auth, type);
  },

  authForPersistence(this: AuthHost, auth: SavedRequest['auth'] = this.currentAuthState()): SavedRequest['auth'] {
    const stored = this.savedRequestSnapshots.get(this.activeRequestId)?.auth ?? this.requestsById.get(this.activeRequestId)?.auth;
    return resolveAuthForPersistence(auth, stored);
  },

  async previewJwtBearer(this: AuthHost): Promise<JWTBearerPreview> {
    const values = this.environmentValuesForRequest(this.snapshotActiveRequest());
    const resolve = (value: string) => this.resolveTemplate(value, values);
    const result = await requestJwtPreview({ ...emptyAuthConfig(), type: 'jwt', ...jwtConfigFields(this.currentAuthState(), resolve) });
    return result ?? { token: '', error: 'The token preview is only available in the desktop app.' };
  },

  basicAuthPreview(this: AuthHost) {
    return `Basic ${base64Encode(`${this.basicUser}:${this.basicPass}`)}`;
  },

  oauth2ConfigForAuthState(this: AuthHost, auth: SavedRequest['auth'], values: Record<string, string>, verifySsl: boolean): AuthConfig {
    const resolve = (value: string | undefined) => this.resolveTemplate(value ?? '', values);
    return {
      ...emptyAuthConfig(),
      type: 'oauth2',
      token: '',
      username: '',
      password: '',
      keyName: '',
      keyValue: '',
      keyIn: 'header',
      oauth2GrantType: auth.oauth2GrantType ?? '',
      oauth2TokenURL: resolve(auth.oauth2TokenURL),
      oauth2AuthURL: resolve(auth.oauth2AuthURL),
      oauth2DeviceAuthURL: resolve(auth.oauth2DeviceAuthURL),
      oauth2ClientID: resolve(auth.oauth2ClientID),
      oauth2Secret: resolve(auth.oauth2Secret),
      oauth2Scope: resolve(auth.oauth2Scope),
      oauth2Audience: resolve(auth.oauth2Audience),
      oauth2UsePKCE: auth.oauth2UsePKCE ?? false,
      oauth2RefreshToken: auth.oauth2RefreshToken ?? '',
      oauth2InsecureSkipVerify: !verifySsl,
      oauth2Username: resolve(auth.oauth2Username),
      oauth2Password: resolve(auth.oauth2Password),
      oauth2ClientAuth: auth.oauth2ClientAuth ?? '',
      oauth2AssertionAlgorithm: auth.oauth2AssertionAlgorithm ?? '',
      oauth2AssertionPrivateKey: resolve(auth.oauth2AssertionPrivateKey),
      oauth2AssertionKeyID: resolve(auth.oauth2AssertionKeyID),
      oauth2AssertionAudience: resolve(auth.oauth2AssertionAudience),
      awsAccessKey: '',
      awsSecretKey: '',
      awsRegion: '',
      awsService: '',
    };
  },

  oauth2ConfigForRequest(this: AuthHost): AuthConfig {
    const values = this.environmentValuesForRequest(this.snapshotActiveRequest());
    return {
      ...emptyAuthConfig(),
      type: 'oauth2',
      token: '',
      username: '',
      password: '',
      keyName: '',
      keyValue: '',
      keyIn: 'header',
      oauth2GrantType: this.oauth2GrantType,
      oauth2TokenURL: this.resolveTemplate(this.oauth2TokenURL, values),
      oauth2AuthURL: this.resolveTemplate(this.oauth2AuthURL, values),
      oauth2DeviceAuthURL: this.resolveTemplate(this.oauth2DeviceAuthURL, values),
      oauth2ClientID: this.resolveTemplate(this.oauth2ClientID, values),
      oauth2Secret: this.resolveTemplate(this.oauth2Secret, values),
      oauth2Scope: this.resolveTemplate(this.oauth2Scope, values),
      oauth2Audience: this.resolveTemplate(this.oauth2Audience, values),
      oauth2UsePKCE: this.oauth2UsePKCE,
      oauth2RefreshToken: this.oauth2RefreshToken,
      oauth2InsecureSkipVerify: !this.enableSSLVerification,
      oauth2Username: this.resolveTemplate(this.oauth2Username, values),
      oauth2Password: this.resolveTemplate(this.oauth2Password, values),
      oauth2ClientAuth: this.oauth2ClientAuth,
      oauth2AssertionAlgorithm: this.oauth2AssertionAlgorithm,
      oauth2AssertionPrivateKey: this.resolveTemplate(this.oauth2AssertionPrivateKey, values),
      oauth2AssertionKeyID: this.resolveTemplate(this.oauth2AssertionKeyID, values),
      oauth2AssertionAudience: this.resolveTemplate(this.oauth2AssertionAudience, values),
      awsAccessKey: '',
      awsSecretKey: '',
      awsRegion: '',
      awsService: '',
    };
  },

  applyOAuth2Result(this: AuthHost, result: OAuth2TokenResponse, requestId = this.activeRequestId) {
    if (!result.access_token) return;
    const request = requestId === this.activeRequestId ? this.snapshotActiveRequest() : this.requestForEditing(requestId);
    if (request?.auth.type === 'oauth2') {
      const updated = { ...request, auth: authWithOAuth2Result(request.auth, result) };
      if (this.autosave || request.isDraft) {
        this.requests = this.requests.map(candidate => candidate.id === requestId ? updated : candidate);
        this.scheduleRequestStorePersist();
      } else {
        this.updateRequestDirtyState(requestId, updated);
      }
    }
    if (requestId !== this.activeRequestId || this.authType !== 'oauth2') return;
    this.oauth2Token = result.access_token;
    this.bearerToken = result.access_token;
    this.oauth2TokenExpiry = result.expires_in > 0 ? Date.now() + result.expires_in * 1000 : 0;
    if (result.refresh_token) this.oauth2RefreshToken = result.refresh_token;
  },

  async fetchOAuth2Token(this: AuthHost) {
    const requestId = this.activeRequestId;
    this.oauth2RequestId = requestId;
    this.oauth2Loading = true;
    try {
      const cfg = this.oauth2ConfigForRequest();
      if (this.oauth2GrantType === 'device_code') this.oauth2DevicePrompt = null;
      const result = await requestOAuth2ForGrant(this.oauth2GrantType, cfg);
      if (result?.error) void this.openAlertDialog('OAuth2 error', `${result.error}${result.error_description ? ' — ' + result.error_description : ''}`);
      else if (result?.access_token) this.applyOAuth2Result(result, requestId);
    } catch (e) {
      void this.openAlertDialog('OAuth2 error', String(e));
    } finally {
      if (this.oauth2RequestId === requestId) {
        this.oauth2Loading = false;
        this.oauth2DevicePrompt = null;
        this.oauth2RequestId = '';
      }
    }
  },

  async refreshOAuth2Token(this: AuthHost) {
    if (!this.oauth2RefreshToken) return;
    const requestId = this.activeRequestId;
    this.oauth2RequestId = requestId;
    this.oauth2Loading = true;
    try {
      const result = await requestOAuth2Refresh(this.oauth2ConfigForRequest());
      if (result?.error) void this.openAlertDialog('OAuth2 error', `${result.error}${result.error_description ? ' — ' + result.error_description : ''}`);
      else if (result?.access_token) this.applyOAuth2Result(result, requestId);
    } catch (e) {
      void this.openAlertDialog('OAuth2 error', String(e));
    } finally {
      if (this.oauth2RequestId === requestId) {
        this.oauth2Loading = false;
        this.oauth2RequestId = '';
      }
    }
  },

  async requestDefaultsOAuth2Token(this: AuthHost, target: { ownerId: string; collectionId: string; auth: SavedRequest['auth']; verifySsl: boolean; refresh: boolean }): Promise<OAuth2TokenResponse | null> {
    const { ownerId, auth } = target;
    this.oauth2RequestId = ownerId;
    this.oauth2Loading = true;
    this.oauth2DevicePrompt = null;
    try {
      const values = this.environmentValuesForRequest({ collectionId: target.collectionId });
      const cfg = this.oauth2ConfigForAuthState(auth, values, target.verifySsl);
      const result = target.refresh
        ? await requestOAuth2Refresh(cfg)
        : await requestOAuth2ForGrant(auth.oauth2GrantType ?? 'client_credentials', cfg);
      if (result?.error) void this.openAlertDialog('OAuth2 error', `${result.error}${result.error_description ? ' — ' + result.error_description : ''}`);
      else if (result?.access_token) return result;
    } catch (e) {
      void this.openAlertDialog('OAuth2 error', String(e));
    } finally {
      if (this.oauth2RequestId === ownerId) {
        this.oauth2Loading = false;
        this.oauth2DevicePrompt = null;
        this.oauth2RequestId = '';
      }
    }
    return null;
  },

  storeDefaultsOAuth2Token(this: AuthHost, collectionId: string, folderPath: string[], result: OAuth2TokenResponse) {
    this.collections = this.collections.map(collection => {
      if (collection.id !== collectionId) return collection;
      if (folderPath.length) {
        const folder = folderDefaultsFor(collection, folderPath);
        return folder?.auth.type === 'oauth2' ? withFolderDefaults(collection, { ...folder, auth: authWithOAuth2Result(folder.auth, result) }) : collection;
      }
      if (collection.defaults.auth.type !== 'oauth2') return collection;
      return { ...collection, defaults: { ...collection.defaults, auth: authWithOAuth2Result(collection.defaults.auth, result) } };
    });
    this.scheduleRequestStorePersist();
  },

  async ensureValidOAuth2Token(this: AuthHost) {
    const requestId = this.activeRequestId;
    if (this.authType === 'inherit' || (this.authType === 'oauth2' && this.oauth2ProfileId)) {
      await this.ensureValidOAuth2TokenForRequest(this.snapshotActiveRequest());
      return;
    }
    if (this.authType !== 'oauth2') return;
    if (!oauth2TokenNeedsRefresh(this.oauth2Token, this.oauth2RefreshToken, this.oauth2TokenExpiry)) return;
    try {
      const result = await requestOAuth2Refresh(this.oauth2ConfigForRequest());
      if (result?.access_token) this.applyOAuth2Result(result, requestId);
    } catch {
    }
  },

  async ensureValidOAuth2TokenForRequest(this: AuthHost, req: SavedRequest, envValues?: Record<string, string>, iterationData?: Record<string, string>): Promise<SavedRequest> {
    const effective = this.requestWithCollectionDefaults(req);
    if (effective.auth.type !== 'oauth2') return req;
    const owner = this.collectionForRequest(req);
    const profileId = requestProfileId(req, owner);
    if (profileId) {
      const environmentId = this.activeEnvironmentId;
      const workspaceId = owner?.workspaceId ?? this.activeWorkspaceId;
      this.assertOAuth2ProfileReady(profileId, workspaceId, effective.auth);
      const values = this.environmentValuesForRequest(req, envValues, undefined, iterationData);
      const config = this.oauth2ConfigForAuthState(effective.auth, values, effective.settings.enableSSLVerification);
      const token = await freshProfileToken(`${profileId}\n${environmentId}`, effective.auth, config);
      if (token) this.setOAuth2ProfileToken(profileId, environmentId, token);
      return token ? { ...req, auth: authWithOAuth2Result(effective.auth, token) } : req;
    }
    if (!oauth2TokenNeedsRefresh(effective.auth.oauth2Token, effective.auth.oauth2RefreshToken, effective.auth.oauth2TokenExpiry)) return req;

    const inherited = req.auth.type === 'inherit';
    const collection = inherited ? owner : undefined;
    if (inherited && !collection) return req;

    let result: OAuth2TokenResponse | null = null;
    try {
      const values = this.environmentValuesForRequest(req, envValues, undefined, iterationData);
      result = await requestOAuth2Refresh(
        this.oauth2ConfigForAuthState(effective.auth, values, effective.settings.enableSSLVerification),
      );
    } catch {
      return req;
    }
    if (!result?.access_token) return req;

    if (inherited && collection) {
      this.collections = this.collections.map(candidate =>
        candidate.id === collection.id
          ? withInheritedAuth(candidate, req.folderPath, auth => authWithOAuth2Result(auth, result))
          : candidate,
      );
      this.scheduleRequestStorePersist();
    } else {
      this.applyOAuth2Result(result, req.id);
    }
    return { ...req, auth: authWithOAuth2Result(effective.auth, result) };
  },
};

function oauth2TokenNeedsRefresh(token: string | undefined, refreshToken: string | undefined, expiry: number | undefined): boolean {
  if (!token || !refreshToken || !expiry) return false;
  return Date.now() >= expiry - 30_000;
}
