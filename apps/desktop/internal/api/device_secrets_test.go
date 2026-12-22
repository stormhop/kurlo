package api

import (
	"bytes"
	"strings"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func runDeviceSecretFixture(t *testing.T, directAuth map[string]any, change func(store map[string]any), vars map[string]string) (int, string, []string, []string) {
	t.Helper()
	api, tokens, sent, grants := profileServers(t)
	store := profileFixtureStore(api.URL, tokens.URL, map[string]any{"type": "oauth2"})
	direct := store["requests"].([]any)[1].(map[string]any)
	direct["auth"] = directAuth
	store["requests"] = []any{direct}
	if change != nil {
		change(store)
	}
	root := saveProfileFixture(t, store)
	var out bytes.Buffer
	code := runCLI(cliOptions{workspace: root, env: "prod", vars: vars, reporters: []string{"cli"}, iterations: 1, stdout: &out, stderr: &out})
	return code, out.String(), *sent, *grants
}

func oauth2PasswordAuth(over map[string]any) map[string]any {
	auth := map[string]any{"type": "oauth2", "oauth2GrantType": "password", "oauth2TokenURL": "{{oauth_url}}", "oauth2ClientID": "shop", "oauth2Username": "alice"}
	for key, value := range over {
		auth[key] = value
	}
	return auth
}

func TestRunCLIStopsWhenASecretIsOnlyOnTheDevice(t *testing.T) {
	for name, tc := range map[string]struct {
		auth  map[string]any
		label string
	}{
		"password grant": {oauth2PasswordAuth(map[string]any{"oauth2Password": "literal"}), "OAuth 2.0 password"},
		"client secret":  {map[string]any{"type": "oauth2", "oauth2GrantType": "client_credentials", "oauth2TokenURL": "{{oauth_url}}", "oauth2ClientID": "shop", "oauth2Secret": "literal"}, "OAuth 2.0 client secret"},
		"bearer":         {map[string]any{"type": "bearer", "bearerToken": "literal"}, "bearer token"},
		"basic":          {map[string]any{"type": "basic", "basicUser": "alice", "basicPass": "literal"}, "password"},
		"api key":        {map[string]any{"type": "apikey", "apiKeyName": "X-Key", "apiKeyValue": "literal"}, "API key"},
	} {
		t.Run(name, func(t *testing.T) {
			code, out, sent, grants := runDeviceSecretFixture(t, tc.auth, nil, nil)
			if code != 1 || len(sent) != 0 || len(grants) != 0 {
				t.Fatalf("exit %d, sent %q, token requests %q\n%s", code, sent, grants, out)
			}
			if !strings.Contains(out, "the "+tc.label+" is not in the workspace") || !strings.Contains(out, "--var") || strings.Contains(out, "kurloSecret") {
				t.Fatalf("output:\n%s", out)
			}
		})
	}
}

func TestRunCLIUsesAuthSecretsPassedAsVariables(t *testing.T) {
	code, out, sent, _ := runDeviceSecretFixture(t, map[string]any{"type": "bearer", "bearerToken": "{{api_token}}"}, nil, map[string]string{"api_token": "from-ci"})
	if code != 0 || strings.Join(sent, "|") != "/direct Bearer from-ci" {
		t.Fatalf("exit %d, sent %q\n%s", code, sent, out)
	}
}

func TestRunCLIFetchesATokenWhenOnlyTheSavedTokensAreOnTheDevice(t *testing.T) {
	auth := oauth2PasswordAuth(map[string]any{"oauth2Password": "{{password}}", "oauth2Token": "saved", "oauth2RefreshToken": "saved-refresh"})
	code, out, sent, grants := runDeviceSecretFixture(t, auth, nil, map[string]string{"password": "pw"})
	if code != 0 || strings.Join(sent, "|") != "/direct Bearer new-prod" || strings.Join(grants, "|") != "/prod password alice" {
		t.Fatalf("exit %d, sent %q, token requests %q\n%s", code, sent, grants, out)
	}

	auth["oauth2GrantType"] = "authorization_code"
	code, out, sent, grants = runDeviceSecretFixture(t, auth, nil, nil)
	if code != 1 || len(sent) != 0 || len(grants) != 0 || !strings.Contains(out, "needs a browser sign-in") {
		t.Fatalf("exit %d, sent %q, token requests %q\n%s", code, sent, grants, out)
	}
}

func TestRunCLIReportsAnEnvironmentSecretUnlessAScriptSetsIt(t *testing.T) {
	bearer := map[string]any{"type": "bearer", "bearerToken": "{{token}}"}
	withSecret := func(store map[string]any) {
		prod := store["environments"].([]any)[1].(map[string]any)
		prod["values"] = append(prod["values"].([]any), map[string]any{"id": 2, "key": "token", "value": "literal", "enabled": true, "secret": true})
	}
	code, out, sent, _ := runDeviceSecretFixture(t, bearer, withSecret, nil)
	if code != 1 || len(sent) != 0 || !strings.Contains(out, "the bearer token is not in the workspace") {
		t.Fatalf("exit %d, sent %q\n%s", code, sent, out)
	}
	code, out, sent, _ = runDeviceSecretFixture(t, bearer, withSecret, map[string]string{"token": "from-ci"})
	if code != 0 || strings.Join(sent, "|") != "/direct Bearer from-ci" {
		t.Fatalf("exit %d, sent %q\n%s", code, sent, out)
	}
	code, out, sent, _ = runDeviceSecretFixture(t, bearer, func(store map[string]any) {
		withSecret(store)
		store["requests"].([]any)[0].(map[string]any)["preRequestScriptJs"] = `pm.environment.set("token", "from-script")`
	}, nil)
	if code != 0 || strings.Join(sent, "|") != "/direct Bearer from-script" {
		t.Fatalf("exit %d, sent %q\n%s", code, sent, out)
	}
}

func TestDeviceSecretsIgnoreFieldsTheAuthDoesNotUse(t *testing.T) {
	stored := kurloSecretPlaceholder("request.r.auth.x")
	for _, cfg := range []model.AuthConfig{
		{Type: "oauth2", OAuth2GrantType: "client_credentials", OAuth2Password: stored},
		{Type: "oauth2", OAuth2ClientAuth: "private_key_jwt", OAuth2Secret: stored},
		{Type: "oauth1", OAuth1SignatureMethod: "HMAC-SHA1", OAuth1PrivateKey: stored},
		{Type: "jwt", JWTAlgorithm: "RS256", JWTSecret: stored},
		{Type: "none", Token: stored},
	} {
		if err := checkDeviceSecrets(cfg); err != nil {
			t.Errorf("%+v: %v", cfg, err)
		}
	}
}
