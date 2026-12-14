package api

import (
	"os"
	"testing"
)

func TestAppIconPreference(t *testing.T) {
	useTempConfigDir(t, t.TempDir())
	app := NewApp()
	if got := app.AppIcon(); got != classicAppIcon {
		t.Fatalf("default icon = %q", got)
	}
	for _, id := range []string{"luna", "sakura", "tide", "ember", "graphite", classicAppIcon} {
		if warning, err := app.SetAppIcon(id); err != nil || warning != "" {
			t.Fatalf("select %s: %q, %v", id, warning, err)
		}
		if got := NewApp().AppIcon(); got != id {
			t.Fatalf("saved icon = %q, want %q", got, id)
		}
	}
}

func TestAppIconRejectsUnknownNamesAndFallsBackForInvalidPreference(t *testing.T) {
	useTempConfigDir(t, t.TempDir())
	app := NewApp()
	if _, err := app.SetAppIcon("tide"); err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"", "custom", "fold", "../luna", "luna.png"} {
		if _, err := app.SetAppIcon(id); err == nil || app.AppIcon() != "tide" {
			t.Fatalf("unexpected change for invalid icon %q", id)
		}
	}
	if err := os.WriteFile(appIconPreferencePath(), []byte("unknown"), 0600); err != nil {
		t.Fatal(err)
	}
	if got := app.AppIcon(); got != classicAppIcon {
		t.Fatalf("fallback = %q", got)
	}
}
