package secrets

import (
	"encoding/pem"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/netcfg"
)

func TestSecretManagersUseTheAppProxyAndRoots(t *testing.T) {
	t.Cleanup(netcfg.Reset)
	var seen string
	proxy := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seen = r.URL.String()
		_, _ = io.WriteString(w, "{}")
	}))
	defer proxy.Close()
	netcfg.SetProxy(netcfg.Proxy{Mode: netcfg.ProxyModeOn, URL: proxy.URL})
	resp, err := newRESTClient(ProviderConfig{Timeout: DefaultTimeout}).Get("http://doppler.corp.test/v3/configs")
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if seen != "http://doppler.corp.test/v3/configs" {
		t.Fatalf("proxy saw %q", seen)
	}

	netcfg.SetProxy(netcfg.Proxy{Mode: netcfg.ProxyModeOff})
	vault := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, "{}")
	}))
	defer vault.Close()
	provider, err := newVaultProvider(ProviderConfig{ID: "vault", Address: vault.URL, Timeout: DefaultTimeout}, nil, Environment{})
	if err != nil {
		t.Fatal(err)
	}
	if _, err := provider.client.Get(vault.URL); err == nil {
		t.Fatal("expected an unknown authority error before the CA is added")
	}
	ca := filepath.Join(t.TempDir(), "vault-ca.pem")
	if err := os.WriteFile(ca, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: vault.Certificate().Raw}), 0o600); err != nil {
		t.Fatal(err)
	}
	netcfg.SetCertificates([]netcfg.CertificateSource{{Path: ca, Source: netcfg.SourceUser}})
	resp, err = provider.client.Get(vault.URL)
	if err != nil {
		t.Fatalf("Vault with the app CA: %v", err)
	}
	resp.Body.Close()
}
