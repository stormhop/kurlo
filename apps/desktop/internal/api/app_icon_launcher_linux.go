package api

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
)

func updateLinuxLauncherIcon(path string, reset bool) error {
	root := os.Getenv("XDG_DATA_HOME")
	if !filepath.IsAbs(root) {
		home, err := os.UserHomeDir()
		if err != nil {
			return err
		}
		root = filepath.Join(home, ".local", "share")
	}
	link := filepath.Join(root, "icons", "hicolor", "512x512", "apps", "kurlo.png")
	if target, err := os.Readlink(link); err == nil {
		if reset && target == path {
			return os.Remove(link)
		}
		return nil
	}
	if reset {
		return nil
	}
	entry, err := os.ReadFile(filepath.Join(root, "applications", "kurlo.desktop"))
	if err != nil {
		return nil
	}
	main, _, _ := strings.Cut(strings.ReplaceAll(string(entry), "\r\n", "\n"), "\n[")
	if !strings.HasPrefix(main, "[Desktop Entry]\n") || !strings.Contains(main+"\n", "\nIcon=kurlo\n") {
		return nil
	}
	if err := os.MkdirAll(filepath.Dir(link), 0755); err != nil {
		return err
	}
	if err := os.Symlink(path, link); err != nil && !errors.Is(err, os.ErrExist) {
		return err
	}
	return nil
}
