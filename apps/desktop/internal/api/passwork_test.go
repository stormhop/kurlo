package api

import (
	"bytes"
	"context"
	"crypto/x509"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"slices"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
	secretmgr "github.com/stormhop/kurlo/apps/desktop/internal/secrets"
)

const (
	passworkDeviceToken = "pw-device-token-08972"
	passworkDeviceKey   = "pw-device-key-74212"
	passworkCIToken     = "pw-ci-token-03841"
	passworkValue       = "pw-linked+value-85291"
	passworkNeighbor    = "pw-neighbor-61924"
	passworkItem        = "6941ab2ec4a8f52b8d210a73"
	passworkWorkspace   = "ws-demo"
)

func passworkConfig(address, method string) map[string]any {
	return map[string]any{"id": "payments", "type": "passwork", "address": address, "auth": map[string]any{"method": method}}
}

func requirePassworkAction(t *testing.T, result SecretActionResult) {
	t.Helper()
	if !result.Ok {
		t.Fatal(result.Error)
	}
}

func assertPassworkMasked(t *testing.T, value any) {
	t.Helper()
	text := responseText(t, value)
	for _, secret := range []string{passworkDeviceToken, passworkDeviceRefresh, passworkDeviceKey, passworkCIToken, passworkValue, passworkNeighbor, url.QueryEscape(passworkValue), base64.StdEncoding.EncodeToString([]byte("svc:" + passworkValue))} {
		if strings.Contains(text, secret) {
			t.Fatal("a Passwork credential or field was exposed")
		}
	}
}

type passworkFixture struct {
	app               *App
	root, dir, target string
	sends             atomic.Int32
	token             atomic.Value
	wire              atomic.Value
}

func newPassworkFixture(t *testing.T, address, method string) *passworkFixture {
	t.Helper()
	f := &passworkFixture{app: NewApp()}
	target := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		f.sends.Add(1)
		token := r.URL.Query().Get("token")
		if token != "" {
			f.token.Store(token)
		}
		if r.Header.Get("X-Master-Key-Hash") != "" || strings.Contains(r.Header.Get("Authorization"), passworkDeviceToken) || strings.Contains(r.Header.Get("Authorization"), passworkCIToken) {
			t.Error("Passwork authorization reached the target")
		}
		w.Header().Set("Content-Type", "application/json")
		w.Header().Set("X-Echo", token)
		http.SetCookie(w, &http.Cookie{Name: "echo", Value: token})
		if r.URL.Path == "/fail" {
			w.WriteHeader(http.StatusBadRequest)
		}
		body, _ := io.ReadAll(r.Body)
		echo := map[string]string{
			"echo": token, "url": r.URL.RequestURI(), "authorization": r.Header.Get("Authorization"),
			"header": r.Header.Get("X-Key"), "body": string(body), "apiKey": r.Header.Get("X-Api-Key"),
		}
		f.wire.Store(echo)
		_ = json.NewEncoder(w).Encode(echo)
	}))
	t.Cleanup(target.Close)
	f.target = target.URL
	f.root, _ = writeCLILoadFixture(t, target.URL)
	linkCLIWorkspace(t, f.root, target.URL)
	f.dir = filepath.Join(f.root, fileStoreWorkspacesDir, "Demo")
	f.editEnvironment(t, func(env map[string]any) {
		for _, row := range mapSlice(env["values"]) {
			ref := nestedMap(row, "secretRef")
			if len(ref) > 0 {
				ref["provider"], ref["path"], ref["field"] = "payments", passworkItem, "password"
				if row["key"] == "unusedLink" {
					ref["path"] = "missing"
				}
			}
		}
	})
	old := linkedSecrets
	statePath := filepath.Join(t.TempDir(), secretProviderStateFile)
	linkedSecrets = newLinkedSecretService(func() string { return f.root }, func() string { return statePath }, secretmgr.SystemEnvironment())
	t.Cleanup(func() { linkedSecrets = old })
	requirePassworkAction(t, f.app.SaveSecretProvider(passworkWorkspace, passworkConfig(address, method)))
	return f
}

func (f *passworkFixture) editEnvironment(t *testing.T, edit func(map[string]any)) {
	t.Helper()
	path := filepath.Join(f.dir, fileStoreEnvironmentsDir, "Local.yml")
	var doc filesystemEnvironmentFile
	if err := readYAMLFile(path, &doc); err != nil {
		t.Fatal(err)
	}
	edit(doc.Environment.(map[string]any))
	if err := writeYAMLFile(path, doc); err != nil {
		t.Fatal(err)
	}
}

func (f *passworkFixture) externalProvider(t *testing.T, provider map[string]any) {
	t.Helper()
	path := filepath.Join(f.dir, fileStoreRootFileName)
	var doc filesystemWorkspaceFile
	if err := readYAMLFile(path, &doc); err != nil {
		t.Fatal(err)
	}
	for i, old := range doc.SecretProviders {
		if old["id"] == "payments" {
			doc.SecretProviders[i] = provider
		}
	}
	if err := writeYAMLFile(path, doc); err != nil {
		t.Fatal(err)
	}
}

func (f *passworkFixture) setPair(t *testing.T) {
	t.Helper()
	requirePassworkAction(t, f.app.SetSecretProviderCredential(passworkWorkspace, "payments", "passworkToken", passworkDeviceToken))
	requirePassworkAction(t, f.app.SetSecretProviderCredential(passworkWorkspace, "payments", "passworkMasterKey", passworkDeviceKey))
}

func (f *passworkFixture) provider(t *testing.T) SecretProviderView {
	t.Helper()
	list := f.app.ListSecretProviders(passworkWorkspace)
	assertPassworkMasked(t, list)
	for _, view := range list.Providers {
		if view.ID == "payments" {
			return view
		}
	}
	t.Fatal("Passwork provider not found")
	return SecretProviderView{}
}

func TestPassworkPersistenceAndCredentialBinding(t *testing.T) {
	const address = "https://pw.example.test"
	f := newPassworkFixture(t, "https://PW.example.test:443/", "token-master-key")
	f.setPair(t)
	state, err := os.ReadFile(linkedSecrets.statePath())
	if err != nil || !isEncryptedRequestStore(state) {
		t.Fatalf("encrypted device store: %v", err)
	}
	assertPassworkMasked(t, string(state))
	local := filepath.Join(t.TempDir(), "requests.json")
	loaded, err := loadKurloStorePayload(local, f.root)
	if err != nil {
		t.Fatal(err)
	}
	assertPassworkMasked(t, loaded)
	if err := saveKurloStorePayload(local, f.root, loaded); err != nil {
		t.Fatal(err)
	}
	linkedSecrets.resetForTests()
	requirePassworkAction(t, f.app.SaveSecretProvider(passworkWorkspace, map[string]any{"id": "local", "type": "env"}))
	assertPassworkMasked(t, readAllText(t, f.root))
	want := []string{"passworkMasterKey", "passworkToken"}
	view := f.provider(t)
	if !view.Trusted || !view.Valid || !slices.Equal(view.SavedCredentials, want) || len(view.UsedBy) != 2 || view.Config["address"] != address || nestedMap(view.Config, "auth")["method"] != "token-master-key" {
		t.Fatalf("lost connection or links after reload: %+v", view)
	}
	config := passworkConfig(address, "token-master-key")
	config["name"], config["cacheTtl"], config["timeout"] = "New name", "30s", "3s"
	requirePassworkAction(t, f.app.SaveSecretProvider(passworkWorkspace, config))
	if !slices.Equal(f.provider(t).SavedCredentials, want) {
		t.Fatal("cosmetic or timing changes dropped credentials")
	}
	for _, change := range []map[string]any{
		passworkConfig("https://other.example.test", "token-master-key"),
		passworkConfig("https://pw.example.test:8443", "token-master-key"),
		passworkConfig(address, "token"),
		{"id": "payments", "type": "env"},
	} {
		previous := linkedSecrets.Credentials(passworkWorkspace, "payments")
		f.externalProvider(t, change)
		if current := f.provider(t); current.Trusted || !current.TrustChanged || len(current.SavedCredentials) != 0 {
			t.Fatalf("changed destination retained trust or credentials: %+v", current)
		}
		requirePassworkAction(t, f.app.TrustSecretProvider(passworkWorkspace, "payments"))
		for _, name := range want {
			if value, ok := linkedSecrets.Credentials(passworkWorkspace, "payments")(name); ok || value != "" {
				t.Fatal("trusting a different destination exposed old credentials")
			}
		}
		if change["type"] == "passwork" {
			if status := f.app.TestSecretProvider(passworkWorkspace, "payments"); status.Kind != "not_authenticated" {
				t.Fatalf("Check after moving: %+v", status)
			}
			requirePassworkAction(t, f.app.SetSecretProviderCredential(passworkWorkspace, "payments", "passworkToken", passworkCIToken))
			if value, ok := previous("passworkToken"); ok || value != "" {
				t.Fatal("a provider for the old destination obtained the new token")
			}
			if !slices.Equal(f.provider(t).SavedCredentials, []string{"passworkToken"}) {
				t.Fatal("an old master key was paired with a new token")
			}
		} else if f.app.SetSecretProviderCredential(passworkWorkspace, "payments", "passworkToken", passworkCIToken).Ok {
			t.Fatal("saved Passwork credentials for Env")
		}
		requirePassworkAction(t, f.app.SaveSecretProvider(passworkWorkspace, config))
		if len(f.provider(t).SavedCredentials) != 0 {
			t.Fatal("saving the original destination restored stale credentials")
		}
		f.setPair(t)
		requirePassworkAction(t, f.app.SaveSecretProvider(passworkWorkspace, change))
		requirePassworkAction(t, f.app.SaveSecretProvider(passworkWorkspace, config))
		if len(f.provider(t).SavedCredentials) != 0 {
			t.Fatal("changing the destination in the app left stale credentials")
		}
		f.setPair(t)
	}
}

func TestPassworkInvalidWorkspaceCannotSupplyCredentials(t *testing.T) {
	f := newPassworkFixture(t, "https://pw.test", "token-master-key")
	for name, label := range map[string]string{"passworkToken": "The access token", "passworkRefreshToken": "The refresh token", "passworkMasterKey": "The master key"} {
		if result := f.app.SetSecretProviderCredential(passworkWorkspace, "payments", name, "invalid value"); result.Ok || !strings.HasPrefix(result.Error, label) {
			t.Fatalf("unexpected %s validation: %+v", name, result)
		}
	}
	f.setPair(t)
	credentials := linkedSecrets.Credentials(passworkWorkspace, "payments")
	for name, value := range map[string]any{
		"token": passworkDeviceToken, "masterKey": passworkDeviceKey, "command": []any{passworkValue},
		"refreshToken": passworkDeviceRefresh, "passworkRefreshToken": passworkDeviceRefresh,
		"skipTlsVerify": true, "binary": passworkNeighbor, "extra": map[string]any{"value": passworkValue},
		"auth": map[string]any{"method": passworkNeighbor, "token": passworkDeviceToken},
	} {
		bad := passworkConfig("https://pw.test", "token-master-key")
		bad[name] = value
		f.externalProvider(t, bad)
		view := f.provider(t)
		if view.Valid || view.Trusted || view.Problem == "" || len(view.SavedCredentials) != 0 {
			t.Fatalf("invalid field %s was accepted", name)
		}
		assertPassworkMasked(t, secretProviderDiagnostics(f.root, f.dir, passworkWorkspace, []map[string]any{bad}, nil))
		if token, ok := credentials("passworkToken"); ok || token != "" || f.app.SetSecretProviderCredential(passworkWorkspace, "payments", "passworkToken", passworkCIToken).Ok {
			t.Fatal("invalid configuration allowed reading or saving a token")
		}
		if result := f.app.ExportSecretProviderEnv(passworkWorkspace, "payments"); result.Ok || result.Error == "" {
			t.Fatal("invalid provider exported credentials")
		} else {
			assertPassworkMasked(t, result)
		}
	}
	f.externalProvider(t, passworkConfig("https://pw.test", "token-master-key"))
	path := filepath.Join(f.dir, fileStoreRootFileName)
	var doc filesystemWorkspaceFile
	if err := readYAMLFile(path, &doc); err != nil {
		t.Fatal(err)
	}
	doc.Workspace.(map[string]any)["id"] = "replacement"
	if err := writeYAMLFile(path, doc); err != nil {
		t.Fatal(err)
	}
	if value, ok := credentials("passworkToken"); ok || value != "" {
		t.Fatal("a different workspace at the old path obtained the token")
	}
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	if value, ok := credentials("passworkMasterKey"); ok || value != "" || len(linkedSecrets.savedCredentialNames(passworkWorkspace, "payments")) != 0 {
		t.Fatal("removed workspace still provided a master key")
	}
	if f.app.SetSecretProviderCredential(passworkWorkspace, "payments", "passworkToken", passworkDeviceToken).Ok {
		t.Fatal("saved a credential without a workspace")
	}
}

func TestPassworkProviderAndWorkspaceIsolation(t *testing.T) {
	f := newPassworkFixture(t, "https://pw.test", "token")
	other := filepath.Join(f.root, fileStoreWorkspacesDir, "Other")
	if err := os.MkdirAll(other, 0700); err != nil {
		t.Fatal(err)
	}
	if err := writeYAMLFile(filepath.Join(other, fileStoreRootFileName), filesystemWorkspaceFile{
		Version: 1, Workspace: map[string]any{"id": "other", "name": "Other", "filesystemName": "Other"},
	}); err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"payments", "second"} {
		for _, workspace := range []string{passworkWorkspace, "other"} {
			config := passworkConfig("https://pw.test", "token")
			config["id"] = id
			requirePassworkAction(t, f.app.SaveSecretProvider(workspace, config))
			requirePassworkAction(t, f.app.SetSecretProviderCredential(workspace, id, "passworkToken", workspace+"-"+id))
		}
	}
	requirePassworkAction(t, f.app.DeleteSecretProvider(passworkWorkspace, "payments"))
	linkedSecrets.resetForTests()
	requirePassworkAction(t, f.app.SaveSecretProvider(passworkWorkspace, passworkConfig("https://pw.test", "token")))
	for _, id := range []string{"payments", "second"} {
		for _, workspace := range []string{passworkWorkspace, "other"} {
			value, ok := linkedSecrets.Credentials(workspace, id)("passworkToken")
			if workspace == passworkWorkspace && id == "payments" {
				if ok || value != "" || linkedSecrets.state.CredentialBindings[providerStateKey(workspace, id)] != "" {
					t.Fatal("recreated provider retained deleted credentials")
				}
			} else if !ok || value != workspace+"-"+id {
				t.Fatal("deletion changed another account")
			}
		}
	}
}

func TestPassworkDeviceWriteRollback(t *testing.T) {
	f := newPassworkFixture(t, "https://pw.test", "token-master-key")
	f.setPair(t)
	requirePassworkAction(t, f.app.RevokeSecretProviderTrust(passworkWorkspace, "ci-env"))
	key := providerStateKey(passworkWorkspace, "payments")
	item := secretmgr.Import{Provider: "ci-env", Path: "data"}
	if _, err := linkedSecrets.rememberImportKeys(passworkWorkspace, item, []string{"name"}, time.Now()); err != nil {
		t.Fatal(err)
	}
	path := linkedSecrets.statePath()
	before := responseText(t, linkedSecrets.state)
	for _, failure := range []string{"disk", "keychain"} {
		t.Run(failure, func(t *testing.T) {
			if failure == "disk" {
				old := linkedSecrets.statePath
				t.Cleanup(func() { linkedSecrets.statePath = old })
				linkedSecrets.statePath = func() string { return filepath.Join(path, "blocked") }
			} else {
				old := defaultRequestStoreCodec.provideKey
				t.Cleanup(func() { defaultRequestStoreCodec.provideKey = old })
				defaultRequestStoreCodec.provideKey = func() ([]byte, error) { return nil, errors.New("keychain unavailable") }
			}
			for name, change := range map[string]func() error{
				"trust":  func() error { return linkedSecrets.trust(passworkWorkspace, "ci-env") },
				"revoke": func() error { return linkedSecrets.revokeTrust(passworkWorkspace, "payments") },
				"token": func() error {
					return linkedSecrets.setCredential(passworkWorkspace, "payments", "passworkToken", passworkCIToken)
				},
				"master": func() error {
					return linkedSecrets.setCredential(passworkWorkspace, "payments", "passworkMasterKey", "")
				},
				"forget": func() error { return linkedSecrets.forgetCredentials(passworkWorkspace, "payments") },
				"update": func() error {
					return linkedSecrets.updateState(func(state *secretProviderDeviceState) {
						delete(state.CredentialBindings, key)
						state.ImportKeys[importKeysetKey(passworkWorkspace, item)].Keys[0] = "changed"
					})
				},
				"keys": func() error {
					_, err := linkedSecrets.rememberImportKeys(passworkWorkspace, item, []string{"other"}, time.Now())
					return err
				},
			} {
				if err := change(); err == nil || responseText(t, linkedSecrets.state) != before {
					t.Fatalf("%s left a partial update or reported success", name)
				}
			}
			f.externalProvider(t, passworkConfig("https://moved.test", "token-master-key"))
			if err := linkedSecrets.setCredential(passworkWorkspace, "payments", "passworkToken", passworkCIToken); err == nil || responseText(t, linkedSecrets.state) != before {
				t.Fatal("failed rebinding modified the original pair")
			}
			if err := linkedSecrets.trust(passworkWorkspace, "payments"); err == nil || f.provider(t).Trusted || len(f.provider(t).SavedCredentials) != 0 {
				t.Fatal("failed save made the new destination appear connected")
			}
			f.externalProvider(t, passworkConfig("https://pw.test", "token-master-key"))
			if view := f.provider(t); !view.Trusted || len(view.SavedCredentials) != 2 {
				t.Fatal("the previous trusted destination lost its credentials")
			}
		})
	}
	linkedSecrets.resetForTests()
	if !f.provider(t).Trusted || responseText(t, linkedSecrets.state) != before {
		t.Fatal("failed writes changed the saved state")
	}
}

func TestPassworkIncompleteDeviceState(t *testing.T) {
	f := newPassworkFixture(t, "https://pw.test", "token-master-key")
	key := providerStateKey(passworkWorkspace, "payments")
	if err := linkedSecrets.updateState(func(state *secretProviderDeviceState) {
		state.Credentials[key] = map[string]string{"passworkToken": passworkDeviceToken, "passworkMasterKey": passworkDeviceKey}
	}); err != nil {
		t.Fatal(err)
	}
	linkedSecrets.resetForTests()
	if len(f.provider(t).SavedCredentials) != 0 || f.app.TestSecretProvider(passworkWorkspace, "payments").Kind != "not_authenticated" {
		t.Fatal("unbound credentials appeared connected")
	}
	requirePassworkAction(t, f.app.SetSecretProviderCredential(passworkWorkspace, "payments", "passworkMasterKey", passworkDeviceKey))
	if !slices.Equal(f.provider(t).SavedCredentials, []string{"passworkMasterKey"}) {
		t.Fatal("a new master key reused an unbound token")
	}
	path := linkedSecrets.statePath()
	if err := os.WriteFile(path, []byte("{"), 0600); err != nil {
		t.Fatal(err)
	}
	linkedSecrets.resetForTests()
	if view := f.provider(t); view.Trusted || len(view.SavedCredentials) != 0 || f.app.TestSecretProvider(passworkWorkspace, "payments").Kind != "untrusted" {
		t.Fatal("a corrupt store left a provider connected")
	}
	requirePassworkAction(t, f.app.TrustSecretProvider(passworkWorkspace, "payments"))
	backups, err := filepath.Glob(path + ".recovery-*.bak")
	if err != nil || len(backups) != 1 || f.app.TestSecretProvider(passworkWorkspace, "payments").Kind != "not_authenticated" {
		t.Fatal("corrupt store was not backed up before recovery")
	}
	assertPassworkMasked(t, readAllText(t, filepath.Dir(path)))
}

func (f *passworkFixture) request(field string) model.HttpRequest {
	marker := secretmgr.Marker(secretmgr.Ref{Provider: "payments", Path: passworkItem, Field: field})
	broken := secretmgr.Marker(secretmgr.Ref{Provider: "payments", Path: "missing", Field: "password"})
	return model.HttpRequest{
		WorkspaceID: passworkWorkspace, RequestID: "req-ok", Method: "POST", URL: f.target + "/ok?token=" + marker, TimeoutMs: 5000,
		Auth:     model.AuthConfig{Type: "bearer", Token: "{{apiToken}}"},
		BodyType: "text", Body: "{{vault:apiToken}}", ResolveTemplates: true, ScriptTimeoutMs: 5000,
		TemplateValues:    map[string]string{"apiToken": marker, "unusedLink": broken},
		ScriptEnvironment: map[string]string{"apiToken": marker, "unusedLink": broken},
		Headers:           []model.KeyValue{{Key: "X-Key", Value: "{{apiToken}}", Enabled: true}},
	}
}

type passworkServer struct {
	address string
	reads   atomic.Int32
	token   atomic.Value
	slow    atomic.Bool
}

func (pw *passworkServer) serve(w http.ResponseWriter, r *http.Request) {
	pw.reads.Add(1)
	token := strings.TrimPrefix(r.Header.Get("Authorization"), "Bearer ")
	pw.token.Store(token)
	if token != passworkCIToken && token != passworkDeviceToken {
		http.Error(w, "access denied", http.StatusUnauthorized)
		return
	}
	if pw.slow.Load() {
		select {
		case <-r.Context().Done():
			return
		case <-time.After(3 * time.Second):
		}
	}
	w.Header().Set("Content-Type", "application/json")
	switch r.URL.Path {
	case "/api/v1/users/info":
		io.WriteString(w, `{"id":"test-user"}`)
	case "/api/v1/items/" + passworkItem:
		_ = json.NewEncoder(w).Encode(map[string]any{"id": passworkItem, "login": passworkNeighbor, "passwordEncrypted": base64.StdEncoding.EncodeToString([]byte(passworkValue))})
	default:
		http.Error(w, passworkNeighbor, http.StatusNotFound)
	}
}

func TestPassworkIntegration(t *testing.T) {
	if os.Getenv("KURLO_TEST_PASSWORK_TLS") != "1" {
		cmd := exec.Command(os.Args[0], "-test.run=^TestPassworkIntegration$", "-test.v")
		if testing.Short() {
			cmd.Args = append(cmd.Args, "-test.short")
		}
		cmd.Env = append(os.Environ(), "KURLO_TEST_PASSWORK_TLS=1", "GODEBUG=x509usefallbackroots=1")
		out, err := cmd.CombinedOutput()
		if err != nil {
			t.Fatalf("isolated TLS tests: %v\n%s", err, out)
		}
		t.Logf("%s", out)
		return
	}
	pw := &passworkServer{}
	serverA := httptest.NewTLSServer(http.HandlerFunc(pw.serve))
	t.Cleanup(serverA.Close)
	pw.address = serverA.URL
	roots := x509.NewCertPool()
	roots.AddCert(serverA.Certificate())
	x509.SetFallbackRoots(roots)
	t.Setenv("PASSWORK_HOST", pw.address+"/")
	t.Setenv("PASSWORK_TOKEN", passworkCIToken)
	t.Setenv("PASSWORK_MASTER_KEY", "")
	for _, test := range []struct {
		name string
		run  func(*testing.T, *passworkFixture, *passworkServer)
	}{
		{"trust", testPassworkTrust},
		{"renewal", testPassworkRenewal},
		{"config-binding", testPassworkConfigBinding},
		{"imports", testPassworkImports},
		{"send", testPassworkSend},
		{"runner", testPassworkRunner},
		{"cli", testPassworkCLI},
		{"overrides", testPassworkOverrides},
		{"mcp", testPassworkMCP},
		{"exports", testPassworkExports},
		{"k6", testPassworkK6},
		{"legacy", testPassworkLegacyWorkspace},
	} {
		t.Run(test.name, func(t *testing.T) {
			pw.reads.Store(0)
			f := newPassworkFixture(t, pw.address, "token")
			requirePassworkAction(t, f.app.SetSecretProviderCredential(passworkWorkspace, "payments", "passworkToken", passworkDeviceToken))
			test.run(t, f, pw)
		})
	}
}

type passworkRebindingSource struct {
	*linkedSecretService
	afterTrust func()
}

func (s passworkRebindingSource) Trusted(workspaceID string, config secretmgr.ProviderConfig) bool {
	if !s.linkedSecretService.Trusted(workspaceID, config) {
		return false
	}
	s.afterTrust()
	return true
}

func testPassworkConfigBinding(t *testing.T, f *passworkFixture, a *passworkServer) {
	b := &passworkServer{}
	serverB := httptest.NewTLSServer(http.HandlerFunc(b.serve))
	t.Cleanup(serverB.Close)
	source := passworkRebindingSource{
		linkedSecretService: linkedSecrets,
		afterTrust: func() {
			requirePassworkAction(t, f.app.SaveSecretProvider(passworkWorkspace, passworkConfig(serverB.URL, "token")))
			requirePassworkAction(t, f.app.SetSecretProviderCredential(passworkWorkspace, "payments", "passworkToken", passworkCIToken))
		},
	}
	manager := secretmgr.NewManager(source, secretmgr.SystemEnvironment())
	_, err := manager.Check(t.Context(), passworkWorkspace, "payments")
	if secretmgr.KindOf(err) != secretmgr.KindNotAuthenticated || a.reads.Load() != 0 || b.reads.Load() != 0 {
		t.Fatalf("stale Passwork lookup: %v, requests to A: %d, B: %d", err, a.reads.Load(), b.reads.Load())
	}
	if !f.app.TestSecretProvider(passworkWorkspace, "payments").Ok || b.token.Load() != passworkCIToken || a.reads.Load() != 0 {
		t.Fatal("expected only server B to receive the updated device token")
	}
}

func testPassworkLegacyWorkspace(t *testing.T, f *passworkFixture, pw *passworkServer) {
	requirePassworkAction(t, f.app.DeleteSecretProvider(passworkWorkspace, "payments"))
	linkCLIWorkspace(t, f.root, f.target)
	linkedSecrets.resetForTests()
	t.Setenv("KURLO_TEST_API_TOKEN", "original-env-value")
	if list := f.app.ListSecretProviders(passworkWorkspace); len(list.Providers) != 1 || !list.Providers[0].Valid || list.Providers[0].Type != "env" {
		t.Fatalf("existing workspace changed: %+v", list)
	}
	runPassworkCLI(t, f.root, 0)
	if f.token.Load() != "original-env-value" || pw.reads.Load() != 0 {
		t.Fatal("a workspace with only Env depended on Passwork")
	}
}

func testPassworkTrust(t *testing.T, f *passworkFixture, pw *passworkServer) {
	input := SecretRefInput{Provider: "payments", Path: passworkItem, Field: "password"}
	for _, bad := range []SecretRefInput{
		{Provider: "payments", Path: passworkItem},
		{Provider: "payments", Path: "/invalid", Field: "password"},
		{Provider: "payments", Path: passworkItem + " ", Field: "password"},
		{Provider: "payments", Path: passworkItem, Field: "password", Version: "2"},
	} {
		if result := f.app.TestSecretRef(passworkWorkspace, bad); result.Kind != "invalid_ref" || result.Ok {
			t.Fatalf("Test accepted invalid reference: %+v", result)
		}
		if result := f.app.RevealSecretRef(passworkWorkspace, bad); result.Kind != "invalid_ref" || result.Value != "" {
			t.Fatal("Reveal accepted invalid reference")
		}
	}
	if pw.reads.Load() != 0 {
		t.Fatal("invalid links triggered network requests")
	}
	if !f.app.TestSecretProvider(passworkWorkspace, "payments").Ok || pw.token.Load() != passworkDeviceToken {
		t.Fatal("desktop Check did not use the device token")
	}
	result := f.app.TestSecretRef(passworkWorkspace, input)
	if !result.Ok || result.Length != len(passworkValue) || !slices.Equal(result.Fields, []string{"login", "password"}) {
		t.Fatalf("Test failed: %+v", result)
	}
	assertPassworkMasked(t, result)
	if reveal := f.app.RevealSecretRef(passworkWorkspace, input); reveal.Value != passworkValue || pw.reads.Load() != 2 {
		t.Fatalf("Reveal failed: %s", reveal.Message)
	}
	requirePassworkAction(t, f.app.RevokeSecretProviderTrust(passworkWorkspace, "payments"))
	if linkedSecrets.manager.CachedCount() != 0 || f.app.RevealSecretRef(passworkWorkspace, input).Kind != "untrusted" {
		t.Fatal("revocation retained a warm cache entry")
	}
	linkedSecrets.resetForTests()
	req := f.request("password")
	if view := f.provider(t); view.Trusted || len(view.SavedCredentials) != 1 || len(view.UsedBy) != 2 {
		t.Fatal("revocation changed saved links or credentials")
	}
	if f.app.TestSecretProvider(passworkWorkspace, "payments").Kind != "untrusted" || f.app.TestSecretRef(passworkWorkspace, input).Kind != "untrusted" || f.app.RevealSecretRef(passworkWorkspace, input).Kind != "untrusted" {
		t.Fatal("untrusted provider allowed Check, Test or Reveal")
	}
	if resp := f.app.SendRequest(req); len(resp.LinkedSecretFailures) != 1 || resp.LinkedSecretFailures[0].Kind != "untrusted" {
		t.Fatal("an untrusted reference passed Send")
	}
	if checks := f.app.PreflightCollectionRunner(passworkWorkspace, []RunnerSecretCheck{{RequestID: "one", HTTP: &req}}); len(checks[0].Failures) != 1 || checks[0].Failures[0].Kind != "untrusted" {
		t.Fatal("an untrusted reference passed Runner")
	}
	mcp := newMCPServer(mcpServerOptions{workspace: f.root, loadAppSecrets: true}, io.Discard)
	if _, err := mcp.toolRunRequest(t.Context(), json.RawMessage(`{"request":"Smoke/Ok","environment":"Local"}`)); err == nil || !strings.Contains(err.Error(), "not trusted") {
		t.Fatalf("MCP trust error: %v", err)
	}
	if pw.reads.Load() != 2 || f.sends.Load() != 0 {
		t.Fatal("untrusted operations reached the network")
	}
	requirePassworkAction(t, f.app.TrustSecretProvider(passworkWorkspace, "payments"))
	if !f.app.TestSecretRef(passworkWorkspace, input).Ok || pw.reads.Load() != 3 {
		t.Fatal("retrust failed to fetch with the saved credential")
	}
	requirePassworkAction(t, f.app.ForgetSecretProviderCredentials(passworkWorkspace, "payments"))
	if f.app.TestSecretRef(passworkWorkspace, input).Kind != "not_authenticated" || len(f.provider(t).SavedCredentials) != 0 || pw.reads.Load() != 3 {
		t.Fatal("Forget allowed a cache hit or ambient CLI credentials")
	}
}

func testPassworkImports(t *testing.T, f *passworkFixture, pw *passworkServer) {
	for _, keys := range [][]string{nil, {"login"}} {
		raw := map[string]any{"provider": "payments", "path": passworkItem}
		if keys != nil {
			raw["keys"] = []any{"login"}
		}
		f.editEnvironment(t, func(env map[string]any) { env["secretSources"] = []any{raw} })
		_, _, _, _, _, diagnostics, err := loadFilesystemWorkspaceStoreWithDiagnostics(f.root, nil)
		if err != nil || !strings.Contains(responseText(t, diagnostics), "does not support secretSources") {
			t.Fatalf("missing Passwork source diagnostic: %v, %v", diagnostics, err)
		}
		item := secretmgr.Import{Provider: "payments", Path: passworkItem, Keys: keys}
		failures, err := linkedSecrets.authorize(passworkWorkspace, []secretmgr.Ref{item.Ref("login"), item.Ref("password")})
		if err != nil || len(failures) != 1 || failures[0].Ref.Field != "login" || secretmgr.KindOf(failures[0].Err) != secretmgr.KindInvalidRef {
			t.Fatalf("import altered explicit authorization: %v, %v", failures, err)
		}
		if _, err := linkedSecrets.importFields(context.Background(), passworkWorkspace, item); secretmgr.KindOf(err) != secretmgr.KindInvalidRef {
			t.Fatalf("import fields: %v", err)
		}
		if result := f.app.LoadSecretImportKeys(passworkWorkspace, SecretImportInput{Provider: "payments", Path: passworkItem}); result.Ok || result.Kind != "invalid_ref" || len(result.Keys) != 0 {
			t.Fatalf("Load keys: %+v", result)
		}
		for _, linked := range []*cliLinkedSecrets{newCLILinkedSecrets(f.root, 0, false), newAppLinkedSecrets(passworkWorkspace)} {
			if _, err := linked.expandImports(passworkWorkspace, []secretmgr.Import{item}, nil, nil); secretmgr.KindOf(err) != secretmgr.KindInvalidRef || !strings.Contains(err.Error(), "Passwork") {
				t.Fatalf("expanded unsupported source: %v", err)
			}
		}
	}
	if pw.reads.Load() != 0 || len(f.app.ListSecretImportKeys(passworkWorkspace)) != 0 {
		t.Fatal("an unsupported import was fetched or cached")
	}
}

func runPassworkCLI(t *testing.T, root string, want int, args ...string) string {
	t.Helper()
	var output bytes.Buffer
	opts, err := parseCLIArgs(append([]string{root, "--env", "Local"}, args...), &output, &output)
	if err != nil {
		t.Fatal(err)
	}
	if code := runCLI(opts); code != want {
		t.Fatalf("kurlo run returned %d, want %d: %s", code, want, output.String())
	}
	assertPassworkMasked(t, output.String())
	return output.String()
}

func testPassworkSend(t *testing.T, f *passworkFixture, pw *passworkServer) {
	req := f.request("password")
	req.PreRequestScript = `const a = pm.environment.get("apiToken")
const b = await pm.vault.get("apiToken")
pm.test("explicit reads", () => pm.expect(b).to.equal(a))
pm.test("unrequested row stays hidden", () => {
    const hidden = pm.environment.get("unused" + "Link")
    pm.expect(hidden).to.include("kurloRef")
    const all = typeof pm.environment.toObject === "function" ? pm.environment.toObject() : { ...pm.environment }
    pm.expect(all.unusedLink === undefined || all.unusedLink === hidden).to.equal(true)
})
pm.environment.set("copied", "copy=" + b)
console.log("api=" + a)`
	req.TestScript = `const echo = pm.response.json().echo
pm.test("echo " + echo, () => { throw new Error("failed " + echo) })`
	resp := f.app.SendRequest(req)
	if resp.Error != "" || resp.StatusCode != 200 || f.token.Load() != passworkValue || pw.token.Load() != passworkDeviceToken || pw.reads.Load() != 1 {
		t.Fatalf("Send failed or fetched an unused link: %d %s", resp.StatusCode, resp.Error)
	}
	wire := f.wire.Load().(map[string]string)
	if wire["authorization"] != "Bearer "+passworkValue || wire["body"] != passworkValue || wire["header"] != passworkValue || !strings.Contains(wire["url"], "token="+url.QueryEscape(passworkValue)) || secretmgr.ContainsMarker(responseText(t, wire)) {
		t.Fatal("wire data did not contain exactly the linked field")
	}
	assertPassworkMasked(t, resp)
	if headerLookup(resp.Headers, "X-Echo") != "[secret]" || !strings.Contains(headerLookup(resp.Headers, "Set-Cookie"), "echo=[secret]") || !strings.Contains(resp.Body, "Bearer [secret]") {
		t.Fatal("echoed response, header or cookie was not masked")
	}
	pre := resp.PreRequestResult
	if pre.Error != "" || len(pre.Tests) != 2 || !pre.Tests[0].Passed || !pre.Tests[1].Passed || !strings.Contains(strings.Join(pre.Logs, " "), "api=[secret]") || resp.EnvironmentUpdates["copied"] != "copy=[secret]" {
		t.Fatalf("unexpected script access or masking: %+v, %v", pre, resp.EnvironmentUpdates)
	}
	if len(resp.TestResult.Tests) != 1 || resp.TestResult.Tests[0].Name != "echo [secret]" || !strings.Contains(resp.TestResult.Tests[0].Error, "failed [secret]") {
		t.Fatalf("script test failure was not masked: %+v", resp.TestResult)
	}
	history := withHistoryStore(t)
	if stored := history.SaveHistoryResponse("passwork", responseText(t, resp)); !stored.Stored {
		t.Fatal(stored.Error)
	}
	saved := history.LoadHistoryResponse("passwork")
	if !saved.Stored || !strings.Contains(saved.Payload, "[secret]") {
		t.Fatal("masked history response did not round trip")
	}
	assertPassworkMasked(t, saved)
	assertPassworkMasked(t, mcpExampleResponse(resp, nil))
	req = f.request("password")
	req.Auth = model.AuthConfig{Type: "basic", Username: "svc", Password: "{{apiToken}}"}
	resp = f.app.SendRequest(req)
	if resp.StatusCode != 200 || f.wire.Load().(map[string]string)["authorization"] != "Basic "+base64.StdEncoding.EncodeToString([]byte("svc:"+passworkValue)) {
		t.Fatal("incorrect Basic credentials")
	}
	assertPassworkMasked(t, resp)
	req = f.request("password")
	req.URL = strings.Replace(req.URL, "/ok?", "/fail?", 1)
	req.Auth = model.AuthConfig{Type: "apikey", KeyName: "X-Api-Key", KeyValue: "{{apiToken}}", KeyIn: "header"}
	resp = f.app.SendRequest(req)
	if resp.StatusCode != 400 || f.wire.Load().(map[string]string)["apiKey"] != passworkValue || !strings.Contains(resp.Body, "[secret]") {
		t.Fatal("API key or error response masking failed")
	}
	assertPassworkMasked(t, resp)
	req = f.request("password")
	req.URL = strings.Replace(req.URL, f.target, "http://127.0.0.1:0", 1)
	if resp = f.app.SendRequest(req); resp.Error == "" {
		t.Fatal("expected a transport error")
	}
	assertPassworkMasked(t, resp)
	for _, forged := range []model.HttpRequest{f.request("login"), f.request("different")} {
		resp = f.app.SendRequest(forged)
		if len(resp.LinkedSecretFailures) != 1 || resp.LinkedSecretFailures[0].Kind != "invalid_ref" {
			t.Fatal("a forged field was read from the cache")
		}
		assertPassworkMasked(t, resp)
	}
	req = f.request("password")
	req.WorkspaceID = "another-workspace"
	if resp = f.app.SendRequest(req); resp.Error == "" || f.sends.Load() != 3 || pw.reads.Load() != 1 {
		t.Fatal("another workspace used the cached secret")
	}
}

func testPassworkRunner(t *testing.T, f *passworkFixture, pw *passworkServer) {
	first := f.request("password")
	second := model.HttpRequest{WorkspaceID: passworkWorkspace, Method: "GET", URL: f.target + "/ok?token=" + secretmgr.Marker(secretmgr.Ref{Provider: "payments", Path: "missing", Field: "password"})}
	checks := []RunnerSecretCheck{{RequestID: "first", HTTP: &first}, {RequestID: "second", HTTP: &second}}
	results := f.app.PreflightCollectionRunner(passworkWorkspace, checks)
	if len(results) != 2 || len(results[0].Failures) != 0 || len(results[1].Failures) != 1 || results[1].Failures[0].Kind != "not_found" || f.sends.Load() != 0 {
		t.Fatalf("Runner preflight: %+v", results)
	}
	assertPassworkMasked(t, results)
	run := func(selection []RunnerSecretCheck) {
		t.Helper()
		for _, result := range f.app.PreflightCollectionRunner(passworkWorkspace, selection) {
			if len(result.Failures) != 0 {
				t.Fatalf("unexpected preflight failure: %+v", result)
			}
		}
		for _, check := range selection {
			if resp := f.app.SendRequest(*check.HTTP); resp.StatusCode != 200 {
				t.Fatal(resp.Error)
			}
		}
	}
	run(checks[:1])
	if f.sends.Load() != 1 {
		t.Fatal("Runner did not send the selected request")
	}
	first = f.request("password")
	second = f.request("password")
	run(checks)
	if f.sends.Load() != 3 || pw.reads.Load() != 2 {
		t.Fatal("Runner refetched cached values or skipped a selected request")
	}
}

func testPassworkCLI(t *testing.T, f *passworkFixture, pw *passworkServer) {
	envFile := filepath.Join(f.dir, ".env")
	if err := os.WriteFile(envFile, []byte("PASSWORK_TOKEN="+passworkDeviceToken+"\nPASSWORK_HOST="+pw.address+"\n"), 0600); err != nil {
		t.Fatal(err)
	}
	program := filepath.Join(f.dir, "passwork")
	if err := os.WriteFile(program, []byte("#!/bin/sh\ntouch \"$0.started\"\n"), 0700); err != nil {
		t.Fatal(err)
	}
	flag := program + ".started"
	bad := passworkConfig(pw.address, "token")
	bad["command"] = []any{program}
	f.externalProvider(t, bad)
	runPassworkCLI(t, f.root, 2, "--allow-secret-commands")
	f.externalProvider(t, passworkConfig(pw.address, "token"))
	for _, tc := range []struct{ host, token, want string }{
		{"", passworkCIToken, "PASSWORK_HOST"},
		{"https://other.invalid", passworkCIToken, "PASSWORK_HOST"},
		{pw.address, "", "PASSWORK_TOKEN"},
	} {
		t.Setenv("PASSWORK_HOST", tc.host)
		t.Setenv("PASSWORK_TOKEN", tc.token)
		if text := runPassworkCLI(t, f.root, 2); !strings.Contains(text, tc.want) {
			t.Fatalf("missing CLI error: %s", text)
		}
	}
	t.Setenv("PASSWORK_TOKEN", passworkCIToken)
	t.Setenv("PASSWORK_HOST", pw.address+"/")
	f.externalProvider(t, passworkConfig(pw.address, "token-master-key"))
	if text := runPassworkCLI(t, f.root, 2); !strings.Contains(text, "PASSWORK_MASTER_KEY") {
		t.Fatalf("missing pair error: %s", text)
	}
	f.externalProvider(t, passworkConfig(pw.address, "token"))
	if _, err := os.Stat(flag); !os.IsNotExist(err) || pw.reads.Load() != 0 || f.sends.Load() != 0 {
		t.Fatal("invalid CI setup ran a program or contacted a server")
	}
	pw.slow.Store(true)
	t.Cleanup(func() { pw.slow.Store(false) })
	if text := runPassworkCLI(t, f.root, 2, "--secret-timeout", "200ms"); !strings.Contains(text, "timeout") || f.sends.Load() != 0 {
		t.Fatal("CLI timeout did not stop the run")
	}
	pw.slow.Store(false)
	pw.reads.Store(0)
	dir := t.TempDir()
	path := func(name string) string { return filepath.Join(dir, name) }
	request := filepath.Join(f.dir, "collections", "Smoke", "requests", "GET-1-ok.yml")
	data, err := os.ReadFile(request)
	if err != nil {
		t.Fatal(err)
	}
	script := `    pm.environment.set("copied", pm.response.json().echo)
    pm.globals.set("global", "token=" + pm.response.json().echo)
    pm.environment.set("copiedURL", pm.response.json().url)
    console.log("echo=" + pm.response.json().url)
    pm.environment.set("chained", "yes")`
	if err := os.WriteFile(request, bytes.Replace(data, []byte(`    pm.environment.set("chained", "yes")`), []byte(script), 1), 0600); err != nil {
		t.Fatal(err)
	}
	runPassworkCLI(t, f.root, 0, "--reporters", "cli,json,junit", "--reporter-json-export", path("report.json"), "--reporter-junit-export", path("report.xml"), "--export-environment", path("env.json"), "--export-globals", path("globals.json"))
	if f.token.Load() != passworkValue || pw.token.Load() != passworkCIToken || pw.reads.Load() != 1 || f.sends.Load() != 2 {
		t.Fatal("CLI did not exclusively use CI credentials")
	}
	for file, want := range map[string]string{"report.json": "token=[secret]", "report.xml": "<testsuite", "env.json": "token=[secret]", "globals.json": "token=[secret]"} {
		data, err := os.ReadFile(path(file))
		if err != nil || !strings.Contains(string(data), want) || file == "env.json" && strings.Contains(string(data), "apiToken") {
			t.Fatalf("missing or unmasked %s: %v", file, err)
		}
		assertPassworkMasked(t, string(data))
	}
	if _, err := os.Stat(flag); !os.IsNotExist(err) {
		t.Fatal("workspace program ran during Passwork resolution")
	}
}

func testPassworkOverrides(t *testing.T, f *passworkFixture, pw *passworkServer) {
	if text := runPassworkCLI(t, f.root, 2, "--secret-providers=off"); !strings.Contains(text, "--secret-providers=off") || f.sends.Load() != 0 {
		t.Fatal("disabled providers did not block a required link")
	}
	dir := t.TempDir()
	envFile, data := filepath.Join(dir, "values.env"), filepath.Join(dir, "data.csv")
	if err := os.WriteFile(envFile, []byte("apiToken=env-file\n"), 0600); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(data, []byte("apiToken\nfrom-data\n"), 0600); err != nil {
		t.Fatal(err)
	}
	for want, args := range map[string][]string{
		"flag":      {"--var", "apiToken=flag"},
		"disabled":  {"--secret-providers=off", "--var", "apiToken=disabled"},
		"env-file":  {"--env-file", envFile},
		"from-data": {"--data", data},
	} {
		runPassworkCLI(t, f.root, 0, args...)
		if pw.reads.Load() != 0 || f.token.Load() != want {
			t.Fatalf("override failed: %s", want)
		}
	}
	writeChildEnvironment(t, f.root, "Staging", "env-local", "    - id: 8", "      key: apiToken", "      value: child", "      enabled: true")
	runPassworkCLI(t, f.root, 0, "--env", "Staging")
	if f.token.Load() != "child" || pw.reads.Load() != 0 {
		t.Fatal("overridden parent link was resolved")
	}
	writeChildEnvironment(t, f.root, "Staging", "env-local")
	runPassworkCLI(t, f.root, 0, "--env", "Staging")
	if f.token.Load() != passworkValue || pw.reads.Load() != 1 {
		t.Fatal("missing inherited link")
	}
}

func testPassworkMCP(t *testing.T, f *passworkFixture, pw *passworkServer) {
	h := startMCPHarness(t, mcpServerOptions{workspace: f.root, loadAppSecrets: true})
	list := h.tool("list_environments", map[string]any{}, nil)
	if list.IsError || !strings.Contains(responseText(t, list), "[secret from payments]") {
		t.Fatal("MCP omitted link metadata")
	}
	assertPassworkMasked(t, list)
	run := map[string]any{"request": "Smoke/Ok", "environment": "Local"}
	outside := startMCPHarness(t, mcpServerOptions{workspace: f.root})
	if result := outside.tool("run_request", run, nil); !result.IsError || !strings.Contains(result.Content[0].Text, "only for the workspace open") {
		t.Fatal("MCP used device credentials outside the open workspace")
	}
	before := readAllText(t, f.root)
	if result := h.tool("set_variable", map[string]any{"environment": "Local", "key": "apiToken", "value": "replace"}, nil); !result.IsError || !strings.Contains(result.Content[0].Text, "linked") {
		t.Fatal("MCP could edit the linked value")
	}
	for _, patch := range []map[string]any{
		{"variables": map[string]any{"apiToken": "replace"}},
		{"values": []any{map[string]any{"key": "injected", "secretRef": map[string]any{"provider": "payments", "path": passworkItem, "field": "login"}}}},
		{"secretSources": []any{}},
	} {
		args := map[string]any{"operations": []any{map[string]any{"tool": "patch_environment", "arguments": map[string]any{"environment": "Local", "patch": patch}}}}
		if result := h.tool("apply_changes", args, nil); !result.IsError {
			t.Fatal("MCP accepted a linked environment patch")
		}
	}
	if readAllText(t, f.root) != before || pw.reads.Load() != 0 {
		t.Fatal("MCP read a secret or changed the workspace")
	}
	var outcome mcpRequestOutcome
	result := h.tool("run_request", run, &outcome)
	if outcome.Status != 200 || pw.reads.Load() != 1 || pw.token.Load() != passworkDeviceToken || f.token.Load() != passworkValue {
		t.Fatal("MCP did not use the authorized device credential")
	}
	if !strings.Contains(outcome.Body, "token=[secret]") || !strings.Contains(outcome.URL, "token=[secret]") {
		t.Fatal("MCP did not mask the encoded query in the URL and echoed body")
	}
	assertPassworkMasked(t, result)
	if saved := h.tool("save_example", map[string]any{"request": "Smoke/Ok", "name": "Masked echo"}, nil); saved.IsError {
		t.Fatal("could not save the MCP example")
	}
	assertPassworkMasked(t, readAllText(t, f.root))
	f.app.ClearSecretCache()
	f.editEnvironment(t, func(env map[string]any) { env["protected"] = true })
	for tool, args := range map[string]map[string]any{
		"run_request":    run,
		"run_collection": {"collection": "Smoke", "environment": "Local"},
		"send_request":   {"environment": "Local", "url": "{{baseUrl}}/?token={{apiToken}}"},
		"set_variable":   {"environment": "Local", "key": "apiToken", "value": "replace"},
	} {
		if result := h.tool(tool, args, nil); !result.IsError || !strings.Contains(result.Content[0].Text, "protected") {
			t.Fatalf("%s ignored protection", tool)
		}
	}
	if pw.reads.Load() != 1 || f.sends.Load() != 1 {
		t.Fatal("MCP bypassed protection")
	}
}

func testPassworkExports(t *testing.T, f *passworkFixture, pw *passworkServer) {
	_, collections, requests, envs, err := loadCLIWorkspace(f.root)
	if err != nil {
		t.Fatal(err)
	}
	assertPassworkMasked(t, envs)
	if !strings.Contains(responseText(t, envs), passworkItem) {
		t.Fatal("the environment lost the linked item ID")
	}
	server := newMCPServer(mcpServerOptions{workspace: f.root, loadAppSecrets: true}, io.Discard)
	for _, lang := range []string{"curl", "javascript", "go", "python"} {
		args, _ := json.Marshal(map[string]string{"request": "Smoke/Ok", "language": lang})
		snippet, err := server.toolCodeSnippet(t.Context(), args)
		if err != nil || !strings.Contains(responseText(t, snippet), "apiToken") {
			t.Fatalf("%s snippet lost the template: %v", lang, err)
		}
		assertPassworkMasked(t, snippet)
	}
	output := t.TempDir()
	if _, err := writeCollectionDocs(filepath.Join(output, "collection.html"), collectionDocsPage(collections[0], requests, envs, nil), 0600); err != nil {
		t.Fatal(err)
	}
	if content := readAllText(t, output); !strings.Contains(content, "apiToken") {
		t.Fatal("collection documentation omitted the link")
	} else {
		assertPassworkMasked(t, content)
	}
	if pw.reads.Load() != 0 || f.sends.Load() != 0 {
		t.Fatal("export resolved a linked credential")
	}

	resp := f.app.SendRequest(f.request("password"))
	if resp.StatusCode != 200 || len(resp.SentRequests) == 0 {
		t.Fatalf("missing sent request: %s", resp.Error)
	}
	sent := resp.SentRequests[0]
	entry := map[string]any{
		"request":  map[string]any{"method": sent.Method, "url": sent.URL},
		"response": map[string]any{"status": resp.StatusCode, "content": map[string]string{"text": resp.Body, "mimeType": "application/json"}},
	}
	data, err := json.Marshal(map[string]any{"log": map[string]any{"entries": []any{entry}}})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := f.app.capture.Load(data, "masked.har", decodeCapturePreview); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { f.app.capture.Clear() })
	archive, err := f.app.ProxyCaptureHAR(nil)
	if err != nil || !strings.Contains(archive, "[secret]") || pw.reads.Load() != 1 {
		t.Fatalf("HAR re-export: %v", err)
	}
	assertPassworkMasked(t, archive)
}

func testPassworkK6(t *testing.T, f *passworkFixture, pw *passworkServer) {
	for _, name := range []string{"baseUrl", "apiToken", "unusedLink"} {
		t.Setenv(name, "")
		if err := os.Unsetenv(name); err != nil {
			t.Fatal(err)
		}
	}
	path := filepath.Join(f.dir, "collections", "Smoke", "requests", "GET-1-ok.yml")
	var doc filesystemRequestFile
	if err := readYAMLFile(path, &doc); err != nil {
		t.Fatal(err)
	}
	request := doc.Request.(map[string]any)
	request["url"] = "{{baseUrl}}/ok"
	request["headers"] = []any{map[string]any{"id": 1, "enabled": true, "key": "X-Key", "value": "{{apiToken}}"}}
	if err := writeYAMLFile(path, doc); err != nil {
		t.Fatal(err)
	}
	workspaces, collections, requests, envs, err := loadCLIWorkspace(f.root)
	if err != nil {
		t.Fatal(err)
	}
	entry := loadCLIEntries(f.root, workspaces, collections, "col-smoke")[0]
	payload := loadTestPayload{LoadTest: entry.test, Collection: entry.collection, Requests: requests, Environment: &envs[0]}
	text := responseText(t, payload)
	for _, inline := range []bool{false, true} {
		for _, export := range []func(string, bool) model.K6ExportResult{f.app.ExportLoadTestK6, f.app.ExportLoadTestK6Files} {
			result := export(text, inline)
			if result.Error != "" || !strings.Contains(result.Script, "__ENV") || !strings.Contains(result.Script, "apiToken") {
				t.Fatalf("desktop k6 export: %s", result.Error)
			}
			assertPassworkMasked(t, result)
		}
		args := []string{"export", "API smoke", "--workspace", f.root}
		if inline {
			args = append(args, "--inline-secrets")
		}
		code, script, stderr := callLoadCLI(args...)
		if code != 0 || !strings.Contains(script, "__ENV") || !strings.Contains(script, "apiToken") {
			t.Fatalf("CLI k6 export: %s", stderr)
		}
		assertPassworkMasked(t, script+stderr)
	}
	if pw.reads.Load() != 0 {
		t.Fatal("k6 export contacted Passwork")
	}
	plan, err := buildCLILoadPlan(f.root, loadCLIOptions{command: "run"}, entry, requests, envs)
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, v := range plan.RuntimeVariables() {
		if v.Name == "apiToken" {
			found = v.Secret && v.Linked && v.Value == passworkValue
		}
	}
	if !found || pw.token.Load() != passworkCIToken || pw.reads.Load() != 1 {
		t.Fatal("CLI load run did not use only the CI token")
	}
	t.Run("run", func(t *testing.T) {
		k6 := k6ForTest(t)
		state := f.app.StartLoadRun(text, k6)
		if !state.Running || state.Error != "" {
			t.Fatalf("desktop k6: %s", state.Error)
		}
		waitForLoadRun(t, f.app, 60*time.Second)
		result := f.app.LastLoadRun(entry.collection.ID, entry.test.ID)
		if result.Status != "passed" || f.sends.Load() == 0 || f.wire.Load().(map[string]string)["header"] != passworkValue || pw.token.Load() != passworkDeviceToken {
			t.Fatal("k6 did not receive the linked field from the desktop")
		}
		assertPassworkMasked(t, result)
		assertPassworkMasked(t, f.app.LoadRunLog())
		before := f.sends.Load()
		code, out, stderr := callLoadCLI("run", "API smoke", "--workspace", f.root, "--k6", k6)
		if code != 0 || f.sends.Load() == before || f.wire.Load().(map[string]string)["header"] != passworkValue || pw.token.Load() != passworkCIToken {
			t.Fatalf("CLI k6 failed: %d", code)
		}
		assertPassworkMasked(t, out+stderr)
	})
	before := f.sends.Load()
	f.editEnvironment(t, func(env map[string]any) {
		for _, row := range mapSlice(env["values"]) {
			if row["key"] == "apiToken" {
				nestedMap(row, "secretRef")["field"] = "missing"
			}
		}
	})
	for i, row := range payload.Environment.Values {
		if row.Key == "apiToken" {
			payload.Environment.Values[i].SecretRef["field"] = "missing"
		}
	}
	missing := filepath.Join(t.TempDir(), "k6")
	state := f.app.StartLoadRun(responseText(t, payload), missing)
	if state.Running || !strings.Contains(state.Error, "cannot get linked secrets") {
		t.Fatalf("desktop started k6 with a missing field: %+v", state)
	}
	if code, _, stderr := callLoadCLI("run", "API smoke", "--workspace", f.root, "--k6", missing); code == 0 || !strings.Contains(stderr, "cannot get linked secrets") || f.sends.Load() != before {
		t.Fatalf("CLI started k6 with a missing field: %d %s", code, stderr)
	}
}
