package api

import (
	"encoding/json"
	"io"
	"os"
	"path/filepath"
	goruntime "runtime"
	"strings"
)

const (
	disableUpdatesEnvVar   = "KURLO_DISABLE_UPDATES"
	policyFileName         = "policy.json"
	maxPolicyFileBytes     = 64 * 1024
	updateDisabledByEnv    = "env"
	updateDisabledByPolicy = "policy"
)

type appPolicy struct {
	DisableUpdates bool `json:"disableUpdates"`
}

type updatePolicyState struct {
	Disabled bool
	Source   string
}

var updatePolicyOverride func() updatePolicyState

func currentUpdatePolicy() updatePolicyState {
	if updatePolicyOverride != nil {
		return updatePolicyOverride()
	}
	exe, err := os.Executable()
	if err != nil {
		exe = ""
	}
	return resolveUpdatePolicy(goruntime.GOOS, os.Getenv, exe, runningAppImage(), readPolicyFile)
}

func resolveUpdatePolicy(
	goos string,
	getenv func(string) string,
	exePath string,
	appImagePath string,
	readFile func(string) ([]byte, error),
) updatePolicyState {
	if getenv != nil && envBoolEnabled(getenv(disableUpdatesEnvVar)) {
		return updatePolicyState{Disabled: true, Source: updateDisabledByEnv}
	}
	if readFile == nil {
		return updatePolicyState{}
	}
	for _, candidate := range policyCandidatePaths(goos, getenv, exePath, appImagePath) {
		data, err := readFile(candidate)
		if err != nil || len(data) == 0 {
			continue
		}
		var policy appPolicy
		if err := json.Unmarshal(data, &policy); err != nil {
			continue
		}
		if policy.DisableUpdates {
			return updatePolicyState{Disabled: true, Source: updateDisabledByPolicy}
		}
	}
	return updatePolicyState{}
}

func envBoolEnabled(raw string) bool {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "1", "true", "yes":
		return true
	default:
		return false
	}
}

func policyCandidatePaths(goos string, getenv func(string) string, exePath, appImagePath string) []string {
	var paths []string
	add := func(p string) {
		p = strings.TrimSpace(p)
		if p == "" {
			return
		}
		for _, existing := range paths {
			if existing == p {
				return
			}
		}
		paths = append(paths, p)
	}

	switch goos {
	case "darwin":
		add("/Library/Application Support/Kurlo/" + policyFileName)
		if exePath != "" && !strings.Contains(exePath, ".app/Contents/MacOS/") {
			add(filepath.Join(filepath.Dir(exePath), policyFileName))
		}
	case "windows":
		programData := ""
		if getenv != nil {
			programData = strings.TrimSpace(getenv("ProgramData"))
		}
		if programData == "" {
			programData = `C:\ProgramData`
		}
		add(strings.TrimRight(programData, `\/`) + `\Kurlo\` + policyFileName)
		if exePath != "" {
			if dir := windowsDir(exePath); dir != "" {
				add(dir + `\` + policyFileName)
			}
		}
	default:
		add("/etc/kurlo/" + policyFileName)
		if appImagePath != "" {
			add(filepath.Join(filepath.Dir(appImagePath), policyFileName))
		} else if exePath != "" {
			add(filepath.Join(filepath.Dir(exePath), policyFileName))
		}
	}

	return paths
}

func windowsDir(p string) string {
	trimmed := strings.TrimRight(strings.TrimSpace(p), `\/`)
	idx := strings.LastIndexAny(trimmed, `\/`)
	if idx <= 0 {
		return ""
	}
	return trimmed[:idx]
}

func readPolicyFile(path string) ([]byte, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, maxPolicyFileBytes+1))
	if err != nil {
		return nil, err
	}
	if len(data) > maxPolicyFileBytes {
		return nil, os.ErrInvalid
	}
	return data, nil
}

func updateDisabledMessage(source string) string {
	if source == updateDisabledByEnv {
		return "Updates are disabled by KURLO_DISABLE_UPDATES."
	}
	return "Updates are disabled by administrator policy."
}
