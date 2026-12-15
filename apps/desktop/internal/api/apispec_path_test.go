package api

import (
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestResolveAPISpecFilePathSuggestsAPathInsideTheRepository(t *testing.T) {
	t.Parallel()
	repo := t.TempDir()
	if err := os.MkdirAll(filepath.Join(repo, ".git"), 0o755); err != nil {
		t.Fatal(err)
	}
	root := filepath.Join(repo, "tools", "kurlo")
	spec := filepath.Join(repo, "profile", "api", "profile-specification.yaml")
	for _, dir := range []string{root, filepath.Dir(spec)} {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			t.Fatal(err)
		}
	}
	if err := os.WriteFile(spec, []byte("openapi: 3.0.3\n"), 0o644); err != nil {
		t.Fatal(err)
	}

	got := resolveAPISpecFilePath(root, spec)
	if got.Relative != "../../profile/api/profile-specification.yaml" || !got.Exists || got.Error != "" {
		t.Fatalf("absolute path inside the repository = %+v", got)
	}
	if got := resolveAPISpecFilePath(root, "file://"+spec); got.Relative != "../../profile/api/profile-specification.yaml" {
		t.Fatalf("file:// path = %+v", got)
	}

	got = resolveAPISpecFilePath(root, "../../profile/api/profile-specification.yaml")
	if got.Relative != "" || !got.Exists || realPathOrSelf(got.Path) != realPathOrSelf(spec) {
		t.Fatalf("relative path = %+v", got)
	}

	outside := filepath.Join(t.TempDir(), "partner.yaml")
	got = resolveAPISpecFilePath(root, outside)
	if got.Relative != "" || got.Exists || got.Path != outside {
		t.Fatalf("path outside the repository = %+v", got)
	}

	if got := resolveAPISpecFilePath(root, "  "); got.Error == "" {
		t.Fatalf("empty path = %+v", got)
	}
}

func TestResolveAPISpecFilePathWithoutGitStaysInsideTheWorkspaceFolder(t *testing.T) {
	t.Parallel()
	parent := t.TempDir()
	root := filepath.Join(parent, "kurlo")
	if err := os.MkdirAll(filepath.Join(root, "contracts"), 0o755); err != nil {
		t.Fatal(err)
	}
	if got := resolveAPISpecFilePath(root, filepath.Join(root, "contracts", "payments.yaml")); got.Relative != "contracts/payments.yaml" {
		t.Fatalf("path inside the workspace folder = %+v", got)
	}
	if got := resolveAPISpecFilePath(root, filepath.Join(parent, "payments.yaml")); got.Relative != "" {
		t.Fatalf("path next to the workspace folder = %+v", got)
	}
}

func TestOpenAPICheckReadsAWorkspaceSpecFileWithVariables(t *testing.T) {
	root := t.TempDir()
	specs := filepath.Join(t.TempDir(), "contracts")
	for name, content := range map[string]string{
		"billing/openapi.yaml":   billingSpec("1.0.0", ""),
		"shared/components.yaml": "components:\n  schemas:\n    Invoice: {type: object}\n",
	} {
		if err := os.MkdirAll(filepath.Dir(filepath.Join(specs, name)), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(specs, name), []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	workspaces := []map[string]any{{
		"id": "w1", "name": "Team",
		"apiSpecs": map[string]any{
			"sources": []any{map[string]any{"id": "billing-file", "name": "Billing", "file": "{{specsDir}}/billing/openapi.yaml"}},
			"specs":   []any{map[string]any{"id": "billing", "name": "Billing API", "source": "billing-file"}},
		},
	}}
	collections := []map[string]any{{"id": "c1", "workspaceId": "w1", "name": "Billing", "defaults": map[string]any{}, "openapi": map[string]any{"spec": "billing", "intervalMinutes": 15}}}
	if err := writeYAMLWorkspaceStore(root, workspaces, collections, nil, nil, nil, nil); err != nil {
		t.Fatal(err)
	}
	result := readAPISpecLocalFile(root, filepath.Join(specs, "billing", "openapi.yaml"))
	if result.Error != "" {
		t.Fatal(result.Error)
	}
	if err := writeOpenAPIBaseSpec(root, "c1", result.Content); err != nil {
		t.Fatal(err)
	}
	var stdout, stderr bytes.Buffer
	if code := RunOpenAPICLI([]string{"check", "Billing", "--workspace", root}, &stdout, &stderr); code == 0 || !strings.Contains(stdout.String()+stderr.String(), "variable that is not set") {
		t.Fatalf("an unset variable must be reported: code %d\n%s%s", code, stdout.String(), stderr.String())
	}
	stdout.Reset()
	stderr.Reset()
	if code := RunOpenAPICLI([]string{"check", "Billing", "--workspace", root, "--var", "specsDir=" + specs}, &stdout, &stderr); code != 0 {
		t.Fatalf("the spec file must be read with the variable: code %d\n%s%s", code, stdout.String(), stderr.String())
	}
}
