package api

import (
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"crypto/tls"
	"crypto/x509"
	"crypto/x509/pkix"
	"encoding/pem"
	"math/big"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"github.com/gorilla/websocket"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
	"software.sslmate.com/src/go-pkcs12"
)

func issueCert(t *testing.T, commonName string) (certPEM, keyPEM []byte, cert tls.Certificate) {
	t.Helper()
	key, err := ecdsa.GenerateKey(elliptic.P256(), rand.Reader)
	if err != nil {
		t.Fatalf("generate key: %v", err)
	}
	template := x509.Certificate{
		SerialNumber: big.NewInt(time.Now().UnixNano()),
		Subject:      pkix.Name{CommonName: commonName},
		NotBefore:    time.Now().Add(-time.Hour),
		NotAfter:     time.Now().Add(time.Hour),
		KeyUsage:     x509.KeyUsageDigitalSignature | x509.KeyUsageCertSign,
		ExtKeyUsage:  []x509.ExtKeyUsage{x509.ExtKeyUsageClientAuth, x509.ExtKeyUsageServerAuth},
		DNSNames:     []string{"127.0.0.1", "localhost"},
		IsCA:         true,
	}
	der, err := x509.CreateCertificate(rand.Reader, &template, &template, &key.PublicKey, key)
	if err != nil {
		t.Fatalf("create cert: %v", err)
	}
	keyDER, err := x509.MarshalPKCS8PrivateKey(key)
	if err != nil {
		t.Fatalf("marshal key: %v", err)
	}
	certPEM = pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: der})
	keyPEM = pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: keyDER})
	pair, err := tls.X509KeyPair(certPEM, keyPEM)
	if err != nil {
		t.Fatalf("keypair: %v", err)
	}
	return certPEM, keyPEM, pair
}

func writeTemp(t *testing.T, dir, name string, data []byte) string {
	t.Helper()
	path := filepath.Join(dir, name)
	if err := os.WriteFile(path, data, 0o600); err != nil {
		t.Fatalf("write %s: %v", name, err)
	}
	return path
}

func mTLSServer(t *testing.T, clientCA *x509.CertPool) *httptest.Server {
	t.Helper()
	server := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusOK)
		_, _ = w.Write([]byte("client=" + r.TLS.PeerCertificates[0].Subject.CommonName))
	}))
	server.TLS = &tls.Config{
		ClientAuth: tls.RequireAndVerifyClientCert,
		ClientCAs:  clientCA,
		MinVersion: tls.VersionTLS12,
	}
	server.StartTLS()
	t.Cleanup(server.Close)
	return server
}

func mTLSTestRequest(url, certPath, keyPath string) model.HttpRequest {
	return model.HttpRequest{
		Method:                http.MethodGet,
		URL:                   url,
		FollowRedirects:       true,
		TimeoutMs:             5000,
		HTTPVersion:           "auto",
		EnableSSLVerification: false,
		MaxRedirects:          10,
		ClientCertPath:        certPath,
		ClientKeyPath:         keyPath,
	}
}

func TestClientCertificateIsPresentedForMutualTLS(t *testing.T) {
	clientCerts = newClientCertCache()
	httpTransports.closeAll()
	t.Cleanup(httpTransports.closeAll)

	certPEM, keyPEM, clientCert := issueCert(t, "stormhop")
	pool := x509.NewCertPool()
	pool.AddCert(clientCert.Leaf)
	server := mTLSServer(t, pool)

	dir := t.TempDir()
	certPath := writeTemp(t, dir, "client.crt", certPEM)
	keyPath := writeTemp(t, dir, "client.key", keyPEM)

	resp := NewApp().SendRequest(mTLSTestRequest(server.URL, certPath, keyPath))
	if resp.Error != "" {
		t.Fatalf("mTLS request failed: %s", resp.Error)
	}
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("expected 200, got %d", resp.StatusCode)
	}
	if resp.Body != "client=stormhop" {
		t.Fatalf("server did not see the client cert: %q", resp.Body)
	}
}

func TestReplacedClientCertificateFileIsPickedUpWithoutRestart(t *testing.T) {
	clientCerts = newClientCertCache()
	httpTransports.closeAll()
	t.Cleanup(httpTransports.closeAll)

	oldCertPEM, oldKeyPEM, oldCert := issueCert(t, "old-client")
	newCertPEM, newKeyPEM, newCert := issueCert(t, "new-client")
	pool := x509.NewCertPool()
	pool.AddCert(oldCert.Leaf)
	pool.AddCert(newCert.Leaf)
	server := mTLSServer(t, pool)

	dir := t.TempDir()
	certPath := writeTemp(t, dir, "client.crt", oldCertPEM)
	keyPath := writeTemp(t, dir, "client.key", oldKeyPEM)
	app := NewApp()

	if resp := app.SendRequest(mTLSTestRequest(server.URL, certPath, keyPath)); resp.Body != "client=old-client" {
		t.Fatalf("first request should present the old cert, got %q %s", resp.Body, resp.Error)
	}

	writeTemp(t, dir, "client.crt", newCertPEM)
	writeTemp(t, dir, "client.key", newKeyPEM)
	later := time.Now().Add(time.Second)
	for _, path := range []string{certPath, keyPath} {
		if err := os.Chtimes(path, later, later); err != nil {
			t.Fatalf("touch %s: %v", path, err)
		}
	}

	if resp := app.SendRequest(mTLSTestRequest(server.URL, certPath, keyPath)); resp.Body != "client=new-client" {
		t.Fatalf("a replaced cert file should be used, got %q %s", resp.Body, resp.Error)
	}
}

func TestMutualTLSServerRejectsRequestWithoutCert(t *testing.T) {
	_, _, clientCert := issueCert(t, "stormhop")
	pool := x509.NewCertPool()
	pool.AddCert(clientCert.Leaf)
	server := mTLSServer(t, pool)

	req := mTLSTestRequest(server.URL, "", "")
	resp := NewApp().SendRequest(req)
	if resp.Error == "" {
		t.Fatal("expected the handshake to be rejected without a client cert")
	}
}

func TestClientCertificateMissingFileReportsClearError(t *testing.T) {
	clientCerts = newClientCertCache()
	resp := NewApp().SendRequest(mTLSTestRequest("https://example.com", "/no/such/cert.pem", "/no/such/key.pem"))
	if resp.Error == "" {
		t.Fatal("expected an error for a missing certificate file")
	}
	if !containsSubstr(resp.Error, "client certificate") {
		t.Fatalf("expected a client-certificate error, got %q", resp.Error)
	}
}

func TestClientCertificateEncryptedKeyNeedsPassword(t *testing.T) {
	clientCerts = newClientCertCache()
	dir := t.TempDir()
	certPEM, keyPEM, _ := issueCert(t, "enc-client")

	block, _ := pem.Decode(keyPEM)
	//nolint:staticcheck
	encBlock, err := x509.EncryptPEMBlock(rand.Reader, block.Type, block.Bytes, []byte("s3cret"), x509.PEMCipherAES256)
	if err != nil {
		t.Fatalf("encrypt key: %v", err)
	}
	encKeyPEM := pem.EncodeToMemory(encBlock)

	certPath := writeTemp(t, dir, "client.crt", certPEM)
	keyPath := writeTemp(t, dir, "client.key", encKeyPEM)

	noPass := mTLSTestRequest("https://example.com", certPath, keyPath)
	if msg := validateClientCertificate(noPass); !containsSubstr(msg, "password") {
		t.Fatalf("expected a password hint, got %q", msg)
	}

	clientCerts = newClientCertCache()
	wrong := noPass
	wrong.ClientKeyPassword = "nope"
	if msg := validateClientCertificate(wrong); msg == "" {
		t.Fatal("expected a wrong-password error")
	}

	clientCerts = newClientCertCache()
	right := noPass
	right.ClientKeyPassword = "s3cret"
	if msg := validateClientCertificate(right); msg != "" {
		t.Fatalf("expected the encrypted key to load with the right password, got %q", msg)
	}
}

func TestTransportKeySeparatesClientCertificates(t *testing.T) {
	base := mTLSTestRequest("https://example.com", "/certs/a.pem", "/certs/a.key")
	other := mTLSTestRequest("https://example.com", "/certs/b.pem", "/certs/b.key")
	none := mTLSTestRequest("https://example.com", "", "")

	if newTransportKey(base) == newTransportKey(other) {
		t.Fatal("expected different transport keys for different client certs")
	}
	if newTransportKey(base) == newTransportKey(none) {
		t.Fatal("expected a cert-bearing request to differ from one without a cert")
	}
	if newTransportKey(base) != newTransportKey(base) {
		t.Fatal("expected identical requests to share a transport key")
	}
}

func containsSubstr(haystack, needle string) bool {
	return len(needle) == 0 || (len(haystack) >= len(needle) && indexOf(haystack, needle) >= 0)
}

func indexOf(haystack, needle string) int {
	for i := 0; i+len(needle) <= len(haystack); i++ {
		if haystack[i:i+len(needle)] == needle {
			return i
		}
	}
	return -1
}

func TestPKCS12ClientCertificates(t *testing.T) {
	_, _, leaf := issueCert(t, "pfx-client")
	_, _, issuer := issueCert(t, "pfx-ca")
	issuerTemplate := *issuer.Leaf
	issuerTemplate.BasicConstraintsValid = true
	issuerTemplate.IsCA = true
	issuerDER, err := x509.CreateCertificate(rand.Reader, &issuerTemplate, &issuerTemplate, issuer.Leaf.PublicKey, issuer.PrivateKey)
	if err != nil {
		t.Fatal(err)
	}
	issuer.Leaf, err = x509.ParseCertificate(issuerDER)
	if err != nil {
		t.Fatal(err)
	}
	template := *leaf.Leaf
	template.Issuer = issuer.Leaf.Subject
	der, err := x509.CreateCertificate(rand.Reader, &template, issuer.Leaf, leaf.Leaf.PublicKey, issuer.PrivateKey)
	if err != nil {
		t.Fatal(err)
	}
	leaf.Leaf, err = x509.ParseCertificate(der)
	if err != nil {
		t.Fatal(err)
	}
	pool := x509.NewCertPool()
	pool.AddCert(issuer.Leaf)
	server := mTLSServer(t, pool)
	t.Cleanup(httpTransports.closeAll)
	for _, tc := range []struct {
		name, password, extension string
		encoder                   *pkcs12.Encoder
	}{
		{"modern", "secret", ".pfx", pkcs12.Modern},
		{"legacy", "secret", ".p12", pkcs12.Legacy},
		{"empty-password", "", ".p12", pkcs12.Modern},
		{"content-detection", "secret", ".bin", pkcs12.Modern},
	} {
		t.Run(tc.name, func(t *testing.T) {
			data, err := tc.encoder.Encode(leaf.PrivateKey, leaf.Leaf, []*x509.Certificate{issuer.Leaf}, tc.password)
			if err != nil {
				t.Fatal(err)
			}
			path := writeTemp(t, t.TempDir(), "client"+tc.extension, data)
			config := clientCertConfig{certPath: path, password: tc.password}
			loaded, err := loadClientCertificate(config)
			if err != nil {
				t.Fatal(err)
			}
			if len(loaded.Certificate) != 2 {
				t.Fatalf("expected client and issuer, got %d certificates", len(loaded.Certificate))
			}
			req := mTLSTestRequest(server.URL, path, "")
			req.ClientKeyPassword = tc.password
			response := NewApp().SendRequest(req)
			if response.Error != "" || response.Body != "client=pfx-client" {
				t.Fatalf("mTLS failed: %+v", response)
			}
			config.password = "wrong-password"
			if _, err := loadClientCertificate(config); err == nil || !strings.Contains(err.Error(), "password") {
				t.Fatalf("expected password error, got %v", err)
			}
		})
	}
	t.Run("invalid-container", func(t *testing.T) {
		path := writeTemp(t, t.TempDir(), "invalid.pfx", []byte("broken"))
		if _, err := loadClientCertificate(clientCertConfig{certPath: path}); err == nil {
			t.Fatal("invalid PFX was accepted")
		}
	})
}

func TestClientCertificateIsPresentedOverSecureWebSocket(t *testing.T) {
	clientCerts = newClientCertCache()
	certPEM, keyPEM, clientCert := issueCert(t, "ws-client")
	pool := x509.NewCertPool()
	pool.AddCert(clientCert.Leaf)
	upgrader := websocket.Upgrader{}
	server := httptest.NewUnstartedServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		conn, err := upgrader.Upgrade(w, r, nil)
		if err != nil {
			return
		}
		defer conn.Close()
		_, _, _ = conn.ReadMessage()
	}))
	server.TLS = &tls.Config{ClientAuth: tls.RequireAndVerifyClientCert, ClientCAs: pool, MinVersion: tls.VersionTLS12}
	server.StartTLS()
	t.Cleanup(server.Close)

	dir := t.TempDir()
	req := model.HttpRequest{
		URL:            "wss" + strings.TrimPrefix(server.URL, "https"),
		ClientCertPath: writeTemp(t, dir, "client.crt", certPEM),
		ClientKeyPath:  writeTemp(t, dir, "client.key", keyPEM),
	}
	manager := newWebSocketManager(nil)
	em := newWSTestEmitter()
	manager.connectWithCallbacks(t.Context(), "wss-mtls", req, em.callbacks())
	defer manager.disconnect("wss-mtls")
	if open := waitWSOpen(t, em.opens); !strings.HasPrefix(open.URL, "wss://") {
		t.Fatalf("unexpected open event: %+v", open)
	}
}
