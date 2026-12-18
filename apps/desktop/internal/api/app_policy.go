package api

import (
	"encoding/json"
	"fmt"
	"io"
	"net/url"
	"os"
	"path"
	"path/filepath"
	goruntime "runtime"
	"strings"

	"github.com/stormhop/kurlo/apps/desktop/internal/netcfg"
)

const (
	disableUpdatesEnvVar   = "KURLO_DISABLE_UPDATES"
	updateURLEnvVar        = "KURLO_UPDATE_URL"
	extraCACertsEnvVar     = "KURLO_EXTRA_CA_CERTS"
	policyFileName         = "policy.json"
	maxPolicyFileBytes     = 64 * 1024
	updateDisabledByEnv    = "env"
	updateDisabledByPolicy = "policy"
)

type appPolicy struct {
	DisableUpdates bool     `json:"disableUpdates"`
	UpdateURL      string   `json:"updateUrl"`
	CACertificates []string `json:"caCertificates"`
}

type appPolicyState struct {
	Disabled        bool
	Source          string
	UpdateURL       string
	UpdateURLSource string
	UpdateURLError  string
	CACertificates  []netcfg.CertificateSource
}

func (s appPolicyState) mirror() *url.URL {
	if s.UpdateURL == "" || s.UpdateURLError != "" {
		return nil
	}
	parsed, err := url.Parse(s.UpdateURL)
	if err != nil {
		return nil
	}
	return parsed
}

var appPolicyOverride func() appPolicyState

func currentAppPolicy() appPolicyState {
	if appPolicyOverride != nil {
		return appPolicyOverride()
	}
	exe, err := os.Executable()
	if err != nil {
		exe = ""
	}
	return resolveAppPolicy(goruntime.GOOS, os.Getenv, exe, runningAppImage(), readPolicyFile)
}

func resolveAppPolicy(
	goos string,
	getenv func(string) string,
	exePath string,
	appImagePath string,
	readFile func(string) ([]byte, error),
) appPolicyState {
	var state appPolicyState
	env := func(key string) string {
		if getenv == nil {
			return ""
		}
		return strings.TrimSpace(getenv(key))
	}
	if envBoolEnabled(env(disableUpdatesEnvVar)) {
		state.Disabled, state.Source = true, updateDisabledByEnv
	}
	if raw := env(updateURLEnvVar); raw != "" {
		state.setUpdateURL(raw, updateDisabledByEnv)
	}
	if raw := env(extraCACertsEnvVar); raw != "" {
		separator := ":"
		if goos == "windows" {
			separator = ";"
		}
		for _, p := range strings.Split(raw, separator) {
			if p = strings.TrimSpace(p); p != "" {
				state.CACertificates = append(state.CACertificates, netcfg.CertificateSource{Path: p, Source: netcfg.SourceEnv})
			}
		}
	}
	if readFile == nil {
		return state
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
		if policy.DisableUpdates && !state.Disabled {
			state.Disabled, state.Source = true, updateDisabledByPolicy
		}
		if raw := strings.TrimSpace(policy.UpdateURL); raw != "" && state.UpdateURLSource == "" {
			state.setUpdateURL(raw, updateDisabledByPolicy)
		}
		for _, p := range policy.CACertificates {
			if p = strings.TrimSpace(p); p != "" {
				state.CACertificates = append(state.CACertificates, netcfg.CertificateSource{Path: policyRelativePath(goos, candidate, p), Source: netcfg.SourcePolicy})
			}
		}
	}
	return state
}

func (s *appPolicyState) setUpdateURL(raw, source string) {
	s.UpdateURL, s.UpdateURLSource = raw, source
	if err := validateUpdateMirrorURL(raw); err != nil {
		s.UpdateURLError = err.Error()
	}
}

func validateUpdateMirrorURL(raw string) error {
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Host == "" {
		return fmt.Errorf("update mirror %q is not a valid URL", raw)
	}
	if parsed.Scheme != "https" {
		return fmt.Errorf("update mirror %q must use https", raw)
	}
	if parsed.User != nil {
		return fmt.Errorf("update mirror URL must not contain credentials")
	}
	if strings.HasSuffix(parsed.Path, "/") || parsed.Path == "" {
		return fmt.Errorf("update mirror %q must point to latest.json", raw)
	}
	return nil
}

func policyRelativePath(goos, policyPath, p string) string {
	if goos == "windows" {
		if len(p) >= 2 && (p[1] == ':' || strings.HasPrefix(p, `\\`)) {
			return p
		}
		if dir := windowsDir(policyPath); dir != "" {
			return dir + `\` + strings.TrimLeft(p, `\/`)
		}
		return p
	}
	if strings.HasPrefix(p, "/") || strings.HasPrefix(p, "~") {
		return p
	}
	if goos == goruntime.GOOS {
		return filepath.Join(filepath.Dir(policyPath), p)
	}
	return path.Join(path.Dir(policyPath), p)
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
			add(path.Join(path.Dir(exePath), policyFileName))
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
			add(path.Join(path.Dir(appImagePath), policyFileName))
		} else if exePath != "" {
			add(path.Join(path.Dir(exePath), policyFileName))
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
