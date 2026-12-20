package api

import (
	"os"
	"path/filepath"
	"testing"
)

func writeAPISpecTestFiles(t *testing.T, dir string, files map[string]string) {
	t.Helper()
	for name, content := range files {
		target := filepath.Join(dir, filepath.FromSlash(name))
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(target, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
}

func TestInspectAPISpecFolderFindsSpecsRecursively(t *testing.T) {
	t.Parallel()
	root := t.TempDir()
	writeAPISpecTestFiles(t, root, map[string]string{
		"contracts/billing/openapi.yaml":    "openapi: 3.0.3\ninfo: {title: Billing, version: 1.2.0}\npaths:\n  /invoices:\n    get:\n      responses:\n        '200':\n          description: ok\n          content:\n            application/json:\n              schema: {$ref: '../shared/money.yaml'}\n",
		"contracts/shared/money.yaml":       "type: integer\n",
		"contracts/users.json":              `{"swagger":"2.0","info":{"title":"Users","version":"2.0.0"},"paths":{"/users":{"get":{"responses":{"200":{"description":"ok"}}}}}}`,
		"contracts/events.yaml":             "asyncapi: 2.6.0\ninfo: {title: Events, version: 1.0.0}\nchannels: {}\n",
		"contracts/broken.yaml":             "openapi: 3.0.3\ninfo: {title: Broken, version: 1.0.0}\npaths:\n  /x:\n    $ref: missing.yaml\n",
		"contracts/notes.yaml":              "just: config\n",
		"contracts/node_modules/x/api.yaml": "openapi: 3.0.3\ninfo: {title: Vendored, version: 1.0.0}\npaths: {}\n",
		"contracts/.hidden/api.yaml":        "openapi: 3.0.3\ninfo: {title: Hidden, version: 1.0.0}\npaths: {}\n",
		"contracts/package.json":            `{"name":"contracts"}`,
	})

	info := inspectAPISpecFolder(root, "contracts")
	if info.Error != "" {
		t.Fatal(info.Error)
	}
	if realPathOrSelf(info.Path) != realPathOrSelf(filepath.Join(root, "contracts")) || info.Truncated {
		t.Fatalf("info = %+v", info)
	}
	byPath := map[string]APISpecCandidate{}
	for _, candidate := range info.Candidates {
		byPath[candidate.Path] = candidate
	}
	if len(byPath) != 5 {
		t.Fatalf("candidates = %+v", info.Candidates)
	}
	billing := byPath["billing/openapi.yaml"]
	if billing.Kind != "openapi" || billing.Title != "Billing" || billing.Operations != 1 || billing.RefFiles != 1 || billing.Error != "" || billing.File != "contracts/billing/openapi.yaml" {
		t.Fatalf("billing = %+v", billing)
	}
	if shared := byPath["shared/money.yaml"]; shared.Kind != "shared" || shared.ReferencedBy != 1 {
		t.Fatalf("shared = %+v", shared)
	}
	if users := byPath["users.json"]; users.Kind != "swagger" || users.Operations != 1 || users.File != "contracts/users.json" {
		t.Fatalf("users = %+v", users)
	}
	if events := byPath["events.yaml"]; events.Kind != "asyncapi" {
		t.Fatalf("events = %+v", events)
	}
	if broken := byPath["broken.yaml"]; broken.Error == "" {
		t.Fatalf("broken = %+v", broken)
	}
}

func TestInspectAPISpecFolderFollowsRefsOutsideTheFolder(t *testing.T) {
	t.Parallel()
	root := t.TempDir()
	writeAPISpecTestFiles(t, root, map[string]string{
		"billing/openapi.yaml": "openapi: 3.0.3\ninfo: {title: Billing, version: 1.0.0}\npaths: {}\ncomponents:\n  schemas:\n    Money: {$ref: '../shared/money.yaml'}\n",
		"shared/money.yaml":    "type: integer\n",
	})
	info := inspectAPISpecFolder(root, filepath.Join(root, "billing"))
	if info.Error != "" || len(info.Candidates) != 1 {
		t.Fatalf("info = %+v", info)
	}
	if got := info.Candidates[0]; got.Error != "" || got.RefFiles != 1 || got.File != "billing/openapi.yaml" {
		t.Fatalf("candidate = %+v", got)
	}
}

func TestInspectAPISpecFolderKeepsAbsolutePathsOutsideTheWorkspace(t *testing.T) {
	t.Parallel()
	root := t.TempDir()
	outside := t.TempDir()
	writeAPISpecTestFiles(t, outside, map[string]string{"api.yaml": "openapi: 3.0.3\ninfo: {title: Partner, version: 1.0.0}\npaths: {}\n"})
	info := inspectAPISpecFolder(root, outside)
	if info.Error != "" || len(info.Candidates) != 1 || info.Candidates[0].File != filepath.Join(outside, "api.yaml") {
		t.Fatalf("info = %+v", info)
	}
}

func TestInspectAPISpecFolderReportsMissingFoldersAndFiles(t *testing.T) {
	t.Parallel()
	root := t.TempDir()
	writeAPISpecTestFiles(t, root, map[string]string{"api.yaml": "openapi: 3.0.3\n"})
	if got := inspectAPISpecFolder(root, "nowhere"); got.Error != "nowhere does not exist" {
		t.Fatalf("missing = %+v", got)
	}
	if got := inspectAPISpecFolder(root, "api.yaml"); got.Error != "api.yaml is a file, not a folder" {
		t.Fatalf("file = %+v", got)
	}
	if got := inspectAPISpecFolder(root, " "); got.Error == "" {
		t.Fatalf("empty = %+v", got)
	}
}

func TestInspectAPISpecFolderStopsAtTheScanLimit(t *testing.T) {
	t.Parallel()
	root := t.TempDir()
	files := map[string]string{}
	for i := 0; i < apiSpecMaxScanFiles+5; i++ {
		files[filepath.ToSlash(filepath.Join("specs", "f"+string(rune('a'+i%26))+string(rune('a'+i/26%26))+".yaml"))] = "a: 1\n"
	}
	writeAPISpecTestFiles(t, root, files)
	if got := inspectAPISpecFolder(root, "specs"); !got.Truncated || got.Error != "" {
		t.Fatalf("truncated = %v, error = %q", got.Truncated, got.Error)
	}
}

func TestResolveAPISpecFilePathMarksFolders(t *testing.T) {
	t.Parallel()
	root := t.TempDir()
	writeAPISpecTestFiles(t, root, map[string]string{"contracts/api.yaml": "openapi: 3.0.3\n"})
	if got := resolveAPISpecFilePath(root, "contracts"); !got.IsDir || got.Exists {
		t.Fatalf("folder = %+v", got)
	}
	if got := resolveAPISpecFilePath(root, "contracts/api.yaml"); got.IsDir || !got.Exists {
		t.Fatalf("file = %+v", got)
	}
}
