package api

import (
	"os"
	"path/filepath"
	"testing"

	secretmgr "github.com/stormhop/kurlo/apps/desktop/internal/secrets"
)

func TestSecretProviderStateSurvivesAFailedRead(t *testing.T) {
	path := filepath.Join(t.TempDir(), "secret-providers.json")
	service := newLinkedSecretService(func() string { return "" }, func() string { return path }, secretmgr.SystemEnvironment())
	if err := service.setCredential("w1", "vault", "token", "first"); err != nil {
		t.Fatal(err)
	}
	valid, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	if err := os.Mkdir(path, 0o700); err != nil {
		t.Fatal(err)
	}
	service.state = nil
	if names := service.savedCredentialNames("w1", "vault"); len(names) != 0 {
		t.Fatalf("names = %v", names)
	}
	if err := service.setCredential("w1", "other", "token", "second"); err == nil {
		t.Fatal("saved credentials over a state that could not be read")
	}
	if err := os.Remove(path); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, valid, 0o600); err != nil {
		t.Fatal(err)
	}
	if err := service.setCredential("w1", "other", "token", "second"); err != nil {
		t.Fatal(err)
	}
	if names := service.savedCredentialNames("w1", "vault"); len(names) != 1 {
		t.Fatalf("the first credential was lost: %v", names)
	}

	if err := os.WriteFile(path, []byte("{broken"), 0o600); err != nil {
		t.Fatal(err)
	}
	service.state = nil
	service.savedCredentialNames("w1", "vault")
	if err := service.setCredential("w1", "vault", "token", "third"); err != nil {
		t.Fatal(err)
	}
	backups, err := filepath.Glob(path + ".recovery-*.bak")
	if err != nil || len(backups) != 1 {
		t.Fatalf("backups = %v, %v", backups, err)
	}
	if data, err := os.ReadFile(backups[0]); err != nil || string(data) != "{broken" {
		t.Fatalf("backup = %q, %v", data, err)
	}
}
