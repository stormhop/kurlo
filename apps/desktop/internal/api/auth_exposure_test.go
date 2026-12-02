package api

import (
	"encoding/base64"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func TestBasicAuthSecretsAreMaskedInSentRequests(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {}))
	defer server.Close()
	for _, auth := range []model.AuthConfig{
		{Type: "basic", Username: "sk_live_canary"},
		{Type: "basic", Username: "user", Password: "sk_live_canary"},
	} {
		resp := NewApp().SendRequest(model.HttpRequest{Method: "GET", URL: server.URL, Auth: auth, SecretEnvironmentValues: []string{"sk_live_canary"}})
		if resp.Error != "" || len(resp.SentRequests) != 1 {
			t.Fatalf("response = %+v", resp)
		}
		value := headerLookup(resp.SentRequests[0].Headers, "Authorization")
		if value != "Basic [secret]" {
			t.Fatalf("Authorization = %q", value)
		}
	}
	encoded := base64.StdEncoding.EncodeToString([]byte("sk_live_canary:"))
	if got := redactSecrets(encoded, requestAuthSecrets(model.AuthConfig{Username: "sk_live_canary"})); got != "[secret]" {
		t.Fatalf("script output = %q", got)
	}
	if got := linkedAuthEncodings(model.AuthConfig{Username: "sk_live_canary"}, []string{"sk_live_canary"}); len(got) != 1 || got[0] != encoded {
		t.Fatalf("linked encodings = %v", got)
	}
}

func TestOpenAuthorizeURLAcceptsOnlyWebAddresses(t *testing.T) {
	app := NewApp()
	for _, target := range []string{"smb://host/share", "file:///etc/passwd", "vscode://run", "javascript:alert(1)", "https:", ""} {
		if err := app.openAuthorizeURL(target); err == nil {
			t.Errorf("%q was accepted", target)
		}
	}
	if err := app.openAuthorizeURL("HTTPS://login.example.test/device?code=1"); err != nil {
		t.Error(err)
	}
}
