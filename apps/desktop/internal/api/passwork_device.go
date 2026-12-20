package api

import (
	"errors"
	"maps"
	"strings"

	secretmgr "github.com/stormhop/kurlo/apps/desktop/internal/secrets"
)

type passworkLabels struct {
	Language string            `json:"language,omitempty"`
	Items    map[string]string `json:"items,omitempty"`
}

type passworkDevice struct {
	secretmgr.PassworkDevice
	binding string
	labels  passworkLabels
}

func (s *linkedSecretService) PassworkDevice(workspaceID string, config secretmgr.ProviderConfig) *secretmgr.PassworkDevice {
	s.mu.Lock()
	defer s.mu.Unlock()
	key := providerStateKey(workspaceID, config.ID)
	binding := passworkBindingFingerprint(config)
	if existing := s.passworkDevices[key]; existing != nil && existing.binding == binding {
		return &existing.PassworkDevice
	}
	if s.passworkDevices == nil {
		s.passworkDevices = make(map[string]*passworkDevice)
	}
	device := &passworkDevice{binding: binding}
	s.passworkDevices[key] = device
	current := func() secretmgr.PassworkCredentials {
		state := s.loadStateLocked()
		if binding == "" || s.passworkDevices[key] != device || state.Trust[key] != config.Hash() ||
			state.CredentialBindings[key] != binding || s.passworkBindingLocked(workspaceID, config.ID) != binding {
			return secretmgr.PassworkCredentials{}
		}
		saved := state.Credentials[key]
		return secretmgr.PassworkCredentials{
			AccessToken: saved["passworkToken"], RefreshToken: saved["passworkRefreshToken"], MasterKey: saved["passworkMasterKey"],
		}
	}
	device.Read = func() secretmgr.PassworkCredentials {
		s.mu.Lock()
		defer s.mu.Unlock()
		return current()
	}
	device.Save = func(previous, next secretmgr.PassworkCredentials) error {
		s.mu.Lock()
		defer s.mu.Unlock()
		if previous.AccessToken == "" || previous.RefreshToken == "" || current() != previous {
			return errors.New("Passwork credentials changed")
		}
		state := s.state.clone()
		state.Credentials[key]["passworkToken"] = next.AccessToken
		state.Credentials[key]["passworkRefreshToken"] = next.RefreshToken
		return s.saveStateLocked(state)
	}
	device.Observe = func(language string, items []secretmgr.Entry) bool {
		s.mu.Lock()
		defer s.mu.Unlock()
		if current().AccessToken == "" {
			return false
		}
		switch strings.ToLower(strings.SplitN(strings.ReplaceAll(language, "_", "-"), "-", 2)[0]) {
		case "ru":
			device.labels.Language = "ru"
		case "en":
			device.labels.Language = "en"
		}
		if device.labels.Items == nil || len(device.labels.Items)+len(items) > 2000 {
			device.labels.Items = make(map[string]string)
		}
		for _, item := range items {
			device.labels.Items[item.Path] = item.Name
		}
		return true
	}
	return &device.PassworkDevice
}

func (s *linkedSecretService) passworkLabels(workspaceID string, config secretmgr.ProviderConfig, used []SecretProviderUsage) (passworkLabels, error) {
	s.mu.Lock()
	defer s.mu.Unlock()
	key := providerStateKey(workspaceID, config.ID)
	binding := passworkBindingFingerprint(config)
	state := s.loadStateLocked()
	if binding == "" || state.Trust[key] != config.Hash() || state.CredentialBindings[key] != binding ||
		s.passworkBindingLocked(workspaceID, config.ID) != binding {
		return passworkLabels{}, nil
	}
	saved := state.PassworkLabels[key]
	var observed passworkLabels
	if device := s.passworkDevices[key]; device != nil && device.binding == binding {
		observed = device.labels
	}
	labels := passworkLabels{Language: saved.Language, Items: make(map[string]string)}
	if observed.Language != "" {
		labels.Language = observed.Language
	}
	for _, usage := range used {
		if usage.Import {
			continue
		}
		name, ok := observed.Items[usage.Path]
		if !ok {
			name = saved.Items[usage.Path]
		}
		if name != "" {
			labels.Items[usage.Path] = name
		}
	}
	if saved.Language == labels.Language && maps.Equal(saved.Items, labels.Items) {
		return labels, nil
	}
	next := state.clone()
	if next.PassworkLabels == nil {
		next.PassworkLabels = make(map[string]passworkLabels)
	}
	next.PassworkLabels[key] = labels
	return labels, s.saveStateLocked(next)
}
