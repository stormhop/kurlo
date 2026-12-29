package api

import (
	"context"
	"crypto/rand"
	"crypto/rsa"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"io"
	"math/big"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
	"github.com/stormhop/kurlo/apps/desktop/internal/netcfg"
)

type recordingProxy struct {
	mu   sync.Mutex
	seen []string
	*httptest.Server
}

func newRecordingProxy(t *testing.T) *recordingProxy {
	t.Helper()
	p := &recordingProxy{}
	p.Server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		p.mu.Lock()
		p.seen = append(p.seen, r.URL.String())
		p.mu.Unlock()
		_, _ = io.WriteString(w, `{"models":[]}`)
	}))
	t.Cleanup(p.Close)
	return p
}

func (p *recordingProxy) requests() []string {
	p.mu.Lock()
	defer p.mu.Unlock()
	return append([]string(nil), p.seen...)
}

func resetNetworkForTest(t *testing.T) {
	t.Helper()
	setAppPolicyForTest(t, appPolicyState{})
	t.Cleanup(func() {
		netcfg.Reset()
		resetAppliedCertificates()
		netcfg.SetSystemProxy(systemProxyForRequest)
		httpTransports.closeAll()
	})
}

func TestAppProxyCoversAIAndInternalCalls(t *testing.T) {
	resetNetworkForTest(t)
	proxy := newRecordingProxy(t)
	direct := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, "direct")
	}))
	defer direct.Close()

	app := NewApp()
	app.ApplyNetworkSettings(model.NetworkSettings{ProxyMode: "on", ProxyURL: proxy.URL, ProxyBypass: "localhost, .internal"})

	if _, err := aiConnectionGet(context.Background(), aiConnectionHTTPClient, "http://ollama.corp.test/api/tags", nil); err != nil {
		t.Fatalf("AI model list through proxy: %v", err)
	}

	agentStep := model.HttpRequest{Method: http.MethodPost, URL: "http://llm.corp.test/v1/chat/completions"}
	client := &http.Client{Transport: sharedHTTPTransport(agentStep)}
	resp, err := client.Post(agentStep.URL, "application/json", strings.NewReader("{}"))
	if err != nil {
		t.Fatalf("agent request through proxy: %v", err)
	}
	resp.Body.Close()

	if _, err := agentMcpOAuthHTTP.Get("http://vault.internal/v1/sys/health"); err == nil {
		t.Fatal("bypassed host should connect directly and fail to resolve")
	}

	explicitOff := model.HttpRequest{URL: direct.URL, ProxyMode: "off"}
	resp, err = (&http.Client{Transport: sharedHTTPTransport(explicitOff)}).Get(direct.URL)
	if err != nil {
		t.Fatalf("request with its own proxy setting: %v", err)
	}
	resp.Body.Close()

	want := []string{"http://ollama.corp.test/api/tags", "http://llm.corp.test/v1/chat/completions"}
	if got := proxy.requests(); strings.Join(got, ",") != strings.Join(want, ",") {
		t.Fatalf("proxy saw %v, want %v", got, want)
	}

	envProxy := newRecordingProxy(t)
	envProxyURL, _ := url.Parse(envProxy.URL)
	netcfg.SetSystemProxy(func(*http.Request) (*url.URL, error) { return envProxyURL, nil })
	app.ApplyNetworkSettings(model.NetworkSettings{ProxyMode: "off"})
	if _, err := aiConnectionGet(context.Background(), aiConnectionHTTPClient, "http://ollama.corp.test/api/tags", nil); err != nil {
		t.Fatalf("with the proxy off the AI call should keep using the environment proxy: %v", err)
	}
	if got := len(proxy.requests()); got != 2 {
		t.Fatalf("app proxy got %d requests after it was turned off", got)
	}
	if got := envProxy.requests(); len(got) != 1 || got[0] != "http://ollama.corp.test/api/tags" {
		t.Fatalf("environment proxy saw %v", got)
	}
	resp, err = (&http.Client{Transport: sharedHTTPTransport(explicitOff)}).Get(direct.URL)
	if err != nil {
		t.Fatalf("a request set to Off still connects directly: %v", err)
	}
	resp.Body.Close()
	if got := len(envProxy.requests()); got != 1 {
		t.Fatalf("a request set to Off went through the environment proxy")
	}
}

func TestAppProxyDefaultsToSystemProxy(t *testing.T) {
	resetNetworkForTest(t)
	proxy := newRecordingProxy(t)
	proxyURL, _ := url.Parse(proxy.URL)
	netcfg.SetSystemProxy(func(*http.Request) (*url.URL, error) { return proxyURL, nil })
	NewApp().ApplyNetworkSettings(model.NetworkSettings{ProxyMode: "system"})
	if _, err := aiConnectionGet(context.Background(), aiConnectionHTTPClient, "http://lmstudio.corp.test/v1/models", nil); err != nil {
		t.Fatalf("system proxy: %v", err)
	}
	if got := proxy.requests(); len(got) != 1 {
		t.Fatalf("system proxy saw %v", got)
	}
}

func writeTestCertificate(t *testing.T, dir, name string, notAfter time.Time) string {
	t.Helper()
	key, err := rsa.GenerateKey(rand.Reader, 2048)
	if err != nil {
		t.Fatal(err)
	}
	tmpl := &x509.Certificate{
		SerialNumber:          big.NewInt(time.Now().UnixNano()),
		Subject:               pkix.Name{CommonName: name},
		NotBefore:             notAfter.Add(-48 * time.Hour),
		NotAfter:              notAfter,
		IsCA:                  true,
		BasicConstraintsValid: true,
		KeyUsage:              x509.KeyUsageCertSign,
	}
	der, err := x509.CreateCertificate(rand.Reader, tmpl, tmpl, &key.PublicKey, key)
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(dir, name+".pem")
	if err := os.WriteFile(path, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der}), 0o600); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestApplyNetworkSettingsReportsCertificates(t *testing.T) {
	resetNetworkForTest(t)
	dir := t.TempDir()
	now := time.Date(2026, 12, 18, 12, 0, 0, 0, time.UTC)
	prevNow := networkNow
	networkNow = func() time.Time { return now }
	t.Cleanup(func() { networkNow = prevNow })
	valid := writeTestCertificate(t, dir, "Corp Root CA", now.AddDate(5, 0, 0))
	expired := writeTestCertificate(t, dir, "Old Issuing CA", now.AddDate(0, -1, 0))
	managed := writeTestCertificate(t, dir, "Managed Root", now.AddDate(1, 0, 0))
	setAppPolicyForTest(t, appPolicyState{CACertificates: []netcfg.CertificateSource{{Path: managed, Source: netcfg.SourcePolicy}}})

	app := NewApp()
	files := app.ApplyNetworkSettings(model.NetworkSettings{CACertificates: []string{valid, expired, filepath.Join(dir, "gone.pem")}})
	if len(files) != 4 {
		t.Fatalf("files = %+v", files)
	}
	if files[0].Source != netcfg.SourcePolicy || files[0].Certificates[0].Subject != "Managed Root" {
		t.Fatalf("policy entry should come first: %+v", files[0])
	}
	if files[1].Source != netcfg.SourceUser || files[1].Certificates[0].Subject != "Corp Root CA" || files[1].Certificates[0].Expired || files[1].Certificates[0].ExpiresAt != "2031-12-18T12:00:00Z" {
		t.Fatalf("valid entry = %+v", files[1])
	}
	if !files[2].Certificates[0].Expired {
		t.Fatalf("expired entry = %+v", files[2])
	}
	if !strings.Contains(files[3].Error, "not found") || files[3].Certificates == nil {
		t.Fatalf("missing entry = %+v", files[3])
	}
	if got := app.NetworkCertificates(); len(got) != 4 {
		t.Fatalf("NetworkCertificates() = %+v", got)
	}
	if netcfg.RootCAs() == nil {
		t.Fatal("expected the extra roots to be active")
	}

	app.ApplyNetworkSettings(model.NetworkSettings{})
	if got := app.NetworkCertificates(); len(got) != 1 || got[0].Source != netcfg.SourcePolicy {
		t.Fatalf("policy certificates must stay after the user list is cleared: %+v", got)
	}
}

func TestRequestTransportsPickUpAddedCertificates(t *testing.T) {
	resetNetworkForTest(t)
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, "internal api")
	}))
	defer server.Close()
	req := model.HttpRequest{URL: server.URL, ProxyMode: "off", EnableSSLVerification: true}
	if _, err := (&http.Client{Transport: sharedHTTPTransport(req)}).Get(server.URL); err == nil {
		t.Fatal("expected an unknown authority error before the CA is added")
	}
	ca := filepath.Join(t.TempDir(), "corp.pem")
	if err := os.WriteFile(ca, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: server.Certificate().Raw}), 0o600); err != nil {
		t.Fatal(err)
	}
	NewApp().ApplyNetworkSettings(model.NetworkSettings{ProxyMode: "off", CACertificates: []string{ca}})
	resp, err := (&http.Client{Transport: sharedHTTPTransport(req)}).Get(server.URL)
	if err != nil {
		t.Fatalf("request with the added CA: %v", err)
	}
	resp.Body.Close()
}

func TestGlobalSkipTLSVerificationCoversRequestsAndKeepsInternalStrict(t *testing.T) {
	resetNetworkForTest(t)
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = io.WriteString(w, "self-signed")
	}))
	defer server.Close()

	app := NewApp()
	req := model.HttpRequest{URL: server.URL, ProxyMode: "off", EnableSSLVerification: true}
	if _, err := (&http.Client{Transport: sharedHTTPTransport(req)}).Get(server.URL); err == nil {
		t.Fatal("expected certificate error before global skip is enabled")
	}

	app.ApplyNetworkSettings(model.NetworkSettings{ProxyMode: "off", SkipTLSVerification: true})

	resp, err := (&http.Client{Transport: sharedHTTPTransport(req)}).Get(server.URL)
	if err != nil {
		t.Fatalf("API request should skip verification when disabled globally: %v", err)
	}
	resp.Body.Close()

	if _, err := (&http.Client{Transport: appHTTPTransport}).Get(server.URL); err == nil {
		t.Fatal("internal app transport must keep verifying TLS certificates")
	}

	if cfg, err := mqttTLSConfig(req, "localhost"); err != nil || !cfg.InsecureSkipVerify {
		t.Fatalf("mqttTLSConfig should skip verification globally, got cfg=%v err=%v", cfg, err)
	}

	app.ApplyNetworkSettings(model.NetworkSettings{ProxyMode: "off", SkipTLSVerification: false})

	if _, err := (&http.Client{Transport: sharedHTTPTransport(req)}).Get(server.URL); err == nil {
		t.Fatal("expected certificate error after global verification is turned back on")
	}
}
