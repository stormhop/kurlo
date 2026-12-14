package api

import (
	"os"
	"path/filepath"
	"testing"
)

func TestLinuxLauncherIconPreservesUserFiles(t *testing.T) {
	root := t.TempDir()
	t.Setenv("XDG_DATA_HOME", root)
	path := filepath.Join(root, "app-icon.png")
	entry := filepath.Join(root, "applications", "kurlo.desktop")
	link := filepath.Join(root, "icons", "hicolor", "512x512", "apps", "kurlo.png")
	if err := os.MkdirAll(filepath.Dir(entry), 0755); err != nil {
		t.Fatal(err)
	}
	set := func(reset bool) {
		t.Helper()
		if err := updateLinuxLauncherIcon(path, reset); err != nil {
			t.Fatal(err)
		}
	}
	set(false)
	if _, err := os.Lstat(link); !os.IsNotExist(err) {
		t.Fatal("created an icon without a launcher")
	}
	if err := os.WriteFile(entry, []byte("[Desktop Entry]\nName=Kurlo\nIcon=kurlo\n"), 0644); err != nil {
		t.Fatal(err)
	}
	set(false)
	if target, err := os.Readlink(link); err != nil || target != path {
		t.Fatalf("icon link = %q, %v", target, err)
	}
	set(true)
	if _, err := os.Lstat(link); !os.IsNotExist(err) {
		t.Fatal("Classic did not remove the managed link")
	}
	if err := os.WriteFile(link, []byte("user icon"), 0644); err != nil {
		t.Fatal(err)
	}
	set(false)
	set(true)
	if data, err := os.ReadFile(link); err != nil || string(data) != "user icon" {
		t.Fatalf("user icon changed: %q, %v", data, err)
	}
}
