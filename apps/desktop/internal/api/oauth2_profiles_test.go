package api

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func profileFixtureStore(apiURL, tokenURL string, profileAuth map[string]any) map[string]any {
	request := func(id string, auth map[string]any) map[string]any {
		return map[string]any{
			"id": id, "name": id, "filesystemName": id, "requestType": "http", "isDraft": false,
			"collectionId": "col", "folderPath": []any{}, "method": "GET", "url": apiURL + "/" + id, "auth": auth,
		}
	}
	environment := func(id string) map[string]any {
		return map[string]any{"id": id, "workspaceId": "ws", "name": id, "filesystemName": id, "values": []any{
			map[string]any{"id": 1, "key": "oauth_url", "value": tokenURL + "/" + id, "enabled": true},
		}}
	}
	return map[string]any{
		"version": 2, "activeWorkspaceId": "ws",
		"workspaces": []any{map[string]any{
			"id": "ws", "name": "Shop", "filesystemName": "Shop",
			"oauth2Profiles": []any{map[string]any{"id": "admin", "name": "Admin", "auth": profileAuth}},
		}},
		"collections": []any{map[string]any{
			"id": "col", "workspaceId": "ws", "name": "Core", "filesystemName": "Core",
			"defaults": map[string]any{"auth": map[string]any{"type": "oauth2", "oauth2ProfileId": "admin"}},
		}},
		"requests": []any{
			request("inherited", map[string]any{"type": "inherit"}),
			request("direct", map[string]any{"type": "oauth2", "oauth2ProfileId": "admin"}),
		},
		"environments": []any{environment("dev"), environment("prod")},
		"oauth2Tokens": map[string]any{"admin": map[string]any{
			"dev":  map[string]any{"accessToken": "dev-token", "refreshToken": "dev-refresh", "expiresAt": 1},
			"prod": map[string]any{"accessToken": "prod-token", "refreshToken": "prod-refresh", "expiresAt": 4102444800000},
		}},
	}
}

func saveProfileFixture(t *testing.T, store map[string]any) string {
	t.Helper()
	useTempConfigDir(t, t.TempDir())
	payload, err := json.Marshal(store)
	if err != nil {
		t.Fatal(err)
	}
	if result := NewApp().SaveRequestStoreWithError(string(payload)); !result.Ok {
		t.Fatalf("save: %s", result.Error)
	}
	return fileWorkspaceStorePath()
}

func workspaceYAML(t *testing.T, root string) string {
	t.Helper()
	var all strings.Builder
	err := filepath.WalkDir(root, func(path string, entry os.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		data, err := os.ReadFile(path)
		all.Write(data)
		return err
	})
	if err != nil {
		t.Fatal(err)
	}
	return all.String()
}

func profileServers(t *testing.T) (api, tokens *httptest.Server, sent *[]string, grants *[]string) {
	t.Helper()
	httpTransports.closeAll()
	t.Cleanup(httpTransports.closeAll)
	sent, grants = &[]string{}, &[]string{}
	api = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		*sent = append(*sent, r.URL.Path+" "+r.Header.Get("Authorization"))
		fmt.Fprint(w, "{}")
	}))
	tokens = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_ = r.ParseForm()
		*grants = append(*grants, r.URL.Path+" "+r.Form.Get("grant_type")+" "+r.Form.Get("refresh_token")+r.Form.Get("username"))
		w.Header().Set("Content-Type", "application/json")
		fmt.Fprintf(w, `{"access_token":"new%s","refresh_token":"rotated","expires_in":3600}`, strings.ReplaceAll(r.URL.Path, "/", "-"))
	}))
	t.Cleanup(api.Close)
	t.Cleanup(tokens.Close)
	return api, tokens, sent, grants
}

func TestOAuth2ProfileKeepsSecretsAndTokensOutOfYAML(t *testing.T) {
	root := saveProfileFixture(t, profileFixtureStore("https://api.test", "https://auth.test", map[string]any{
		"type": "oauth2", "oauth2GrantType": "password", "oauth2TokenURL": "{{oauth_url}}", "oauth2ClientID": "shop",
		"oauth2Username": "{{user}}", "oauth2Password": "literal-password", "oauth2Secret": "{{clientSecret}}", "oauth2Token": "leaked-token",
	}))
	text := workspaceYAML(t, root)
	for _, secret := range []string{"literal-password", "leaked-token", "dev-token", "prod-token", "dev-refresh"} {
		if strings.Contains(text, secret) {
			t.Errorf("workspace YAML contains %q", secret)
		}
	}
	for _, want := range []string{"{{kurloSecret:workspace.ws.oauth2Profile.admin.auth.oauth2Password}}", "{{clientSecret}}", "oauth2ProfileId: admin"} {
		if !strings.Contains(text, want) {
			t.Errorf("workspace YAML misses %q:\n%s", want, text)
		}
	}
	local, err := os.ReadFile(requestStorePath())
	if err != nil || bytes.Contains(local, []byte("dev-token")) {
		t.Fatalf("the local profile is readable: %v", err)
	}

	store, diagnostics, err := loadKurloStoreWithDiagnostics(requestStorePath(), root)
	if err != nil || len(diagnostics) > 0 {
		t.Fatalf("load: %v %v", err, diagnostics)
	}
	auth := nestedMap(workspaceOAuth2Profiles(mapSlice(store["workspaces"])[0])[0], "auth")
	if stringValue(auth, "oauth2Password") != "literal-password" {
		t.Errorf("password = %q", stringValue(auth, "oauth2Password"))
	}
	if token := localOAuth2Tokens(store)["admin"]["dev"]; token.AccessToken != "dev-token" || token.RefreshToken != "dev-refresh" {
		t.Errorf("dev token = %+v", token)
	}
	if missing := missingWorkspaceSecrets(root, map[string]string{}); len(missing) != 1 || !strings.Contains(missing[0].Label, "OAuth 2.0 profile admin") {
		t.Errorf("missing secrets = %+v", missing)
	}
}

func TestOAuth2ProfileTokenDoesNotTouchSharedFiles(t *testing.T) {
	app, _ := appWorkspaceForTest(t)
	store := saveFlowStoreForTest(t)
	workspace := mapSlice(store["workspaces"])[0]
	workspace["oauth2Profiles"] = []any{map[string]any{"id": "admin", "name": "Admin", "auth": map[string]any{"type": "oauth2", "oauth2ClientID": "shop", "oauth2Password": "first"}}}
	secretKey := workspaceProfileSecretKey(stringValue(workspace, "id"), "admin", "oauth2Password")
	saver := newDeltaSaver(t, app)
	saver.full(store, "first")
	store["oauth2Tokens"] = map[string]any{"admin": map[string]any{"dev": map[string]any{"accessToken": "second-token"}}}
	result := saver.save(store, "token")
	if !result.Ok || !result.Delta || len(result.Written) != 0 {
		t.Fatalf("saving a token wrote shared files: %+v", result)
	}
	local, _, err := loadLocalRequestStore(requestStorePath())
	if err != nil || localOAuth2Tokens(local)["admin"]["dev"].AccessToken != "second-token" {
		t.Fatalf("the token was not saved: %v", err)
	}
	nestedMap(workspaceOAuth2Profiles(workspace)[0], "auth")["oauth2Password"] = "second"
	saver.save(store, "password")
	local, _, err = loadLocalRequestStore(requestStorePath())
	if err != nil || stringMap(local["secrets"])[secretKey] != "second" {
		t.Fatalf("the changed profile secret was not saved: %v", err)
	}
}

func TestRunCLIGetsAProfileTokenForItsEnvironment(t *testing.T) {
	api, tokens, sent, grants := profileServers(t)
	root := saveProfileFixture(t, profileFixtureStore(api.URL, tokens.URL, map[string]any{
		"type": "oauth2", "oauth2GrantType": "password", "oauth2TokenURL": "{{oauth_url}}", "oauth2ClientID": "shop", "oauth2Username": "alice",
	}))
	var out bytes.Buffer
	if code := runCLI(cliOptions{workspace: root, env: "prod", reporters: []string{"cli"}, iterations: 1, stdout: &out, stderr: &out}); code != 0 {
		t.Fatalf("exit %d\n%s", code, out.String())
	}
	if len(*grants) != 1 || (*grants)[0] != "/prod password alice" {
		t.Errorf("token requests = %q", *grants)
	}
	if got := strings.Join(*sent, "|"); got != "/inherited Bearer new-prod|/direct Bearer new-prod" {
		t.Errorf("sent = %q", got)
	}
}

func TestMCPUsesTheStoredProfileTokenOfTheEnvironment(t *testing.T) {
	api, tokens, sent, grants := profileServers(t)
	root := saveProfileFixture(t, profileFixtureStore(api.URL, tokens.URL, map[string]any{
		"type": "oauth2", "oauth2GrantType": "authorization_code", "oauth2AuthURL": "https://auth.test/authorize", "oauth2TokenURL": "{{oauth_url}}", "oauth2ClientID": "shop",
	}))
	h := startMCPHarness(t, mcpServerOptions{workspace: root, loadAppSecrets: true})
	for _, environment := range []string{"prod", "dev", "dev"} {
		h.tool("run_request", map[string]any{"request": "inherited", "environment": environment}, nil)
	}
	if got := strings.Join(*sent, "|"); got != "/inherited Bearer prod-token|/inherited Bearer new-dev|/inherited Bearer new-dev" {
		t.Errorf("sent = %q", got)
	}
	if got := strings.Join(*grants, "|"); got != "/dev refresh_token dev-refresh" {
		t.Errorf("token requests = %q", got)
	}
}

func TestDeletedOAuth2ProfileStopsTheRequest(t *testing.T) {
	api, tokens, sent, _ := profileServers(t)
	store := profileFixtureStore(api.URL, tokens.URL, map[string]any{"type": "oauth2"})
	delete(mapSlice(store["workspaces"])[0], "oauth2Profiles")
	root := saveProfileFixture(t, store)
	var out bytes.Buffer
	if code := runCLI(cliOptions{workspace: root, reporters: []string{"cli"}, iterations: 1, stdout: &out, stderr: &out}); code == 0 || !strings.Contains(out.String(), `profile "admin" does not exist`) {
		t.Errorf("exit %d\n%s", code, out.String())
	}
	response := NewApp().SendRequest(model.HttpRequest{Method: "GET", URL: api.URL, Auth: model.AuthConfig{Type: "oauth2", OAuth2ProfileID: "admin"}})
	if !strings.Contains(response.Error, "does not exist") || len(*sent) != 0 {
		t.Errorf("error = %q, sent = %q", response.Error, *sent)
	}
}
