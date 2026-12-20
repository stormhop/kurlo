package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strings"
	"sync"
	"time"

	secretmgr "github.com/stormhop/kurlo/apps/desktop/internal/secrets"
)

const secretProviderStateFile = "secret-providers.json"

var secretProviderCredentialNames = map[string]bool{
	"token": true, "secretId": true, "accessKeyId": true, "secretAccessKey": true, "sessionToken": true,
	"clientSecret": true, "serviceAccountKey": true, "username": true, "password": true, "mfaCode": true,
	"associationId": true, "associationKey": true,
	"passworkToken": true, "passworkRefreshToken": true, "passworkMasterKey": true,
}

type secretProviderDeviceState struct {
	Version            int                           `json:"version"`
	Trust              map[string]string             `json:"trust"`
	Credentials        map[string]map[string]string  `json:"credentials"`
	CredentialBindings map[string]string             `json:"credentialBindings,omitempty"`
	PassworkLabels     map[string]passworkLabels     `json:"passworkLabels,omitempty"`
	ImportKeys         map[string]secretImportKeyset `json:"importKeys,omitempty"`
}

type secretImportKeyset struct {
	started  time.Time
	Keys     []string `json:"keys"`
	LoadedAt int64    `json:"loadedAt"`
}

func importKeysetKey(workspaceID string, item secretmgr.Import) string {
	return providerStateKey(workspaceID, item.Provider) + "\x00" + item.Path + "\x00" + item.Version
}

type workspaceSecretFiles struct {
	stamp     string
	configs   []secretmgr.ProviderConfig
	passwork  map[string]bool
	problems  []error
	refs      map[secretmgr.Ref]bool
	imports   []secretmgr.Import
	workspace string
}

type linkedSecretService struct {
	root      func() string
	statePath func() string
	manager   *secretmgr.Manager

	mu              sync.Mutex
	dirs            map[string]string
	files           map[string]*workspaceSecretFiles
	state           *secretProviderDeviceState
	stateLoad       error
	mfaCodes        map[string]string
	passworkDevices map[string]*passworkDevice
}

var linkedSecrets = newLinkedSecretService(fileWorkspaceStorePath, func() string {
	return filepath.Join(requestStoreDir(), secretProviderStateFile)
}, secretmgr.SystemEnvironment())

func newLinkedSecretService(root func() string, statePath func() string, env secretmgr.Environment) *linkedSecretService {
	service := &linkedSecretService{root: root, statePath: statePath, dirs: map[string]string{}, files: map[string]*workspaceSecretFiles{}}
	service.manager = secretmgr.NewManager(service, env)
	return service
}

func providerStateKey(workspaceID, providerID string) string {
	return workspaceID + "/" + providerID
}

func passworkCredential(name string) bool {
	return name == "passworkToken" || name == "passworkRefreshToken" || name == "passworkMasterKey"
}

func passworkProviderIDs(providers []map[string]any) map[string]bool {
	ids := map[string]bool{}
	for _, raw := range providers {
		if strings.TrimSpace(stringFromAny(raw["type"])) == secretmgr.TypePasswork {
			ids[strings.TrimSpace(stringFromAny(raw["id"]))] = true
		}
	}
	return ids
}

func passworkBindingFingerprint(config secretmgr.ProviderConfig) string {
	if config.Type != secretmgr.TypePasswork {
		return ""
	}
	address, err := secretmgr.NormalizePassworkAddress(config.Address)
	if err != nil {
		return ""
	}
	return secretmgr.ProviderConfig{
		Type: config.Type, Address: address, Auth: secretmgr.AuthConfig{Method: config.Auth.Method},
	}.Hash()
}

func (s *linkedSecretService) passworkBindingLocked(workspaceID, providerID string) string {
	dir, ok := s.workspaceDir(workspaceID)
	if !ok {
		return ""
	}
	var doc filesystemWorkspaceFile
	if err := readYAMLFile(filepath.Join(dir, fileStoreRootFileName), &doc); err != nil {
		return ""
	}
	workspace, _ := doc.Workspace.(map[string]any)
	if stringValue(workspace, "id") != workspaceID {
		return ""
	}
	var binding string
	for _, raw := range doc.SecretProviders {
		if strings.TrimSpace(stringFromAny(raw["id"])) != providerID {
			continue
		}
		config, err := secretmgr.ParseProvider(raw)
		if err != nil || config.Type != secretmgr.TypePasswork || binding != "" {
			return ""
		}
		binding = passworkBindingFingerprint(config)
	}
	return binding
}

func (state *secretProviderDeviceState) clearPassworkCredentials(key string) {
	delete(state.CredentialBindings, key)
	delete(state.PassworkLabels, key)
	delete(state.Credentials[key], "passworkToken")
	delete(state.Credentials[key], "passworkRefreshToken")
	delete(state.Credentials[key], "passworkMasterKey")
}

func readWorkspaceSecretProviders(workspaceDir string) []map[string]any {
	if workspaceDir == "" {
		return nil
	}
	var doc filesystemWorkspaceFile
	if err := readYAMLFile(filepath.Join(workspaceDir, fileStoreRootFileName), &doc); err != nil {
		return nil
	}
	return doc.SecretProviders
}

func secretProviderDiagnostics(root, workspacePath, workspaceID string, rawProviders []map[string]any, environments []map[string]any) []WorkspaceDiagnostic {
	var diagnostics []WorkspaceDiagnostic
	workspaceFile := filepath.Join(workspacePath, fileStoreRootFileName)
	configs, problems := secretmgr.ParseProviders(rawProviders)
	for _, problem := range problems {
		diagnostics = append(diagnostics, workspaceDiagnostic{scope: "workspace", path: workspaceFile, root: root, message: problem.Error(), workspaceID: workspaceID}.toDiagnostic())
	}
	known := map[string]bool{}
	passwork := passworkProviderIDs(rawProviders)
	for _, config := range configs {
		known[config.ID] = true
	}
	for _, raw := range rawProviders {
		if id := strings.TrimSpace(fmt.Sprint(raw["id"])); id != "" {
			known[id] = true
		}
	}
	for _, environment := range environments {
		name := stringValue(environment, "name")
		path := filepath.Join(workspacePath, fileStoreEnvironmentsDir, stringValue(environment, filesystemNameField)+fileStoreYAMLExt)
		report := func(message string) {
			diagnostics = append(diagnostics, workspaceDiagnostic{scope: "environment", path: path, root: root, workspaceID: workspaceID, message: message}.toDiagnostic())
		}
		imports, invalid := secretmgr.ImportsFromAny(environment["secretSources"])
		if raw, present := environment["secretSources"]; present && raw != nil {
			if _, isList := raw.([]any); !isList {
				report(fmt.Sprintf("secretSources in environment %q must be a list.", name))
			}
		}
		for _, index := range invalid {
			report(fmt.Sprintf("secretSources[%d] in environment %q needs a provider and a path.", index, name))
		}
		owners := map[string]string{}
		for _, item := range imports {
			if passwork[item.Provider] {
				report(fmt.Sprintf("Environment %q: %s", name, passworkImportError(item.Provider).Message))
				continue
			}
			if !known[item.Provider] {
				report(fmt.Sprintf("Environment %q imports %s from secret provider %q, which is not in workspace.yml.", name, item.Path, item.Provider))
			}
			for _, key := range item.Keys {
				variable := item.Variable(key)
				if other, taken := owners[variable]; taken && other != item.String() {
					report(fmt.Sprintf("Environment %q imports %s from both %s and %s; rename one with prefix or remove it from keys.", name, variable, other, item.String()))
					continue
				}
				owners[variable] = item.String()
			}
		}
		rows, _ := environment["values"].([]any)
		for _, rawRow := range rows {
			row, ok := rawRow.(map[string]any)
			if !ok || row["secretRef"] == nil {
				continue
			}
			ref, valid := secretmgr.RefFromMap(row["secretRef"])
			key := stringFromAny(row["key"])
			name := stringValue(environment, "name")
			path := filepath.Join(workspacePath, fileStoreEnvironmentsDir, stringValue(environment, filesystemNameField)+fileStoreYAMLExt)
			switch {
			case !valid:
				diagnostics = append(diagnostics, workspaceDiagnostic{scope: "environment", path: path, root: root, workspaceID: workspaceID,
					message: fmt.Sprintf("Variable %q in environment %q has a secretRef without provider or path.", key, name)}.toDiagnostic())
			case !known[ref.Provider]:
				diagnostics = append(diagnostics, workspaceDiagnostic{scope: "environment", path: path, root: root, workspaceID: workspaceID,
					message: fmt.Sprintf("Variable %q in environment %q links to secret provider %q, which is not in workspace.yml.", key, name, ref.Provider)}.toDiagnostic())
			}
		}
	}
	return diagnostics
}

func (s *linkedSecretService) workspaceDir(workspaceID string) (string, bool) {
	root := s.root()
	if dir, ok := s.dirs[workspaceID]; ok && strings.HasPrefix(dir, root) {
		if _, err := os.Stat(filepath.Join(dir, fileStoreRootFileName)); err == nil {
			return dir, true
		}
	}
	s.dirs = workspaceDirsByID(filepath.Join(root, fileStoreWorkspacesDir))
	dir, ok := s.dirs[workspaceID]
	return dir, ok
}

func workspaceSecretStamp(dir string) string {
	var parts []string
	if info, err := os.Stat(filepath.Join(dir, fileStoreRootFileName)); err == nil {
		parts = append(parts, fmt.Sprintf("w:%d:%d", info.ModTime().UnixNano(), info.Size()))
	}
	envDir := filepath.Join(dir, fileStoreEnvironmentsDir)
	if entries, err := os.ReadDir(envDir); err == nil {
		for _, entry := range entries {
			if entry.IsDir() || !strings.HasSuffix(entry.Name(), fileStoreYAMLExt) {
				continue
			}
			if info, err := entry.Info(); err == nil {
				parts = append(parts, fmt.Sprintf("%s:%d:%d", entry.Name(), info.ModTime().UnixNano(), info.Size()))
			}
		}
	}
	return strings.Join(parts, "|")
}

func (s *linkedSecretService) workspaceFiles(workspaceID string) (*workspaceSecretFiles, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	dir, ok := s.workspaceDir(workspaceID)
	if !ok {
		return nil, fmt.Errorf("workspace %s is not on disk", workspaceID)
	}
	stamp := workspaceSecretStamp(dir)
	if cached, ok := s.files[workspaceID]; ok && cached.stamp == stamp && cached.workspace == dir {
		return cached, nil
	}
	rawProviders := readWorkspaceSecretProviders(dir)
	configs, problems := secretmgr.ParseProviders(rawProviders)
	refs := map[secretmgr.Ref]bool{}
	var imports []secretmgr.Import
	envDir := filepath.Join(dir, fileStoreEnvironmentsDir)
	if entries, err := os.ReadDir(envDir); err == nil {
		for _, entry := range entries {
			if entry.IsDir() || !strings.HasSuffix(entry.Name(), fileStoreYAMLExt) {
				continue
			}
			var doc filesystemEnvironmentFile
			if err := readYAMLFile(filepath.Join(envDir, entry.Name()), &doc); err != nil {
				continue
			}
			environment, _ := doc.Environment.(map[string]any)
			rows, _ := environment["values"].([]any)
			for _, rawRow := range rows {
				if row, ok := rawRow.(map[string]any); ok {
					if ref, valid := secretmgr.RefFromMap(row["secretRef"]); valid {
						refs[ref] = true
					}
				}
			}
			found, _ := secretmgr.ImportsFromAny(environment["secretSources"])
			imports = append(imports, found...)
		}
	}
	files := &workspaceSecretFiles{stamp: stamp, configs: configs, passwork: passworkProviderIDs(rawProviders), problems: problems, refs: refs, imports: imports, workspace: dir}
	s.files[workspaceID] = files
	return files, nil
}

func (s *linkedSecretService) Providers(workspaceID string) ([]secretmgr.ProviderConfig, error) {
	files, err := s.workspaceFiles(workspaceID)
	if err != nil {
		return nil, err
	}
	return files.configs, nil
}

func (s *linkedSecretService) loadStateLocked() *secretProviderDeviceState {
	if s.state != nil {
		return s.state
	}
	state := &secretProviderDeviceState{Version: 1, Trust: map[string]string{}, Credentials: map[string]map[string]string{}}
	s.stateLoad = nil
	if data, err := os.ReadFile(s.statePath()); err == nil {
		plaintext, err := decryptRequestStorePayload(data)
		if err == nil {
			err = json.Unmarshal(plaintext, state)
		}
		if err != nil {
			s.stateLoad = err
			state = &secretProviderDeviceState{Version: 1}
		}
	} else if !errors.Is(err, os.ErrNotExist) {
		s.stateLoad = err
	}
	if state.Trust == nil {
		state.Trust = map[string]string{}
	}
	if state.Credentials == nil {
		state.Credentials = map[string]map[string]string{}
	}
	if state.CredentialBindings == nil {
		state.CredentialBindings = map[string]string{}
	}
	s.state = state
	return state
}

func (state secretProviderDeviceState) clone() *secretProviderDeviceState {
	state.Trust = maps.Clone(state.Trust)
	state.CredentialBindings = maps.Clone(state.CredentialBindings)
	state.Credentials = maps.Clone(state.Credentials)
	for key, values := range state.Credentials {
		state.Credentials[key] = maps.Clone(values)
	}
	state.PassworkLabels = maps.Clone(state.PassworkLabels)
	state.ImportKeys = maps.Clone(state.ImportKeys)
	for key, item := range state.ImportKeys {
		item.Keys = slices.Clone(item.Keys)
		state.ImportKeys[key] = item
	}
	return &state
}

func (s *linkedSecretService) stateForWriteLocked() (*secretProviderDeviceState, error) {
	state := s.loadStateLocked()
	if s.stateLoad == nil {
		return state.clone(), nil
	}
	s.state = nil
	state = s.loadStateLocked()
	if s.stateLoad == nil {
		return state.clone(), nil
	}
	var invalid *json.SyntaxError
	var mismatched *json.UnmarshalTypeError
	if !isRequestStoreAuthenticationError(s.stateLoad) && !errors.As(s.stateLoad, &invalid) && !errors.As(s.stateLoad, &mismatched) {
		return nil, fmt.Errorf("could not read the saved secret provider credentials, so nothing was changed: %w", s.stateLoad)
	}
	if _, err := backupRequestStoreForRecovery(s.statePath()); err != nil {
		return nil, fmt.Errorf("could not back up the unreadable secret provider credentials: %w", err)
	}
	s.stateLoad = nil
	return state.clone(), nil
}

func (s *linkedSecretService) saveStateLocked(state *secretProviderDeviceState) error {
	plaintext, err := json.Marshal(state)
	if err != nil {
		return err
	}
	encrypted, err := encryptRequestStorePayload(plaintext)
	if err != nil {
		return err
	}
	if err := os.MkdirAll(filepath.Dir(s.statePath()), 0o700); err != nil {
		return err
	}
	if err := writeFileAtomicMode(s.statePath(), encrypted, 0o600); err != nil {
		return err
	}
	s.state = state
	s.stateLoad = nil
	return nil
}

func (s *linkedSecretService) updateState(change func(*secretProviderDeviceState)) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	state, err := s.stateForWriteLocked()
	if err != nil {
		return err
	}
	change(state)
	return s.saveStateLocked(state)
}

func (s *linkedSecretService) Trusted(workspaceID string, config secretmgr.ProviderConfig) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	return s.loadStateLocked().Trust[providerStateKey(workspaceID, config.ID)] == config.Hash()
}

func (s *linkedSecretService) trustChanged(workspaceID string, config secretmgr.ProviderConfig) bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	hash, ok := s.loadStateLocked().Trust[providerStateKey(workspaceID, config.ID)]
	return ok && hash != config.Hash()
}

func (s *linkedSecretService) Credentials(workspaceID, providerID string) secretmgr.Credentials {
	s.mu.Lock()
	expected := s.loadStateLocked().CredentialBindings[providerStateKey(workspaceID, providerID)]
	s.mu.Unlock()
	return s.credentialsForBinding(workspaceID, providerID, expected)
}

func (s *linkedSecretService) CredentialsFor(workspaceID string, config secretmgr.ProviderConfig) secretmgr.Credentials {
	expected := passworkBindingFingerprint(config)
	return s.credentialsForBinding(workspaceID, config.ID, expected)
}

func (s *linkedSecretService) credentialsForBinding(workspaceID, providerID, expected string) secretmgr.Credentials {
	key := providerStateKey(workspaceID, providerID)
	return func(name string) (string, bool) {
		s.mu.Lock()
		defer s.mu.Unlock()
		if name == "mfaCode" {
			code, ok := s.mfaCodes[key]
			delete(s.mfaCodes, key)
			return code, ok && code != ""
		}
		state := s.loadStateLocked()
		if passworkCredential(name) && (expected == "" || expected != state.CredentialBindings[key] || expected != s.passworkBindingLocked(workspaceID, providerID)) {
			return "", false
		}
		value, ok := state.Credentials[key][name]
		return value, ok && value != ""
	}
}

func (s *linkedSecretService) trust(workspaceID, providerID string) error {
	config, err := s.manager.Config(workspaceID, providerID)
	if err != nil {
		return err
	}
	return s.updateState(func(state *secretProviderDeviceState) {
		state.Trust[providerStateKey(workspaceID, providerID)] = config.Hash()
	})
}

func (s *linkedSecretService) revokeTrust(workspaceID, providerID string) error {
	err := s.updateState(func(state *secretProviderDeviceState) {
		key := providerStateKey(workspaceID, providerID)
		delete(state.Trust, key)
		delete(state.PassworkLabels, key)
		delete(s.passworkDevices, key)
	})
	s.manager.ForgetProvider(workspaceID, providerID)
	return err
}

func (s *linkedSecretService) setCredential(workspaceID, providerID, name, value string) error {
	if !secretProviderCredentialNames[name] {
		return fmt.Errorf("unknown credential %q", name)
	}
	if problem := secretmgr.CredentialProblem(name, value); problem != "" {
		return fmt.Errorf("%s %s", credentialLabel(name), problem)
	}
	if name == "mfaCode" {
		s.mu.Lock()
		if s.mfaCodes == nil {
			s.mfaCodes = map[string]string{}
		}
		s.mfaCodes[providerStateKey(workspaceID, providerID)] = strings.TrimSpace(value)
		s.mu.Unlock()
		s.manager.ForgetProvider(workspaceID, providerID)
		return nil
	}
	s.mu.Lock()
	key := providerStateKey(workspaceID, providerID)
	var binding string
	if passworkCredential(name) {
		binding = s.passworkBindingLocked(workspaceID, providerID)
		if binding == "" {
			s.mu.Unlock()
			return errors.New("choose a valid Passwork provider in this workspace")
		}
	}
	state, err := s.stateForWriteLocked()
	if err != nil {
		s.mu.Unlock()
		return err
	}
	if binding != "" {
		if state.CredentialBindings[key] != binding {
			state.clearPassworkCredentials(key)
		}
		state.CredentialBindings[key] = binding
		if name == "passworkToken" && state.Credentials[key][name] != value {
			if state.Credentials[key][name] != "" || value == "" {
				delete(state.Credentials[key], "passworkRefreshToken")
			}
			delete(state.PassworkLabels, key)
		}
	}
	if strings.TrimSpace(value) == "" {
		delete(state.Credentials[key], name)
	} else {
		if state.Credentials[key] == nil {
			state.Credentials[key] = map[string]string{}
		}
		if name == "password" {
			state.Credentials[key][name] = value
		} else {
			state.Credentials[key][name] = strings.TrimSpace(value)
		}
	}
	err = s.saveStateLocked(state)
	if err == nil && binding != "" {
		delete(s.passworkDevices, key)
	}
	s.mu.Unlock()
	s.manager.ForgetProvider(workspaceID, providerID)
	return err
}

func (s *linkedSecretService) forgetCredentials(workspaceID, providerID string) error {
	err := s.updateState(func(state *secretProviderDeviceState) {
		key := providerStateKey(workspaceID, providerID)
		delete(state.Credentials, key)
		delete(state.CredentialBindings, key)
		delete(state.PassworkLabels, key)
		delete(s.passworkDevices, key)
	})
	s.manager.ForgetProvider(workspaceID, providerID)
	return err
}

func (s *linkedSecretService) savedCredentialNames(workspaceID, providerID string) []string {
	s.mu.Lock()
	defer s.mu.Unlock()
	var names []string
	key := providerStateKey(workspaceID, providerID)
	state := s.loadStateLocked()
	binding := state.CredentialBindings[key]
	match := binding != "" && binding == s.passworkBindingLocked(workspaceID, providerID)
	for name, value := range state.Credentials[key] {
		if value != "" && (!passworkCredential(name) || match) {
			names = append(names, name)
		}
	}
	sort.Strings(names)
	return names
}

func (s *linkedSecretService) authorize(workspaceID string, refs []secretmgr.Ref) ([]secretmgr.Failure, error) {
	if workspaceID == "" {
		return nil, errors.New("linked secrets need the workspace of the request")
	}
	files, err := s.workspaceFiles(workspaceID)
	if err != nil {
		return nil, err
	}
	var failures []secretmgr.Failure
	for _, ref := range refs {
		if !files.refs[ref] && !files.importsAllow(ref) {
			failures = append(failures, secretmgr.Failure{Ref: ref, Err: &secretmgr.Error{Kind: secretmgr.KindInvalidRef, Provider: ref.Provider,
				Message: "this link is not in any saved environment of the workspace; save the environment and send again"}})
		}
	}
	return failures, nil
}

func passworkImportError(providerID string) *secretmgr.Error {
	return &secretmgr.Error{Kind: secretmgr.KindInvalidRef, Provider: providerID,
		Message: fmt.Sprintf("Passwork provider %q does not support secretSources. Link individual fields with secretRef.", providerID)}
}

func (files *workspaceSecretFiles) importsAllow(ref secretmgr.Ref) bool {
	if files.passwork[ref.Provider] {
		return false
	}
	for _, item := range files.imports {
		if item.Matches(ref) {
			return true
		}
	}
	return false
}

func (s *linkedSecretService) importFields(ctx context.Context, workspaceID string, item secretmgr.Import) ([]string, error) {
	files, err := s.workspaceFiles(workspaceID)
	if err != nil {
		return nil, err
	}
	if files.passwork[item.Provider] {
		return nil, passworkImportError(item.Provider)
	}
	saved := false
	for _, candidate := range files.imports {
		saved = saved || (candidate.Provider == item.Provider && candidate.Path == item.Path && candidate.Version == item.Version)
	}
	if !saved {
		return nil, &secretmgr.Error{Kind: secretmgr.KindInvalidRef, Provider: item.Provider, Message: "this source is not in any saved environment of the workspace"}
	}
	secret, _, err := s.manager.Fetch(ctx, workspaceID, item.Ref(""))
	if err != nil {
		return nil, err
	}
	return secret.FieldNames(), nil
}

func (s *linkedSecretService) importKeys(workspaceID string) map[string]secretImportKeyset {
	s.mu.Lock()
	defer s.mu.Unlock()
	prefix := workspaceID + "/"
	out := map[string]secretImportKeyset{}
	for key, keyset := range s.loadStateLocked().ImportKeys {
		if strings.HasPrefix(key, prefix) {
			out[key] = keyset
		}
	}
	return out
}

func (s *linkedSecretService) rememberImportKeys(workspaceID string, item secretmgr.Import, keys []string, started time.Time) (secretImportKeyset, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	state, err := s.stateForWriteLocked()
	if err != nil {
		return secretImportKeyset{}, err
	}
	if state.ImportKeys == nil {
		state.ImportKeys = map[string]secretImportKeyset{}
	}
	key := importKeysetKey(workspaceID, item)
	previous := state.ImportKeys[key]
	if previous.started.After(started) {
		return previous, nil
	}
	updated := secretImportKeyset{Keys: keys, LoadedAt: time.Now().UnixMilli(), started: started}
	state.ImportKeys[key] = updated
	if err := s.saveStateLocked(state); err != nil {
		return secretImportKeyset{}, err
	}
	return updated, nil
}

func (s *linkedSecretService) resolve(ctx context.Context, workspaceID string, refs []secretmgr.Ref) (map[secretmgr.Ref]string, error) {
	if len(refs) == 0 {
		return map[secretmgr.Ref]string{}, nil
	}
	failures, err := s.authorize(workspaceID, refs)
	if err != nil {
		return nil, err
	}
	if len(failures) > 0 {
		return nil, &secretmgr.ResolveError{Failures: failures}
	}
	return s.manager.Resolve(ctx, workspaceID, refs)
}

func (s *linkedSecretService) clearCache() int {
	return s.manager.ClearCache()
}

func (s *linkedSecretService) resetForTests() {
	s.mu.Lock()
	s.dirs = map[string]string{}
	s.files = map[string]*workspaceSecretFiles{}
	s.passworkDevices = nil
	s.state = nil
	s.mu.Unlock()
	s.manager.ClearCache()
}

func credentialLabel(name string) string {
	switch name {
	case "passworkToken":
		return "The access token"
	case "passworkRefreshToken":
		return "The refresh token"
	case "passworkMasterKey":
		return "The master key"
	case "serviceAccountKey":
		return "The service account key"
	case "accessKeyId":
		return "The access key ID"
	case "secretAccessKey":
		return "The secret access key"
	case "sessionToken":
		return "The session token"
	case "secretId":
		return "The secret_id"
	case "clientSecret":
		return "The client secret"
	case "username":
		return "The user name"
	case "password":
		return "The password"
	case "mfaCode":
		return "The MFA code"
	case "associationId":
		return "The KeePassXC connection name"
	case "associationKey":
		return "The KeePassXC connection key"
	default:
		return "The token"
	}
}
