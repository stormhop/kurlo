package api

import (
	"fmt"
	"log"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
)

const classicAppIcon = "classic"

var appIconMu sync.Mutex

func validAppIcon(id string) bool {
	switch id {
	case classicAppIcon, "luna", "sakura", "tide", "ember", "graphite":
		return true
	}
	return false
}

func appIconPreferencePath() string {
	return filepath.Join(requestStoreDir(), "app-icon.txt")
}

func (a *App) AppIcon() string {
	data, err := os.ReadFile(appIconPreferencePath())
	if id := strings.TrimSpace(string(data)); err == nil && validAppIcon(id) {
		return id
	}
	return classicAppIcon
}

func (a *App) SetAppIcon(id string) (string, error) {
	if !validAppIcon(id) {
		return "", fmt.Errorf("unknown app icon %q", id)
	}
	appIconMu.Lock()
	defer appIconMu.Unlock()
	if err := os.MkdirAll(requestStoreDir(), 0700); err != nil {
		return "", err
	}
	if err := writeFileAtomicMode(appIconPreferencePath(), []byte(id), 0600); err != nil {
		return "", err
	}
	if a.ctx == nil {
		return "", nil
	}
	return applyAppIcon(id, false), nil
}

func (a *App) restoreAppIcon() {
	appIconMu.Lock()
	defer appIconMu.Unlock()
	id := a.AppIcon()
	if id == classicAppIcon && runtime.GOOS != "linux" {
		return
	}
	if warning := applyAppIcon(id, true); warning != "" {
		log.Printf("kurlo: %s", warning)
	}
}
