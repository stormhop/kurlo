import type { OAuth2TokenResponse } from '../../backend';
import type { AuthState, Collection, OAuth2Profile, OAuth2ProfileTokens, SavedRequest, Workspace } from '../../types/models';
import { makeOAuth2Profile, profileCanSignInAlone, profileSettings, OAuth2ProfileError, withInlineOAuth2Profiles } from '../../oauth2Profiles';

type TokenRequest = { ownerId: string; collectionId: string; auth: AuthState; verifySsl: boolean; refresh: boolean };

type OAuth2ProfilesHost = {
  activeEnvironmentId: string;
  activeRequestId: string;
  activeWorkspaceId: string;
  collections: Collection[];
  oauth2ProfileTokens: OAuth2ProfileTokens;
  requests: SavedRequest[];
  workspaces: Workspace[];
  currentAuthState: () => AuthState;
  guardWorkspaceWritable: (action?: string) => boolean;
  oauth2Profiles: (workspaceId?: string) => OAuth2Profile[];
  openConfirmDialog: (title: string, message: string, confirmLabel?: string, danger?: boolean) => Promise<boolean>;
  openNameDialog: (title: string, initialValue?: string, message?: string) => Promise<string | null>;
  persistRequestStore: () => Promise<boolean>;
  requestForEditing: (id: string) => SavedRequest | undefined;
  requestDefaultsOAuth2Token: (target: TokenRequest) => Promise<OAuth2TokenResponse | null>;
  saveOAuth2Profiles: (next: OAuth2Profile[]) => Promise<boolean>;
  scheduleRequestStorePersist: () => void;
  setOAuth2ProfileToken: (profileId: string, environmentId: string, result: OAuth2TokenResponse) => void;
};

export function profileTokenOwner(profileId: string, environmentId: string) {
  return `profile:${profileId}:${environmentId}`;
}

export const oauth2ProfilesFeature = {
  oauth2Profiles(this: OAuth2ProfilesHost, workspaceId = this.activeWorkspaceId): OAuth2Profile[] {
    return this.workspaces.find(workspace => workspace.id === workspaceId)?.oauth2Profiles ?? [];
  },

  async saveOAuth2Profiles(this: OAuth2ProfilesHost, next: OAuth2Profile[]): Promise<boolean> {
    if (!this.guardWorkspaceWritable('Changing OAuth 2.0 profiles')) return false;
    const workspaceId = this.activeWorkspaceId;
    const previous = this.workspaces;
    this.workspaces = this.workspaces.map(workspace => {
      if (workspace.id !== workspaceId) return workspace;
      const { oauth2Profiles: _old, ...rest } = workspace;
      return next.length ? { ...rest, oauth2Profiles: next } : rest;
    });
    const ok = await this.persistRequestStore();
    if (!ok) this.workspaces = previous;
    return ok;
  },

  async createOAuth2Profile(this: OAuth2ProfilesHost, auth: AuthState): Promise<string | null> {
    const environmentId = this.activeEnvironmentId;
    const name = (await this.openNameDialog('Save as OAuth 2.0 profile', '', 'Requests, folders and collections of this workspace can select the profile. Each environment gets its own token.'))?.trim();
    if (!name) return null;
    const profile = makeOAuth2Profile(name, auth);
    if (!await this.saveOAuth2Profiles([...this.oauth2Profiles(), profile])) return null;
    if (auth.oauth2Token) {
      this.oauth2ProfileTokens = { ...this.oauth2ProfileTokens, [profile.id]: { [environmentId]: { accessToken: auth.oauth2Token, refreshToken: auth.oauth2RefreshToken ?? '', expiresAt: auth.oauth2TokenExpiry ?? 0 } } };
      this.scheduleRequestStorePersist();
    }
    return profile.id;
  },

  async updateOAuth2Profile(this: OAuth2ProfilesHost, profileId: string, auth: AuthState): Promise<boolean> {
    const next = profileSettings(auth);
    const current = this.oauth2Profiles().find(profile => profile.id === profileId);
    if (!current) return false;
    if (JSON.stringify(current.auth) === JSON.stringify(next)) return true;
    const saved = await this.saveOAuth2Profiles(this.oauth2Profiles().map(profile => profile.id === profileId ? { ...profile, auth: next } : profile));
    if (saved) {
      const { [profileId]: _stale, ...rest } = this.oauth2ProfileTokens;
      this.oauth2ProfileTokens = rest;
      this.scheduleRequestStorePersist();
    }
    return saved;
  },

  async renameOAuth2Profile(this: OAuth2ProfilesHost, profileId: string) {
    const current = this.oauth2Profiles().find(profile => profile.id === profileId);
    if (!current) return;
    const name = (await this.openNameDialog('Rename OAuth 2.0 profile', current.name))?.trim();
    if (!name || name === current.name) return;
    await this.saveOAuth2Profiles(this.oauth2Profiles().map(profile => profile.id === profileId ? { ...profile, name } : profile));
  },

  oauth2ProfileUses(this: OAuth2ProfilesHost, profileId: string): number {
    const uses = (auth: AuthState) => auth.type === 'oauth2' && auth.oauth2ProfileId === profileId;
    const authOf = (request: SavedRequest) => request.id === this.activeRequestId ? this.currentAuthState() : (this.requestForEditing(request.id) ?? request).auth;
    const owned = this.collections.filter(collection => collection.workspaceId === this.activeWorkspaceId);
    const ids = new Set(owned.map(collection => collection.id));
    return this.requests.filter(request => ids.has(request.collectionId) && uses(authOf(request))).length
      + owned.reduce((count, collection) => count + Number(uses(collection.defaults.auth)) + (collection.folderDefaults ?? []).filter(folder => uses(folder.auth)).length, 0);
  },

  async deleteOAuth2Profile(this: OAuth2ProfilesHost & { oauth2ProfileUses: (profileId: string) => number }, profileId: string): Promise<boolean> {
    const current = this.oauth2Profiles().find(profile => profile.id === profileId);
    if (!current) return false;
    const uses = this.oauth2ProfileUses(profileId);
    const note = uses ? ` It is selected in ${uses} ${uses === 1 ? 'place' : 'places'}. Requests that use it fail until you choose another profile there.` : '';
    if (!await this.openConfirmDialog('Delete OAuth 2.0 profile', `Delete “${current.name}” and its tokens?${note}`, 'Delete', true)) return false;
    return this.saveOAuth2Profiles(this.oauth2Profiles().filter(profile => profile.id !== profileId));
  },

  setOAuth2ProfileToken(this: OAuth2ProfilesHost, profileId: string, environmentId: string, result: OAuth2TokenResponse) {
    const previous = this.oauth2ProfileTokens[profileId] ?? {};
    this.oauth2ProfileTokens = {
      ...this.oauth2ProfileTokens,
      [profileId]: {
        ...previous,
        [environmentId]: {
          accessToken: result.access_token,
          refreshToken: result.refresh_token || previous[environmentId]?.refreshToken || '',
          expiresAt: result.expires_in > 0 ? Date.now() + result.expires_in * 1000 : 0,
        },
      },
    };
    this.scheduleRequestStorePersist();
  },

  async signInOAuth2Profile(this: OAuth2ProfilesHost, profileId: string, auth: AuthState, collectionId: string, verifySsl: boolean, refresh: boolean) {
    const environmentId = this.activeEnvironmentId;
    const settings = JSON.stringify(this.oauth2Profiles().find(profile => profile.id === profileId)?.auth);
    const result = await this.requestDefaultsOAuth2Token({ ownerId: profileTokenOwner(profileId, environmentId), collectionId, auth, verifySsl, refresh });
    if (result && settings === JSON.stringify(this.oauth2Profiles().find(profile => profile.id === profileId)?.auth)) this.setOAuth2ProfileToken(profileId, environmentId, result);
  },

  assertOAuth2ProfileReady(this: OAuth2ProfilesHost, profileId: string, workspaceId: string, auth: AuthState) {
    const profile = this.oauth2Profiles(workspaceId).find(candidate => candidate.id === profileId);
    if (!profile) throw new OAuth2ProfileError('The OAuth 2.0 profile of this request was deleted. Choose another one in Auth.');
    if (!auth.oauth2Token && !profileCanSignInAlone(auth)) throw new OAuth2ProfileError(`Sign in to the OAuth 2.0 profile “${profile.name}” in Auth first. This environment has no token yet.`);
  },

  collectionWithInlineProfiles(this: OAuth2ProfilesHost, collection: Collection, requests: SavedRequest[]) {
    return withInlineOAuth2Profiles(collection, requests, this.oauth2Profiles(collection.workspaceId));
  },
};
