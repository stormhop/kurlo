package api

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	goruntime "runtime"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func setUpdatePolicyForTest(t *testing.T, state updatePolicyState) {
	t.Helper()
	prev := updatePolicyOverride
	updatePolicyOverride = func() updatePolicyState { return state }
	t.Cleanup(func() { updatePolicyOverride = prev })
}

func TestResolveUpdatePolicyFromEnv(t *testing.T) {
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
		got := resolveUpdatePolicy("linux", func(k string) string {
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

func TestResolveUpdatePolicyFromFiles(t *testing.T) {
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

	got := resolveUpdatePolicy("linux", nil, "/opt/kurlo/kurlo", "", read)
	if !got.Disabled || got.Source != updateDisabledByPolicy {
		t.Fatalf("got %+v, want disabled by policy", got)
	}

	files["/opt/kurlo/policy.json"] = `{broken json`
	got = resolveUpdatePolicy("linux", nil, "/opt/kurlo/kurlo", "", read)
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
	got := resolveUpdatePolicy(goruntime.GOOS, nil, filepath.Join(dir, "kurlo"), "", readPolicyFile)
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
	got = resolveUpdatePolicy(goruntime.GOOS, nil, filepath.Join(dir, "kurlo"), "", readPolicyFile)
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

	setUpdatePolicyForTest(t, updatePolicyState{Disabled: true, Source: updateDisabledByPolicy})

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

	setUpdatePolicyForTest(t, updatePolicyState{Disabled: true, Source: updateDisabledByEnv})
	if errMsg := app.ApplyUpdate(model.UpdateInfo{Version: "9.9.9"}); errMsg != "Updates are disabled by KURLO_DISABLE_UPDATES." {
		t.Fatalf("ApplyUpdate() = %q, want env error", errMsg)
	}
}
