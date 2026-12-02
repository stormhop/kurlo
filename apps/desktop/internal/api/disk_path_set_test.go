package api

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

func caseReplacementPayload(collectionID, collection, requestID, request string) string {
	data, _ := json.Marshal(map[string]any{
		"version":      1,
		"workspaces":   []any{map[string]any{"id": "w1", "name": "Team"}},
		"collections":  []any{map[string]any{"id": collectionID, "workspaceId": "w1", "name": collection}},
		"requests":     []any{map[string]any{"id": requestID, "collectionId": collectionID, "name": request, "method": "GET", "url": "https://api.example.test"}},
		"environments": []any{map[string]any{"id": "e-" + collectionID, "workspaceId": "w1", "name": collection}},
	})
	return string(data)
}

func TestSaveKeepsItemsThatReplaceOnesNamedInAnotherCase(t *testing.T) {
	for _, next := range [][4]string{
		{"c2", "api", "r2", "Get"},
		{"c1", "API", "r2", "get"},
		{"c2", "api", "r2", "get"},
		{"c1", "api", "r1", "get"},
	} {
		useTempConfigDir(t, t.TempDir())
		app := NewApp()
		if result := app.SaveRequestStoreWithError(caseReplacementPayload("c1", "API", "r1", "Get")); !result.Ok {
			t.Fatal(result.Error)
		}
		app.LoadWorkspace()
		for range 2 {
			if result := app.SaveRequestStoreWithError(caseReplacementPayload(next[0], next[1], next[2], next[3])); !result.Ok {
				t.Fatalf("%v: %s", next, result.Error)
			}
			loaded := app.LoadWorkspace()
			var store struct {
				Collections  []struct{ ID string }
				Requests     []struct{ ID, Name string }
				Environments []struct{ ID string }
			}
			if err := json.Unmarshal([]byte(loaded.Payload), &store); err != nil {
				t.Fatal(err)
			}
			if len(loaded.Diagnostics) != 0 || len(store.Collections) != 1 || store.Collections[0].ID != next[0] || len(store.Requests) != 1 || store.Requests[0].ID != next[2] || store.Requests[0].Name != next[3] || len(store.Environments) != 1 {
				t.Fatalf("%v: loaded %+v, diagnostics %+v", next, store, loaded.Diagnostics)
			}
		}
	}
}

func TestRecoveryKeepsAFileWrittenUnderAnotherCase(t *testing.T) {
	root := t.TempDir()
	dir := filepath.Join(root, fileStoreWorkspacesDir, "Team", fileStoreEnvironmentsDir)
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	body := []byte("version: 1\nenvironment:\n  id: e1\n  name: local\n")
	for _, name := range []string{"Local.yml", "Old.yml"} {
		if err := os.WriteFile(filepath.Join(dir, name), body, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := os.Stat(filepath.Join(dir, "local.yml")); err != nil {
		t.Skip("the file system is case-sensitive")
	}
	if err := os.WriteFile(saveJournalPath(root), []byte("workspaces/Team/environments/local.yml\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := recoverInterruptedSaveLocked(root); err != nil {
		t.Fatal(err)
	}
	if _, err := os.Stat(filepath.Join(dir, "Local.yml")); err != nil {
		t.Fatalf("recovery removed the file it had just written: %v", err)
	}
	if _, err := os.Stat(filepath.Join(dir, "Old.yml")); !os.IsNotExist(err) {
		t.Fatalf("recovery kept the stale copy: %v", err)
	}
}

func TestWorkspaceYAMLEditorUnblocksSavingAfterRepairingTheIndex(t *testing.T) {
	useTempConfigDir(t, t.TempDir())
	app := NewApp()
	payload := caseReplacementPayload("c1", "API", "r1", "Get")
	if result := app.SaveRequestStoreWithError(payload); !result.Ok {
		t.Fatal(result.Error)
	}
	index := filepath.Join(fileWorkspaceStorePath(), fileStoreRootIndex)
	valid, err := os.ReadFile(index)
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(index, []byte("version: 1\n bad: [\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	app.LoadWorkspace()
	if result := app.SaveRequestStoreWithError(payload); result.Ok {
		t.Fatal("saved over a workspace that could not be read")
	}
	if result := app.WriteWorkspaceYAMLFile(fileStoreRootIndex, string(valid)); !result.Ok {
		t.Fatal(result.Error)
	}
	if result := app.SaveRequestStoreWithError(payload); !result.Ok {
		t.Fatalf("saving stays blocked after the repair: %s", result.Error)
	}
}
