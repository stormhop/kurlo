package api

import (
	"encoding/json"
	"strings"
	"time"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

const (
	workspaceOAuth2ProfilesField = "oauth2Profiles"
	localOAuth2TokensField       = "oauth2Tokens"
)

type cliOAuth2Token struct {
	AccessToken  string  `json:"accessToken"`
	RefreshToken string  `json:"refreshToken"`
	ExpiresAt    float64 `json:"expiresAt"`
}

type cliOAuth2Tokens map[string]map[string]cliOAuth2Token

func workspaceProfileSecretKey(workspaceID, profileID, field string) string {
	return "workspace." + workspaceID + ".oauth2Profile." + profileID + ".auth." + field
}

func workspaceOAuth2Profiles(workspace map[string]any) []map[string]any {
	raw, _ := workspace[workspaceOAuth2ProfilesField].([]any)
	profiles := make([]map[string]any, 0, len(raw))
	for _, item := range raw {
		if profile, ok := item.(map[string]any); ok {
			profiles = append(profiles, profile)
		}
	}
	return profiles
}

func sanitizeWorkspaceProfiles(workspace map[string]any, existingSecrets, secrets map[string]string) {
	workspaceID := stringValue(workspace, "id")
	for _, profile := range workspaceOAuth2Profiles(workspace) {
		profileID := stringValue(profile, "id")
		auth := nestedMap(profile, "auth")
		if auth == nil {
			continue
		}
		for _, field := range []string{"bearerToken", "oauth2Token", "oauth2TokenExpiry", "oauth2ProfileId"} {
			delete(auth, field)
		}
		auth["type"] = "oauth2"
		if workspaceID != "" && profileID != "" {
			for _, field := range requestAuthSecretFields {
				value := stringFromAny(auth[field])
				if placeholderKey, ok := kurloSecretKeyFromPlaceholder(value); ok {
					if existingValue, exists := existingSecrets[placeholderKey]; exists {
						secrets[placeholderKey] = existingValue
					}
				} else if secretFieldNeedsVault(value) {
					key := workspaceProfileSecretKey(workspaceID, profileID, field)
					secrets[key] = value
					auth[field] = kurloSecretPlaceholder(key)
				}
			}
		}
		stripAuthForFilesystem(profile)
	}
}

func mergeWorkspaceProfileSecrets(workspace map[string]any, secrets map[string]string) {
	for _, profile := range workspaceOAuth2Profiles(workspace) {
		auth := nestedMap(profile, "auth")
		if auth == nil {
			continue
		}
		for _, field := range requestAuthSecretFields {
			if key, ok := kurloSecretKeyFromPlaceholder(stringFromAny(auth[field])); ok {
				if value, exists := secrets[key]; exists {
					auth[field] = value
				}
			}
		}
	}
}

func attachOAuth2Profiles(workspaces []map[string]any, collections []cliCollection, tokens cliOAuth2Tokens) error {
	byWorkspace := map[string]map[string]cliAuth{}
	for _, workspace := range workspaces {
		profiles := map[string]cliAuth{}
		for _, item := range workspaceOAuth2Profiles(workspace) {
			decoded, err := decodeMaps[struct {
				ID   string  `json:"id"`
				Auth cliAuth `json:"auth"`
			}]([]map[string]any{item})
			if err != nil {
				return err
			}
			profile := decoded[0]
			profile.Auth.Type = "oauth2"
			profile.Auth.OAuth2ProfileID = ""
			profile.Auth.profileTokens = tokens[profile.ID]
			profiles[profile.ID] = profile.Auth
		}
		byWorkspace[stringValue(workspace, "id")] = profiles
	}
	for i := range collections {
		collections[i].oauth2Profiles = byWorkspace[collections[i].WorkspaceID]
	}
	return nil
}

func withOAuth2Profile(auth cliAuth, collection *cliCollection) cliAuth {
	if collection == nil || !strings.EqualFold(auth.Type, "oauth2") || auth.OAuth2ProfileID == "" {
		return auth
	}
	if profile, ok := collection.oauth2Profiles[auth.OAuth2ProfileID]; ok {
		return profile
	}
	return cliAuth{Type: "oauth2", OAuth2ProfileID: auth.OAuth2ProfileID}
}

func localOAuth2Tokens(store map[string]any) cliOAuth2Tokens {
	tokens := cliOAuth2Tokens{}
	raw, err := json.Marshal(store[localOAuth2TokensField])
	if err != nil || json.Unmarshal(raw, &tokens) != nil {
		return cliOAuth2Tokens{}
	}
	return tokens
}

func (c *oauth2TokenCache) seedProfileToken(cfg model.AuthConfig, token cliOAuth2Token) {
	if c == nil || token.AccessToken == "" && token.RefreshToken == "" {
		return
	}
	expiresAt := time.Time{}
	if token.ExpiresAt > 0 {
		expiresAt = time.UnixMilli(int64(token.ExpiresAt))
	}
	key := oauth2CacheKey(cfg)
	c.mu.Lock()
	defer c.mu.Unlock()
	if cached, ok := c.tokens[key]; ok && !expiresAt.After(cached.expiresAt) {
		return
	}
	c.tokens[key] = cachedOAuth2Token{accessToken: token.AccessToken, refreshToken: token.RefreshToken, expiresAt: expiresAt}
}
