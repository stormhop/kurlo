package api

import (
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync/atomic"
	"testing"

	secretmgr "github.com/stormhop/kurlo/apps/desktop/internal/secrets"
)

const passworkDeviceRefresh = "pw-refresh-v1-0983"

func testPassworkRenewal(t *testing.T, f *passworkFixture, _ *passworkServer) {
	const first = "pw-access-v2-7383"
	const second = "pw-access-v3-0914"
	const firstRefresh = "pw-refresh-v2-1603"
	const secondRefresh = "pw-refresh-v3-9256"
	var rotations, searches, reads atomic.Int32
	var expired, reject atomic.Bool
	expired.Store(true)
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if r.Header.Get("X-Response-Format") != "raw" || r.URL.RawQuery != "" || r.Header.Get("X-Master-Key-Hash") != "" {
			t.Error("unsafe API request")
		}
		access := []string{passworkDeviceToken, first, second}
		refresh := []string{passworkDeviceRefresh, firstRefresh, secondRefresh}
		index := int(rotations.Load())
		if r.Header.Get("Authorization") != "Bearer "+access[index] {
			t.Error("stale authorization")
			w.WriteHeader(401)
			return
		}
		if r.URL.Path == "/api/v1/sessions/refresh" {
			var data map[string]string
			if r.Method != "POST" || r.Header.Get("Content-Type") != "application/json" || json.NewDecoder(r.Body).Decode(&data) != nil || len(data) != 1 || data["refreshToken"] != refresh[index] || !expired.Load() {
				t.Error("incorrect refresh")
				w.WriteHeader(400)
				return
			}
			if reject.Load() || index == 2 {
				w.WriteHeader(401)
				io.WriteString(w, `{"errors":[{"code":"refreshTokenExpired","message":"`+passworkDeviceRefresh+`"}]}`)
				return
			}
			expired.Store(false)
			next := rotations.Add(1)
			_ = json.NewEncoder(w).Encode(map[string]any{"accessToken": access[next], "refreshToken": refresh[next], "accessTokenExpiredAt": 1893456000, "refreshTokenExpiredAt": 1893556000})
			return
		}
		if expired.Load() {
			w.WriteHeader(401)
			io.WriteString(w, `{"errors":[{"code":"accessTokenExpired"}]}`)
			return
		}
		switch r.URL.Path {
		case "/api/v1/users/info":
			io.WriteString(w, `{"id":"user","language":"ru-RU","email":"private@example.test"}`)
		case "/api/v1/items/search":
			searches.Add(1)
			var query map[string]string
			if r.Method != "POST" || json.NewDecoder(r.Body).Decode(&query) != nil || query["query"] != "Jenkins" {
				t.Error("missing item search query")
			}
			io.WriteString(w, `{"items":[{"id":"`+passworkItem+`","name":"Jenkins","login":"`+passworkNeighbor+`","path":[{"name":"Engineering"}]},{"id":"out-of-scope","name":"Jenkins Backup"}]}`)
		case "/api/v1/items/" + passworkItem:
			reads.Add(1)
			_ = json.NewEncoder(w).Encode(map[string]any{"id": passworkItem, "name": "Jenkins", "login": passworkNeighbor, "passwordEncrypted": base64.StdEncoding.EncodeToString([]byte(passworkValue))})
		default:
			t.Error("unexpected endpoint")
			w.WriteHeader(404)
		}
	}))
	defer server.Close()
	requirePassworkAction(t, f.app.SaveSecretProvider(passworkWorkspace, passworkConfig(server.URL, "token")))
	requirePassworkAction(t, f.app.SetSecretProviderCredential(passworkWorkspace, "payments", "passworkToken", passworkDeviceToken))
	requirePassworkAction(t, f.app.SetSecretProviderCredential(passworkWorkspace, "payments", "passworkRefreshToken", passworkDeviceRefresh))
	req := f.request("password")
	response := f.app.SendRequest(req)
	if response.StatusCode != 200 || rotations.Load() != 1 || reads.Load() != 1 || f.sends.Load() != 1 || f.token.Load() != passworkValue {
		t.Fatalf("renewal and send failed: %s (%d rotations, %d sends)", response.Error, rotations.Load(), f.sends.Load())
	}
	if !f.app.TestSecretProvider(passworkWorkspace, "payments").Ok {
		t.Fatal("renewed check failed")
	}
	search := f.app.BrowseSecretProvider(passworkWorkspace, "payments", "Jenkins")
	if !search.Ok || len(search.Entries) != 2 || search.Entries[0].Detail != "Engineering" || searches.Load() != 1 || reads.Load() != 1 {
		t.Fatal("search did not return just item metadata")
	}
	input := SecretRefInput{Provider: "payments", Path: passworkItem, Field: "password"}
	result := f.app.TestSecretRef(passworkWorkspace, input)
	if !result.Ok || result.ItemName != "Jenkins" || result.Length != len(passworkValue) || reads.Load() != 1 {
		t.Fatal("cached item name unavailable")
	}
	view := f.provider(t)
	if view.ItemNames[passworkItem] != "Jenkins" || len(view.ItemNames) != 1 || view.FieldLanguage != "ru" || !slices.Equal(view.SavedCredentials, []string{"passworkRefreshToken", "passworkToken"}) {
		t.Fatal("provider view has unexpected Passwork metadata")
	}
	for _, out := range []any{response, result, search, view} {
		assertPassworkMasked(t, out)
		for _, sensitive := range []string{passworkDeviceRefresh, first, firstRefresh, "private@example.test"} {
			if strings.Contains(responseText(t, out), sensitive) {
				t.Fatal("session material appeared in an app response")
			}
		}
	}
	linkedSecrets.resetForTests()
	if view := f.provider(t); view.ItemNames[passworkItem] != "Jenkins" || view.FieldLanguage != "ru" {
		t.Fatal("name and language lost after restart")
	}
	expired.Store(true)
	if !f.app.TestSecretProvider(passworkWorkspace, "payments").Ok || rotations.Load() != 2 {
		t.Fatal("lost refresh token after restart")
	}
	linkedSecrets.resetForTests()
	if !f.app.TestSecretRef(passworkWorkspace, input).Ok || reads.Load() != 2 {
		t.Fatal("rotated access token not saved")
	}
	payload, err := os.ReadFile(linkedSecrets.statePath())
	if err != nil {
		t.Fatal(err)
	}
	doc, err := decryptRequestStorePayload(payload)
	if err != nil || !strings.Contains(string(doc), secondRefresh) || !strings.Contains(string(doc), second) || strings.Contains(string(doc), firstRefresh) || strings.Contains(string(doc), "Jenkins Backup") || strings.Contains(string(doc), passworkNeighbor) {
		t.Fatal("saved credentials were incomplete or contained unrelated search results")
	}
	public := readAllText(t, f.dir) + string(payload)
	for _, sensitive := range []string{"Jenkins", passworkDeviceRefresh, first, firstRefresh, second, secondRefresh, passworkValue, passworkNeighbor} {
		if strings.Contains(public, sensitive) {
			t.Fatal("Passwork metadata or credentials in plain text")
		}
	}
	expired.Store(true)
	reject.Store(true)
	linkedSecrets.clearCache()
	blocked := f.app.SendRequest(req)
	if len(blocked.LinkedSecretFailures) != 1 || blocked.LinkedSecretFailures[0].Kind != "not_authenticated" || f.sends.Load() != 1 || strings.Contains(responseText(t, blocked), passworkDeviceRefresh) {
		t.Fatal("expired refresh token leaked or did not block the target request")
	}
	requirePassworkAction(t, f.app.RevokeSecretProviderTrust(passworkWorkspace, "payments"))
	if f.app.BrowseSecretProvider(passworkWorkspace, "payments", "Jenkins").Kind != "untrusted" || searches.Load() != 1 || len(f.provider(t).ItemNames) != 0 {
		t.Fatal("untrusted provider exposed item names")
	}
	requirePassworkAction(t, f.app.ForgetSecretProviderCredentials(passworkWorkspace, "payments"))
	linkedSecrets.resetForTests()
	if len(f.provider(t).SavedCredentials) != 0 {
		t.Fatal("forget left credentials")
	}
}

func TestPassworkRejectsLateRotation(t *testing.T) {
	const address = "https://passwork.example.test"
	for _, action := range []string{"revoke", "forget", "new access", "new refresh", "server", "method", "external edit", "delete", "write failure"} {
		t.Run(action, func(t *testing.T) {
			f := newPassworkFixture(t, address, "token")
			set := func(name, value string) {
				requirePassworkAction(t, f.app.SetSecretProviderCredential(passworkWorkspace, "payments", name, value))
			}
			set("passworkToken", passworkDeviceToken)
			set("passworkRefreshToken", passworkDeviceRefresh)
			cfg, err := linkedSecrets.manager.Config(passworkWorkspace, "payments")
			if err != nil {
				t.Fatal(err)
			}
			device := linkedSecrets.PassworkDevice(passworkWorkspace, cfg)
			before := device.Read()
			if before.AccessToken != passworkDeviceToken || before.RefreshToken != passworkDeviceRefresh {
				t.Fatal("missing initial pair")
			}
			device.Observe("ru", []secretmgr.Entry{{Name: "Jenkins", Path: passworkItem}})
			if len(f.provider(t).ItemNames) != 1 {
				t.Fatal("missing label")
			}
			switch action {
			case "revoke":
				requirePassworkAction(t, f.app.RevokeSecretProviderTrust(passworkWorkspace, "payments"))
				requirePassworkAction(t, f.app.TrustSecretProvider(passworkWorkspace, "payments"))
			case "forget":
				requirePassworkAction(t, f.app.ForgetSecretProviderCredentials(passworkWorkspace, "payments"))
			case "new access":
				set("passworkToken", passworkCIToken)
				if _, ok := linkedSecrets.Credentials(passworkWorkspace, "payments")("passworkRefreshToken"); ok {
					t.Fatal("previous refresh token retained")
				}
			case "new refresh":
				set("passworkRefreshToken", "replacement")
			case "server":
				requirePassworkAction(t, f.app.SaveSecretProvider(passworkWorkspace, passworkConfig("https://other.example.test", "token")))
			case "method":
				requirePassworkAction(t, f.app.SaveSecretProvider(passworkWorkspace, passworkConfig(address, "token-master-key")))
			case "external edit":
				f.externalProvider(t, passworkConfig("https://other.example.test", "token"))
			case "delete":
				requirePassworkAction(t, f.app.DeleteSecretProvider(passworkWorkspace, "payments"))
			case "write failure":
				invalid := filepath.Join(linkedSecrets.statePath(), "blocked")
				linkedSecrets.statePath = func() string { return invalid }
			}
			original := responseText(t, linkedSecrets.state)
			if err := device.Save(before, secretmgr.PassworkCredentials{AccessToken: "new", RefreshToken: "rotated"}); err == nil || responseText(t, linkedSecrets.state) != original {
				t.Fatal("stale rotation overwrote device credentials")
			}
			if action != "write failure" && device.Observe("ru", []secretmgr.Entry{{Name: "Stale", Path: passworkItem}}) {
				t.Fatal("late search returned metadata for a discarded connection")
			}
			if action != "write failure" && action != "new refresh" && action != "delete" && len(f.provider(t).ItemNames) > 0 {
				t.Fatal("stale item names visible after disconnection")
			}
		})
	}
}
