package api

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	goruntime "runtime"
	"strings"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
	"github.com/stormhop/kurlo/apps/desktop/internal/netcfg"
)

func setAppPolicyForTest(t *testing.T, state appPolicyState) {
	t.Helper()
	prev := appPolicyOverride
	appPolicyOverride = func() appPolicyState { return state }
	t.Cleanup(func() { appPolicyOverride = prev })
}

func TestResolveAppPolicyFromEnv(t *testing.T) {
	cases := []struct {
		raw      string
		disabled bool
	}{
		{"1", true},
		{"true", true},
		{"TRUE", true},
		{" yes ", true},
		{"0", false},
		{"false", false},
		{"no", false},
		{"", false},
	}

	for _, tc := range cases {
		got := resolveAppPolicy("linux", func(k string) string {
			if k == disableUpdatesEnvVar {
				return tc.raw
			}
			return ""
		}, "/usr/bin/kurlo", "", nil)
		if got.Disabled != tc.disabled {
			t.Fatalf("raw=%q: got disabled=%v, want %v", tc.raw, got.Disabled, tc.disabled)
		}
		wantSource := ""
		if tc.disabled {
			wantSource = updateDisabledByEnv
		}
		if got.Source != wantSource {
			t.Fatalf("raw=%q: got source=%q, want %q", tc.raw, got.Source, wantSource)
		}
	}
}

func TestPolicyCandidatePathsByPlatform(t *testing.T) {
	darwinBundle := policyCandidatePaths("darwin", nil, "/Applications/Kurlo.app/Contents/MacOS/Kurlo", "")
	wantDarwinBundle := []string{"/Library/Application Support/Kurlo/policy.json"}
	if !reflect.DeepEqual(darwinBundle, wantDarwinBundle) {
		t.Fatalf("darwin bundle paths = %#v, want %#v", darwinBundle, wantDarwinBundle)
	}

	darwinCLI := policyCandidatePaths("darwin", nil, "/opt/kurlo/kurlo", "")
	wantDarwinCLI := []string{"/Library/Application Support/Kurlo/policy.json", "/opt/kurlo/policy.json"}
	if !reflect.DeepEqual(darwinCLI, wantDarwinCLI) {
		t.Fatalf("darwin non-bundle paths = %#v, want %#v", darwinCLI, wantDarwinCLI)
	}

	winPaths := policyCandidatePaths("windows", func(k string) string {
		if k == "ProgramData" {
			return `D:\ProgramData`
		}
		return ""
	}, `C:\Tools\Kurlo\kurlo.exe`, "")
	wantWin := []string{`D:\ProgramData\Kurlo\policy.json`, `C:\Tools\Kurlo\policy.json`}
	if !reflect.DeepEqual(winPaths, wantWin) {
		t.Fatalf("windows paths = %#v, want %#v", winPaths, wantWin)
	}

	linuxAppImage := policyCandidatePaths("linux", nil, "/tmp/.mount_Kurlo/usr/bin/kurlo", "/home/alice/Applications/Kurlo.AppImage")
	wantLinuxAppImage := []string{"/etc/kurlo/policy.json", "/home/alice/Applications/policy.json"}
	if !reflect.DeepEqual(linuxAppImage, wantLinuxAppImage) {
		t.Fatalf("linux AppImage paths = %#v, want %#v", linuxAppImage, wantLinuxAppImage)
	}

	linuxBin := policyCandidatePaths("linux", nil, "/opt/kurlo/kurlo", "")
	wantLinuxBin := []string{"/etc/kurlo/policy.json", "/opt/kurlo/policy.json"}
	if !reflect.DeepEqual(linuxBin, wantLinuxBin) {
		t.Fatalf("linux binary paths = %#v, want %#v", linuxBin, wantLinuxBin)
	}
}

func TestResolveAppPolicyFromFiles(t *testing.T) {
	files := map[string]string{
		"/etc/kurlo/policy.json": `{"disableUpdates": false, "futureFlag": 123}`,
		"/opt/kurlo/policy.json": `{"disableUpdates": true, "unknown": "ignored"}`,
	}
	read := func(path string) ([]byte, error) {
		raw, ok := files[path]
		if !ok {
			return nil, os.ErrNotExist
		}
		return []byte(raw), nil
	}

	got := resolveAppPolicy("linux", nil, "/opt/kurlo/kurlo", "", read)
	if !got.Disabled || got.Source != updateDisabledByPolicy {
		t.Fatalf("got %+v, want disabled by policy", got)
	}

	files["/opt/kurlo/policy.json"] = `{broken json`
	got = resolveAppPolicy("linux", nil, "/opt/kurlo/kurlo", "", read)
	if got.Disabled || got.Source != "" {
		t.Fatalf("broken json should be ignored, got %+v", got)
	}
}

func TestReadPolicyFileFromDisk(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, policyFileName)
	if err := os.WriteFile(path, []byte(`{"disableUpdates": true}`), 0644); err != nil {
		t.Fatal(err)
	}
	got := resolveAppPolicy(goruntime.GOOS, nil, filepath.Join(dir, "kurlo"), "", readPolicyFile)
	if !got.Disabled || got.Source != updateDisabledByPolicy {
		t.Fatalf("got %+v, want disabled by policy", got)
	}

	oversized := append([]byte(`{"disableUpdates": true}`), make([]byte, maxPolicyFileBytes)...)
	for i := len(`{"disableUpdates": true}`); i < len(oversized); i++ {
		oversized[i] = ' '
	}
	if err := os.WriteFile(path, oversized, 0644); err != nil {
		t.Fatal(err)
	}
	got = resolveAppPolicy(goruntime.GOOS, nil, filepath.Join(dir, "kurlo"), "", readPolicyFile)
	if got.Disabled {
		t.Fatalf("oversized policy file should be ignored, got %+v", got)
	}
}

func TestAppUpdatePolicyBlocksCheckAndApply(t *testing.T) {
	prevVersion := appVersion
	appVersion = "3.3.3"
	t.Cleanup(func() { appVersion = prevVersion })

	hits := 0
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hits++
		w.WriteHeader(http.StatusOK)
	}))
	defer server.Close()

	prevClient := updateMetadataHTTPClient
	updateMetadataHTTPClient = server.Client()
	t.Cleanup(func() { updateMetadataHTTPClient = prevClient })

	setAppPolicyForTest(t, appPolicyState{Disabled: true, Source: updateDisabledByPolicy})

	app := NewApp()
	info := app.AppInfo()
	if !info.UpdatesDisabled || info.UpdatesDisabledSource != updateDisabledByPolicy {
		t.Fatalf("AppInfo() = %+v, want UpdatesDisabled=true, source=policy", info)
	}

	result := app.CheckForUpdate()
	if result.Info != nil || result.Error != "" {
		t.Fatalf("CheckForUpdate() = %+v, want empty result", result)
	}
	if hits != 0 {
		t.Fatalf("expected zero HTTP requests when updates are disabled, got %d", hits)
	}

	if errMsg := app.ApplyUpdate(model.UpdateInfo{Version: "9.9.9"}); errMsg != "Updates are disabled by administrator policy." {
		t.Fatalf("ApplyUpdate() = %q, want policy error", errMsg)
	}

	setAppPolicyForTest(t, appPolicyState{Disabled: true, Source: updateDisabledByEnv})
	if errMsg := app.ApplyUpdate(model.UpdateInfo{Version: "9.9.9"}); errMsg != "Updates are disabled by KURLO_DISABLE_UPDATES." {
		t.Fatalf("ApplyUpdate() = %q, want env error", errMsg)
	}
}

func TestResolveAppPolicyMirrorAndCertificates(t *testing.T) {
	files := map[string]string{
		"/etc/kurlo/policy.json": `{"updateUrl": "https://repo.corp.test/kurlo/latest.json", "caCertificates": ["/etc/ssl/corp-root.pem", "certs/issuing.pem", " "]}`,
		"/opt/kurlo/policy.json": `{"updateUrl": "https://portable.test/latest.json", "caCertificates": ["portable.pem"]}`,
	}
	read := func(path string) ([]byte, error) {
		raw, ok := files[path]
		if !ok {
			return nil, os.ErrNotExist
		}
		return []byte(raw), nil
	}

	got := resolveAppPolicy("linux", nil, "/opt/kurlo/kurlo", "", read)
	if got.Disabled || got.UpdateURL != "https://repo.corp.test/kurlo/latest.json" || got.UpdateURLSource != updateDisabledByPolicy || got.UpdateURLError != "" {
		t.Fatalf("mirror = %+v", got)
	}
	wantCerts := []netcfg.CertificateSource{
		{Path: "/etc/ssl/corp-root.pem", Source: netcfg.SourcePolicy},
		{Path: "/etc/kurlo/certs/issuing.pem", Source: netcfg.SourcePolicy},
		{Path: "/opt/kurlo/portable.pem", Source: netcfg.SourcePolicy},
	}
	if !reflect.DeepEqual(got.CACertificates, wantCerts) {
		t.Fatalf("certificates = %#v, want %#v", got.CACertificates, wantCerts)
	}

	env := map[string]string{
		updateURLEnvVar:    "https://env.corp.test/latest.json",
		extraCACertsEnvVar: "/a.pem: /b.pem",
	}
	got = resolveAppPolicy("linux", func(k string) string { return env[k] }, "/opt/kurlo/kurlo", "", read)
	if got.UpdateURL != "https://env.corp.test/latest.json" || got.UpdateURLSource != updateDisabledByEnv {
		t.Fatalf("env mirror should win, got %+v", got)
	}
	if len(got.CACertificates) != 5 || got.CACertificates[0] != (netcfg.CertificateSource{Path: "/a.pem", Source: netcfg.SourceEnv}) || got.CACertificates[1].Path != "/b.pem" {
		t.Fatalf("env certificates = %#v", got.CACertificates)
	}

	winFiles := map[string]string{`C:\ProgramData\Kurlo\policy.json`: `{"caCertificates": ["corp.pem", "D:\\certs\\root.cer", "\\\\share\\ca.pem"]}`}
	got = resolveAppPolicy("windows", func(k string) string {
		if k == extraCACertsEnvVar {
			return `C:\one.pem;C:\two.pem`
		}
		return ""
	}, `C:\Tools\kurlo.exe`, "", func(p string) ([]byte, error) {
		if raw, ok := winFiles[p]; ok {
			return []byte(raw), nil
		}
		return nil, os.ErrNotExist
	})
	wantWin := []string{`C:\one.pem`, `C:\two.pem`, `C:\ProgramData\Kurlo\corp.pem`, `D:\certs\root.cer`, `\\share\ca.pem`}
	var gotWin []string
	for _, c := range got.CACertificates {
		gotWin = append(gotWin, c.Path)
	}
	if !reflect.DeepEqual(gotWin, wantWin) {
		t.Fatalf("windows certificates = %#v, want %#v", gotWin, wantWin)
	}

	for raw, want := range map[string]string{
		"http://repo.corp.test/latest.json":          "must use https",
		"https://user:pw@repo.corp.test/latest.json": "must not contain credentials",
		"https://repo.corp.test/kurlo/":              "must point to latest.json",
		"repo.corp.test/latest.json":                 "not a valid URL",
	} {
		files["/etc/kurlo/policy.json"] = `{"updateUrl": "` + raw + `"}`
		got = resolveAppPolicy("linux", nil, "/usr/bin/kurlo", "", read)
		if !strings.Contains(got.UpdateURLError, want) || got.mirror() != nil {
			t.Fatalf("updateUrl %q: got %+v, want error containing %q", raw, got, want)
		}
	}
}
