package api

import (
	"os"
	"path/filepath"
	"reflect"
	"testing"
)

func TestImportKeepsACopyOfTheReplacedData(t *testing.T) {
	app, root := appWorkspaceForTest(t)
	saveAppStoreForTest(t, app, guardStoreWithRequests(t, 3), "seed")
	before := workspaceTreeForTest(t, filepath.Join(root, fileStoreWorkspacesDir))
	profile, err := os.ReadFile(requestStorePath())
	if err != nil {
		t.Fatal(err)
	}
	if result := app.ReplaceRequestStoreWithError(freshDefaultStorePayload(t)); !result.Ok {
		t.Fatal(result.Error)
	}
	backups, _ := filepath.Glob(filepath.Join(importBackupsDir(), "*"))
	if len(backups) != 1 {
		t.Fatalf("backups: %v", backups)
	}
	if copied := workspaceTreeForTest(t, filepath.Join(backups[0], fileStoreWorkspacesDir)); len(before) == 0 || !reflect.DeepEqual(copied, before) {
		t.Fatalf("copied %d files, want %d", len(copied), len(before))
	}
	if copied, err := os.ReadFile(filepath.Join(backups[0], "requests.json")); err != nil || string(copied) != string(profile) {
		t.Fatalf("profile copy differs: %v", err)
	}
	for range maxImportBackups + 1 {
		if err := backupBeforeImport(root); err != nil {
			t.Fatal(err)
		}
	}
	kept, _ := filepath.Glob(filepath.Join(importBackupsDir(), "*"))
	if len(kept) != maxImportBackups || kept[0] == backups[0] {
		t.Fatalf("kept: %v", kept)
	}
}

func TestImportIsRefusedWhenTheCopyFails(t *testing.T) {
	app, root := appWorkspaceForTest(t)
	saveAppStoreForTest(t, app, guardStoreWithRequests(t, 3), "seed")
	before := workspaceTreeForTest(t, root)
	if err := os.WriteFile(importBackupsDir(), []byte("in the way"), 0o600); err != nil {
		t.Fatal(err)
	}
	if result := app.ReplaceRequestStoreWithError(freshDefaultStorePayload(t)); result.Ok || result.Error == "" {
		t.Fatalf("result: %+v", result)
	}
	if after := workspaceTreeForTest(t, root); !reflect.DeepEqual(after, before) {
		t.Fatal("the workspace changed")
	}
}
