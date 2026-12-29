package netcfg

import (
	"crypto/tls"
	"crypto/x509"
	"encoding/pem"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func writeServerCA(t *testing.T, server *httptest.Server) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "corp-root.pem")
	data := pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: server.Certificate().Raw})
	if err := os.WriteFile(path, data, 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestTransportTrustsAddedCertificateAuthority(t *testing.T) {
	t.Cleanup(Reset)
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, "internal")
	}))
	defer server.Close()
	SetProxy(Proxy{Mode: ProxyModeOff})
	client := &http.Client{Transport: NewTransport(TransportOptions{})}

	if _, err := client.Get(server.URL); err == nil {
		t.Fatal("expected unknown authority error before the CA is added")
	}

	files := SetCertificates([]CertificateSource{{Path: writeServerCA(t, server), Source: SourceUser}})
	if len(files) != 1 || files[0].Error != "" || len(files[0].Certificates) != 1 {
		t.Fatalf("unexpected certificate files: %+v", files)
	}
	resp, err := client.Get(server.URL)
	if err != nil {
		t.Fatalf("request with added CA failed: %v", err)
	}
	body, _ := io.ReadAll(resp.Body)
	resp.Body.Close()
	if string(body) != "internal" {
		t.Fatalf("body = %q", body)
	}

	SetCertificates(nil)
	if RootCAs() != nil {
		t.Fatal("expected roots to reset to the system default")
	}
	if _, err := client.Get(server.URL); err == nil {
		t.Fatal("expected unknown authority error after the CA is removed")
	}
}

func TestSetCertificatesReportsBrokenFiles(t *testing.T) {
	t.Cleanup(Reset)
	dir := t.TempDir()
	garbage := filepath.Join(dir, "garbage.pem")
	if err := os.WriteFile(garbage, []byte("not a certificate"), 0o600); err != nil {
		t.Fatal(err)
	}
	files := SetCertificates([]CertificateSource{
		{Path: garbage, Source: SourcePolicy},
		{Path: filepath.Join(dir, "missing.pem"), Source: SourceUser},
		{Path: garbage, Source: SourcePolicy},
		{Path: "  ", Source: SourceUser},
	})
	if len(files) != 2 {
		t.Fatalf("expected two entries, got %+v", files)
	}
	if !strings.Contains(files[0].Error, "no PEM or DER certificates") || files[0].Source != SourcePolicy {
		t.Fatalf("unexpected garbage entry: %+v", files[0])
	}
	if !strings.Contains(files[1].Error, "not found") {
		t.Fatalf("unexpected missing entry: %+v", files[1])
	}
	if RootCAs() != nil {
		t.Fatal("broken files must not change the trust store")
	}
}

func TestSetCertificatesAcceptsDER(t *testing.T) {
	t.Cleanup(Reset)
	server := httptest.NewTLSServer(http.NotFoundHandler())
	defer server.Close()
	path := filepath.Join(t.TempDir(), "root.cer")
	if err := os.WriteFile(path, server.Certificate().Raw, 0o600); err != nil {
		t.Fatal(err)
	}
	files := SetCertificates([]CertificateSource{{Path: path, Source: SourceEnv}})
	if files[0].Error != "" || len(files[0].Certificates) != 1 {
		t.Fatalf("unexpected DER entry: %+v", files[0])
	}
}

func TestApplyRootsLeavesExplicitAndInsecureConfigs(t *testing.T) {
	t.Cleanup(Reset)
	server := httptest.NewTLSServer(http.NotFoundHandler())
	defer server.Close()
	SetCertificates([]CertificateSource{{Path: writeServerCA(t, server), Source: SourceUser}})

	if cfg := ApplyRoots(nil); cfg.RootCAs == nil {
		t.Fatal("expected roots on a fresh config")
	}
	own := x509.NewCertPool()
	if cfg := ApplyRoots(&tls.Config{RootCAs: own}); cfg.RootCAs != own {
		t.Fatal("explicit roots must win")
	}
	if cfg := ApplyRoots(&tls.Config{InsecureSkipVerify: true}); cfg.RootCAs != nil {
		t.Fatal("insecure configs need no roots")
	}
}

func TestProxyFuncFollowsAppProxy(t *testing.T) {
	t.Cleanup(Reset)
	target, _ := http.NewRequest(http.MethodGet, "https://api.corp.test/v1", nil)
	internal, _ := http.NewRequest(http.MethodGet, "https://vault.internal/v1", nil)
	SetSystemProxy(func(*http.Request) (*url.URL, error) { return url.Parse("http://env-proxy:3128") })

	if u, err := ProxyFunc(target); err != nil || u == nil || u.Host != "env-proxy:3128" {
		t.Fatalf("system mode: %v %v", u, err)
	}

	SetProxy(Proxy{Mode: "on", URL: "http://user:pw@proxy.corp:8080", Bypass: "localhost, .internal"})
	if u, err := ProxyFunc(target); err != nil || u == nil || u.Host != "proxy.corp:8080" {
		t.Fatalf("on mode: %v %v", u, err)
	}
	if u, err := ProxyFunc(internal); err != nil || u != nil {
		t.Fatalf("bypass: %v %v", u, err)
	}

	SetProxy(Proxy{Mode: "on"})
	if _, err := ProxyFunc(target); err == nil || !strings.Contains(err.Error(), "no proxy URL") {
		t.Fatalf("expected missing URL error, got %v", err)
	}
	SetProxy(Proxy{Mode: "on", URL: "http://user:secret@"})
	if _, err := ProxyFunc(target); err == nil || strings.Contains(err.Error(), "secret") {
		t.Fatalf("expected redacted invalid URL error, got %v", err)
	}

	SetProxy(Proxy{Mode: "off"})
	if u, err := ProxyFunc(target); err != nil || u == nil || u.Host != "env-proxy:3128" {
		t.Fatalf("off mode should keep following the environment proxy: %v %v", u, err)
	}
	if CurrentProxy().Mode != ProxyModeOff {
		t.Fatalf("mode = %q", CurrentProxy().Mode)
	}

	SetProxy(Proxy{Mode: "bogus"})
	if CurrentProxy().Mode != ProxyModeSystem {
		t.Fatalf("unknown mode should fall back to system, got %q", CurrentProxy().Mode)
	}
}

func TestTransportSendsThroughAppProxy(t *testing.T) {
	t.Cleanup(Reset)
	var seen string
	proxy := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seen = r.URL.String()
		_, _ = io.WriteString(w, "via proxy")
	}))
	defer proxy.Close()
	SetProxy(Proxy{Mode: ProxyModeOn, URL: proxy.URL})
	client := &http.Client{Transport: NewTransport(TransportOptions{})}
	resp, err := client.Get("http://models.corp.test/api/tags")
	if err != nil {
		t.Fatal(err)
	}
	resp.Body.Close()
	if seen != "http://models.corp.test/api/tags" {
		t.Fatalf("proxy saw %q", seen)
	}
}

func TestSkipTLSVerificationDefaultsOffAndOverrides(t *testing.T) {
	t.Cleanup(Reset)
	if SkipTLSVerification() {
		t.Fatal("expected global TLS verification to be enabled by default")
	}
	if SkipTLSVerify(true) || !SkipTLSVerify(false) {
		t.Fatal("expected per-request setting to govern when global skip is off")
	}

	before := Generation()
	SetSkipTLSVerification(true)
	if !SkipTLSVerification() {
		t.Fatal("expected global skip to be enabled")
	}
	if !SkipTLSVerify(true) || !SkipTLSVerify(false) {
		t.Fatal("expected global skip to override per-request verification")
	}
	if Generation() == before {
		t.Fatal("expected Generation to advance when global skip changes")
	}

	Reset()
	if SkipTLSVerification() {
		t.Fatal("expected Reset to re-enable global TLS verification")
	}
}
