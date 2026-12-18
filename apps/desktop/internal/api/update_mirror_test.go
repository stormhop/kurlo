package api

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"encoding/pem"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"

	"aead.dev/minisign"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
	"github.com/stormhop/kurlo/apps/desktop/internal/netcfg"
)

type mirrorRoundTripper func(*http.Request) (*http.Response, error)

func (f mirrorRoundTripper) RoundTrip(r *http.Request) (*http.Response, error) { return f(r) }

type updateMirrorFixture struct {
	server    *httptest.Server
	url       string
	caPath    string
	hits      atomic.Int32
	signature []byte
	payload   []byte
	private   minisign.PrivateKey
}

func newUpdateMirrorFixture(t *testing.T, version string) *updateMirrorFixture {
	t.Helper()
	publicKey, privateKey, err := minisign.GenerateKey(rand.Reader)
	if err != nil {
		t.Fatal(err)
	}
	rawPublicKey, err := publicKey.MarshalText()
	if err != nil {
		t.Fatal(err)
	}
	prevKey := updatePublicKey
	updatePublicKey = string(rawPublicKey)
	prevVersion := appVersion
	appVersion = "3.3.3"
	prevTrusted := trustedReleaseURLOverride
	trustedReleaseURLOverride = nil
	t.Cleanup(func() {
		updatePublicKey = prevKey
		appVersion = prevVersion
		trustedReleaseURLOverride = prevTrusted
		netcfg.Reset()
		resetAppliedCertificates()
		httpTransports.closeAll()
	})

	f := &updateMirrorFixture{payload: []byte("kurlo " + version + " binary"), private: privateKey}
	f.sign("kurlo v" + version + " kurlo-test-asset")
	sum := sha256.Sum256(f.payload)
	githubURL := "https://github.com/stormhop/kurlo/releases/download/v" + version + "/kurlo-test-asset"
	manifest := updateManifest{
		Version: version,
		Platforms: map[string]updatePlatform{
			platformKey(): {URL: githubURL, SHA256: hex.EncodeToString(sum[:]), Signature: githubURL + ".minisig"},
		},
	}
	manifestJSON, err := json.Marshal(manifest)
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/kurlo/latest.json", func(w http.ResponseWriter, r *http.Request) {
		f.hits.Add(1)
		_, _ = w.Write(manifestJSON)
	})
	mux.HandleFunc("/kurlo/kurlo-test-asset", func(w http.ResponseWriter, r *http.Request) {
		f.hits.Add(1)
		_, _ = w.Write(f.payload)
	})
	mux.HandleFunc("/kurlo/kurlo-test-asset.minisig", func(w http.ResponseWriter, r *http.Request) {
		f.hits.Add(1)
		_, _ = w.Write(f.signature)
	})
	f.server = httptest.NewTLSServer(mux)
	t.Cleanup(f.server.Close)
	f.url = f.server.URL + "/kurlo/latest.json"
	f.caPath = filepath.Join(t.TempDir(), "corp-root.pem")
	if err := os.WriteFile(f.caPath, pem.EncodeToMemory(&pem.Block{Type: "CERTIFICATE", Bytes: f.server.Certificate().Raw}), 0o600); err != nil {
		t.Fatal(err)
	}
	return f
}

func (f *updateMirrorFixture) sign(trustedComment string) {
	reader := minisign.NewReader(bytes.NewReader(f.payload))
	_, _ = io.Copy(io.Discard, reader)
	f.signature = reader.SignWithComments(f.private, trustedComment, "signature from minisign secret key")
}

func (f *updateMirrorFixture) policy(withCA bool) appPolicyState {
	state := appPolicyState{UpdateURL: f.url, UpdateURLSource: updateDisabledByPolicy}
	if withCA {
		state.CACertificates = []netcfg.CertificateSource{{Path: f.caPath, Source: netcfg.SourcePolicy}}
	}
	return state
}

func TestUpdateMirrorServesManifestAssetsAndSignatures(t *testing.T) {
	f := newUpdateMirrorFixture(t, "9.9.9")
	setAppPolicyForTest(t, f.policy(true))
	files := applyCertificateSources(nil)
	if len(files) != 1 || files[0].Source != netcfg.SourcePolicy || files[0].Error != "" {
		t.Fatalf("policy CA not loaded: %+v", files)
	}

	app := NewApp()
	if info := app.AppInfo(); info.UpdateMirror != f.url || info.UpdateMirrorSource != updateDisabledByPolicy || info.UpdateMirrorError != "" {
		t.Fatalf("AppInfo() = %+v, want the mirror", info)
	}
	result := app.CheckForUpdate()
	if result.Error != "" || result.Info == nil || result.Info.Version != "9.9.9" {
		t.Fatalf("CheckForUpdate() = %+v", result)
	}
	info := result.Info
	if info.DownloadURL != f.server.URL+"/kurlo/kurlo-test-asset" || info.SignatureURL != f.server.URL+"/kurlo/kurlo-test-asset.minisig" {
		t.Fatalf("asset URLs not rewritten to the mirror: %s %s", info.DownloadURL, info.SignatureURL)
	}

	github, _ := url.Parse("https://github.com/stormhop/kurlo/releases/download/v9.9.9/kurlo-test-asset")
	if isTrustedReleaseURL(github) {
		t.Fatal("GitHub must not be trusted while a mirror is configured")
	}

	ctx := context.Background()
	tmp, err := downloadUpdateAsset(ctx, info.DownloadURL)
	if err != nil {
		t.Fatalf("download from mirror: %v", err)
	}
	defer os.Remove(tmp)
	if err := verifySHA256(tmp, info.SHA256); err != nil {
		t.Fatal(err)
	}
	if err := verifyReleaseSignature(ctx, tmp, info.SignatureURL, info.Version); err != nil {
		t.Fatalf("signature from mirror: %v", err)
	}

	f.sign("kurlo v3.0.0 kurlo-test-asset")
	if err := verifyReleaseSignature(ctx, tmp, info.SignatureURL, info.Version); !errors.Is(err, errUpdateSignatureMismatch) {
		t.Fatalf("an older signed release must not pass as %s, got %v", info.Version, err)
	}
}

func TestUpdateMirrorNeedsTheInternalCertificateAuthority(t *testing.T) {
	f := newUpdateMirrorFixture(t, "9.9.9")
	setAppPolicyForTest(t, f.policy(false))
	applyCertificateSources(nil)

	result := NewApp().CheckForUpdate()
	if result.Info != nil || !strings.Contains(result.Error, "secure connection") {
		t.Fatalf("CheckForUpdate() = %+v, want a TLS error without the CA", result)
	}

	applyCertificateSources([]string{f.caPath})
	result = NewApp().CheckForUpdate()
	if result.Error != "" || result.Info == nil {
		t.Fatalf("CheckForUpdate() with a user CA = %+v", result)
	}
}

func TestInvalidUpdateMirrorNeverFallsBackToGitHub(t *testing.T) {
	f := newUpdateMirrorFixture(t, "9.9.9")
	var githubHits atomic.Int32
	prevClient := updateMetadataHTTPClient
	updateMetadataHTTPClient = &http.Client{Transport: mirrorRoundTripper(func(*http.Request) (*http.Response, error) {
		githubHits.Add(1)
		return nil, errors.New("network disabled in test")
	})}
	t.Cleanup(func() { updateMetadataHTTPClient = prevClient })

	state := resolveAppPolicy("linux", func(key string) string {
		if key == updateURLEnvVar {
			return "http://" + strings.TrimPrefix(f.url, "https://")
		}
		return ""
	}, "/opt/kurlo/kurlo", "", nil)
	if !strings.Contains(state.UpdateURLError, "must use https") || state.mirror() != nil {
		t.Fatalf("state = %+v", state)
	}
	setAppPolicyForTest(t, state)

	app := NewApp()
	if info := app.AppInfo(); info.UpdateMirrorError == "" {
		t.Fatalf("AppInfo() = %+v, want the mirror error", info)
	}
	result := app.CheckForUpdate()
	if !strings.Contains(result.Error, "must use https") {
		t.Fatalf("CheckForUpdate() = %+v", result)
	}
	if msg := app.ApplyUpdate(model.UpdateInfo{Version: "9.9.9"}); !strings.Contains(msg, "must use https") {
		t.Fatalf("ApplyUpdate() = %q", msg)
	}
	if githubHits.Load() != 0 || f.hits.Load() != 0 {
		t.Fatalf("expected no requests, got github=%d mirror=%d", githubHits.Load(), f.hits.Load())
	}
}

func TestDisabledUpdatesWinOverTheMirror(t *testing.T) {
	f := newUpdateMirrorFixture(t, "9.9.9")
	state := f.policy(true)
	state.Disabled, state.Source = true, updateDisabledByPolicy
	setAppPolicyForTest(t, state)
	app := NewApp()
	if info := app.AppInfo(); info.UpdateMirror != "" || !info.UpdatesDisabled {
		t.Fatalf("AppInfo() = %+v", info)
	}
	if result := app.CheckForUpdate(); result.Info != nil || result.Error != "" {
		t.Fatalf("CheckForUpdate() = %+v", result)
	}
	if err := repairStaleBundle(context.Background()); err != nil {
		t.Fatal(err)
	}
	if f.hits.Load() != 0 {
		t.Fatalf("expected no mirror requests, got %d", f.hits.Load())
	}
}

func TestMirrorAssetURL(t *testing.T) {
	mirror, _ := url.Parse("https://repo.corp.test/kurlo/latest.json")
	cases := map[string]string{
		"https://github.com/stormhop/kurlo/releases/download/v4.0.0/kurlo-linux-amd64": "https://repo.corp.test/kurlo/kurlo-linux-amd64",
		"kurlo-4.0.0-linux-amd64.AppImage":                                             "https://repo.corp.test/kurlo/kurlo-4.0.0-linux-amd64.AppImage",
		"/artifacts/v4.0.0/kurlo-linux-amd64":                                          "https://repo.corp.test/artifacts/v4.0.0/kurlo-linux-amd64",
		"https://repo.corp.test/other/kurlo-linux-amd64.minisig":                       "https://repo.corp.test/other/kurlo-linux-amd64.minisig",
		"https://github.com/stormhop/kurlo/releases/download/v4.0.0/kurlo%20app.zip":   "https://repo.corp.test/kurlo/kurlo%20app.zip",
		"": "",
	}
	for raw, want := range cases {
		if got := mirrorAssetURL(mirror, raw); got != want {
			t.Errorf("mirrorAssetURL(%q) = %q, want %q", raw, got, want)
		}
	}
	if got := mirrorAssetURL(nil, " https://github.com/a "); got != "https://github.com/a" {
		t.Errorf("without a mirror got %q", got)
	}
}

func TestSignatureNamesVersion(t *testing.T) {
	if !signatureNamesVersion("kurlo v4.1.0-rc.1 kurlo-linux-amd64", "4.1.0-rc.1") {
		t.Fatal("expected RC version to match")
	}
	for _, comment := range []string{"kurlo v4.1.0 kurlo-linux-amd64", "kurlo v4.1.0-rc.10 x", "timestamp:1 file:kurlo", ""} {
		if signatureNamesVersion(comment, "4.1.0-rc.1") {
			t.Fatalf("comment %q must not match", comment)
		}
	}
}
