package api

import (
	"bytes"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
	"testing"
)

func apiSpecTestRepo(t *testing.T) string {
	t.Helper()
	requireGitForTest(t)
	dir := t.TempDir()
	apiSpecTestGit(t, dir, "init", "--quiet", "--initial-branch=main")
	apiSpecTestGit(t, dir, "config", "user.email", "test@example.test")
	apiSpecTestGit(t, dir, "config", "user.name", "Test")
	apiSpecTestGit(t, dir, "config", "commit.gpgsign", "false")
	apiSpecTestGit(t, dir, "config", "tag.gpgsign", "false")
	return dir
}

func apiSpecTestGit(t *testing.T, dir string, args ...string) string {
	t.Helper()
	cmd := exec.Command("git", args...)
	cmd.Dir = dir
	cmd.Env = append(os.Environ(), "GIT_TERMINAL_PROMPT=0")
	out, err := cmd.CombinedOutput()
	if err != nil {
		t.Fatalf("git %v: %v\n%s", args, err, out)
	}
	return strings.TrimSpace(string(out))
}

func apiSpecTestCommit(t *testing.T, dir, message string, files map[string]string) {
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
	apiSpecTestGit(t, dir, "add", "-A")
	apiSpecTestGit(t, dir, "commit", "--quiet", "-m", message)
}

func billingSpec(version, extra string) string {
	return "openapi: 3.1.0\ninfo:\n  title: Billing API\n  version: " + version + "\npaths:\n  /invoices:\n    get:\n      responses:\n        \"200\":\n          description: ok\n          content:\n            application/json:\n              schema:\n                $ref: ../shared/components.yaml#/components/schemas/Invoice\n" + extra
}

func newAPISpecTestRepos(t *testing.T) *apiSpecRepos {
	cache := t.TempDir()
	return &apiSpecRepos{root: func() string { return cache }}
}

func TestAPISpecRepoInspectFindsSpecsAndSharedFiles(t *testing.T) {
	t.Parallel()
	repo := apiSpecTestRepo(t)
	apiSpecTestCommit(t, repo, "specs", map[string]string{
		"billing/openapi.yaml":   billingSpec("1.4.0", ""),
		"orders/openapi.yaml":    "openapi: 3.0.3\ninfo: {title: Orders API, version: 2.4.0}\npaths:\n  /orders:\n    get: {responses: {\"200\": {description: ok}}}\n    post: {responses: {\"201\": {description: ok}}}\n",
		"shared/components.yaml": "components:\n  schemas:\n    Invoice: {type: object}\n",
		"events/asyncapi.yaml":   "asyncapi: 3.0.0\ninfo: {title: Events, version: 1.0.0}\n",
		"README.json":            "{\"hello\": true}\n",
		"package.json":           "{\"openapi\": \"3.0.0\"}\n",
		".github/openapi.yaml":   "openapi: 3.0.0\n",
	})
	repos := newAPISpecTestRepos(t)
	info := repos.inspect(repo, "", "", false)
	if info.Error != "" {
		t.Fatal(info.Error)
	}
	if info.DefaultBranch != "main" || info.Branch != "main" || len(info.Commit) != 40 {
		t.Fatalf("info = %+v", info)
	}
	byPath := map[string]APISpecCandidate{}
	for _, candidate := range info.Candidates {
		byPath[candidate.Path] = candidate
	}
	if len(byPath) != 4 {
		t.Fatalf("candidates = %+v", info.Candidates)
	}
	billing := byPath["billing/openapi.yaml"]
	if billing.Kind != "openapi" || billing.Title != "Billing API" || billing.Version != "1.4.0" || billing.RefFiles != 1 || billing.Operations != 1 || billing.FormatVersion != "3.1.0" {
		t.Fatalf("billing = %+v", billing)
	}
	if byPath["orders/openapi.yaml"].Operations != 2 {
		t.Fatalf("orders = %+v", byPath["orders/openapi.yaml"])
	}
	if byPath["shared/components.yaml"].Kind != "shared" || byPath["shared/components.yaml"].ReferencedBy != 1 {
		t.Fatalf("shared = %+v", byPath["shared/components.yaml"])
	}
	if byPath["events/asyncapi.yaml"].Kind != "asyncapi" {
		t.Fatalf("asyncapi = %+v", byPath["events/asyncapi.yaml"])
	}
}

func TestAPISpecRepoInspectSortsFilesWithoutOperations(t *testing.T) {
	t.Parallel()
	repo := apiSpecTestRepo(t)
	apiSpecTestCommit(t, repo, "specs", map[string]string{
		"profile/public/api/api.yaml": "openapi: 3.0.3\ninfo: {title: Profile API, version: 1.0.0}\npaths:\n  /me:\n    get:\n      responses:\n        \"200\":\n          description: ok\n          content:\n            application/json:\n              schema:\n                $ref: ../../../common/api.yaml#/components/schemas/User\n",
		"common/api.yaml":             "openapi: 3.0.3\ninfo: {title: Common, version: 1.0.0}\npaths: {}\ncomponents:\n  schemas:\n    User: {type: object}\n",
		"templates/api.yaml":          "openapi: 3.0.3\ninfo: {title: Template, version: 0.0.0}\npaths: {}\n",
		"events/api.yaml":             "openapi: 3.1.0\ninfo: {title: Events, version: 1.0.0}\nwebhooks:\n  userCreated:\n    post: {responses: {\"200\": {description: ok}}}\n  userDeleted:\n    post: {responses: {\"200\": {description: ok}}}\n",
	})
	info := newAPISpecTestRepos(t).inspect(repo, "", "", false)
	if info.Error != "" {
		t.Fatal(info.Error)
	}
	byPath := map[string]APISpecCandidate{}
	for _, candidate := range info.Candidates {
		byPath[candidate.Path] = candidate
	}
	if len(info.Candidates) != 4 {
		t.Fatalf("candidates = %+v", info.Candidates)
	}
	if common := byPath["common/api.yaml"]; common.Kind != "shared" || common.ReferencedBy != 1 || common.Title != "Common" {
		t.Fatalf("a referenced file without operations must be shared: %+v", common)
	}
	if template := byPath["templates/api.yaml"]; template.Kind != "openapi" || template.Operations != 0 || template.Webhooks != 0 {
		t.Fatalf("template = %+v", template)
	}
	if events := byPath["events/api.yaml"]; events.Kind != "openapi" || events.Operations != 0 || events.Webhooks != 2 {
		t.Fatalf("a webhooks-only spec = %+v", events)
	}
	if profile := byPath["profile/public/api/api.yaml"]; profile.Kind != "openapi" || profile.Operations != 1 || profile.RefFiles != 1 {
		t.Fatalf("profile = %+v", profile)
	}
}

func TestAPISpecVersionsFollowInfoVersionAndDetectSilentChanges(t *testing.T) {
	t.Parallel()
	repo := apiSpecTestRepo(t)
	apiSpecTestCommit(t, repo, "1.3.0", map[string]string{
		"billing/openapi.yaml":   billingSpec("1.3.0", ""),
		"shared/components.yaml": "components:\n  schemas:\n    Invoice: {type: object}\n",
	})
	apiSpecTestCommit(t, repo, "1.4.0", map[string]string{"billing/openapi.yaml": billingSpec("1.4.0", "")})
	apiSpecTestCommit(t, repo, "unrelated", map[string]string{"orders/openapi.yaml": "openapi: 3.0.3\ninfo: {title: O, version: 9.0.0}\npaths: {}\n"})
	apiSpecTestCommit(t, repo, "shared change without a bump", map[string]string{"shared/components.yaml": "components:\n  schemas:\n    Invoice: {type: object, required: [id]}\n"})
	repos := newAPISpecTestRepos(t)
	loc := APISpecLocation{Repo: repo, Follow: "version", Branch: "main", Path: "billing/openapi.yaml"}
	versions := repos.versions(loc)
	if versions.Error != "" {
		t.Fatal(versions.Error)
	}
	if versions.Head != "1.4.0" || len(versions.Versions) != 2 || versions.Versions[0].Version != "1.4.0" || !versions.Versions[0].Latest || versions.Versions[1].Version != "1.3.0" {
		t.Fatalf("versions = %+v", versions)
	}
	head := apiSpecTestGit(t, repo, "rev-parse", "HEAD")
	if versions.Versions[0].Commit != head {
		t.Fatalf("1.4.0 must resolve to the newest commit with that version, got %s want %s", versions.Versions[0].Commit, head)
	}
	pinned := repos.read(APISpecLocation{Repo: repo, Follow: "version", Branch: "main", Path: "billing/openapi.yaml", Version: "1.3.0"})
	if pinned.Error != "" || pinned.Version != "1.3.0" || strings.Contains(pinned.Content, "required") {
		t.Fatalf("pinned = %+v", pinned)
	}
	latest := repos.read(APISpecLocation{Repo: repo, Follow: "version", Branch: "main", Path: "billing/openapi.yaml", Version: "1.4.0"})
	if latest.Error != "" || latest.Version != "1.4.0" || !strings.Contains(latest.Content, `"required":["id"]`) || latest.Commit != head {
		t.Fatalf("latest = %+v", latest)
	}
	if len(latest.Files) != 2 || latest.Title != "Billing API" || latest.Date == "" {
		t.Fatalf("latest = %+v", latest)
	}
	missing := repos.read(APISpecLocation{Repo: repo, Follow: "version", Branch: "main", Path: "billing/openapi.yaml", Version: "7.0.0"})
	if !strings.Contains(missing.Error, "Version 7.0.0") {
		t.Fatalf("missing = %+v", missing)
	}
}

func TestAPISpecTagAndBranchModesAndFetch(t *testing.T) {
	t.Parallel()
	repo := apiSpecTestRepo(t)
	apiSpecTestCommit(t, repo, "v1.9.0", map[string]string{
		"api/openapi.yaml":       billingSpec("1.9.0", ""),
		"shared/components.yaml": "components:\n  schemas:\n    Invoice: {type: object}\n",
	})
	apiSpecTestGit(t, repo, "tag", "v1.9.0")
	apiSpecTestCommit(t, repo, "v1.10.0", map[string]string{"api/openapi.yaml": billingSpec("1.10.0", "")})
	apiSpecTestGit(t, repo, "tag", "-a", "v1.10.0", "-m", "release")
	apiSpecTestGit(t, repo, "branch", "feature/next")
	repos := newAPISpecTestRepos(t)
	tags := repos.versions(APISpecLocation{Repo: repo, Follow: "tag", Path: "api/openapi.yaml"})
	if tags.Error != "" || len(tags.Versions) != 2 || tags.Versions[0].Version != "v1.10.0" || tags.Head != "v1.10.0" {
		t.Fatalf("tags = %+v", tags)
	}
	latestTag := repos.read(APISpecLocation{Repo: repo, Follow: "tag", Path: "api/openapi.yaml"})
	if latestTag.Error != "" || latestTag.Version != "1.10.0" || latestTag.Ref != "v1.10.0" {
		t.Fatalf("latest tag = %+v", latestTag)
	}
	older := repos.read(APISpecLocation{Repo: repo, Follow: "tag", Path: "api/openapi.yaml", Version: "v1.9.0"})
	if older.Error != "" || older.Version != "1.9.0" {
		t.Fatalf("older tag = %+v", older)
	}
	branches := repos.versions(APISpecLocation{Repo: repo, Follow: "branch", Branch: "main", Path: "api/openapi.yaml"})
	if branches.Error != "" || len(branches.Versions) != 2 {
		t.Fatalf("branches = %+v", branches)
	}

	apiSpecTestCommit(t, repo, "2.0.0", map[string]string{"api/openapi.yaml": billingSpec("2.0.0", "")})
	stale := repos.read(APISpecLocation{Repo: repo, Follow: "version", Branch: "main", Path: "api/openapi.yaml"})
	if stale.Version != "1.10.0" {
		t.Fatalf("reads come from the cache until a fetch: %+v", stale)
	}
	if _, err := repos.fetch(repo); err != nil {
		t.Fatal(err)
	}
	fresh := repos.read(APISpecLocation{Repo: repo, Follow: "version", Branch: "main", Path: "api/openapi.yaml"})
	if fresh.Version != "2.0.0" || fresh.FetchedAt == 0 {
		t.Fatalf("after fetch = %+v", fresh)
	}
	feature := repos.read(APISpecLocation{Repo: repo, Follow: "branch", Branch: "main", Path: "api/openapi.yaml", Version: "feature/next"})
	if feature.Error != "" || feature.Version != "1.10.0" || feature.Ref != "feature/next" {
		t.Fatalf("feature branch = %+v", feature)
	}
}

func TestAPISpecRepoErrorsAreFriendly(t *testing.T) {
	t.Parallel()
	requireGitForTest(t)
	repos := newAPISpecTestRepos(t)
	if info := repos.inspect("", "", "", false); info.Error == "" {
		t.Fatal("an empty address must fail")
	}
	if info := repos.inspect("--upload-pack=touch /tmp/x", "", "", false); !strings.Contains(info.Error, "not a repository address") {
		t.Fatalf("an option must be refused: %+v", info)
	}
	if info := repos.inspect("ext::sh -c touch% /tmp/pwned", "", "", false); !strings.Contains(info.Error, "Kurlo can fetch") {
		t.Fatalf("ext transport must be refused: %+v", info)
	}
	missing := filepath.Join(t.TempDir(), "nope")
	info := repos.inspect(missing, "", "", false)
	if info.Error == "" || strings.Contains(info.Error, "fatal:") {
		t.Fatalf("missing repo error = %q", info.Error)
	}
	repo := apiSpecTestRepo(t)
	apiSpecTestCommit(t, repo, "init", map[string]string{"billing/openapi.yaml": billingSpec("1.0.0", "")})
	if result := repos.read(APISpecLocation{Repo: repo, Path: "../outside.yaml"}); !strings.Contains(result.Error, "inside the repository") {
		t.Fatalf("path escape = %+v", result)
	}
	if result := repos.read(APISpecLocation{Repo: repo, Follow: "branch", Path: "billing/openapi.yaml", Version: "--output=x"}); !strings.Contains(result.Error, "not a branch name") {
		t.Fatalf("branch option = %+v", result)
	}
	if result := repos.read(APISpecLocation{Repo: repo, Path: "billing/openapi.yaml"}); !strings.Contains(result.Error, "shared/components.yaml") {
		t.Fatalf("a missing $ref file must be named: %+v", result)
	}
}

func TestOpenAPICheckReadsTheWorkspaceAPISpecFromGit(t *testing.T) {
	repo := apiSpecTestRepo(t)
	apiSpecTestCommit(t, repo, "1.3.0", map[string]string{
		"billing/openapi.yaml":   billingSpec("1.3.0", ""),
		"shared/components.yaml": "components:\n  schemas:\n    Invoice: {type: object}\n",
	})
	apiSpecTestCommit(t, repo, "1.4.0", map[string]string{"billing/openapi.yaml": billingSpec("1.4.0", "  /refunds:\n    post:\n      responses:\n        \"201\": {description: ok}\n")})
	root := t.TempDir()
	workspaces := []map[string]any{{
		"id": "w1", "name": "Team",
		"apiSpecs": map[string]any{
			"sources": []any{map[string]any{"id": "contracts", "name": "contracts", "git": repo, "follow": "version", "branch": "main"}},
			"specs":   []any{map[string]any{"id": "billing", "name": "Billing API", "source": "contracts", "path": "billing/openapi.yaml", "version": "1.3.0"}},
		},
	}}
	collections := []map[string]any{{"id": "c1", "workspaceId": "w1", "name": "Billing", "defaults": map[string]any{}, "openapi": map[string]any{"spec": "billing", "intervalMinutes": 15}}}
	if err := writeYAMLWorkspaceStore(root, workspaces, collections, nil, nil, nil, nil); err != nil {
		t.Fatal(err)
	}
	pinned := defaultAPISpecRepos.read(APISpecLocation{Repo: repo, Follow: "version", Branch: "main", Path: "billing/openapi.yaml", Version: "1.3.0"})
	if pinned.Error != "" {
		t.Fatal(pinned.Error)
	}
	if err := writeOpenAPIBaseSpec(root, "c1", pinned.Content); err != nil {
		t.Fatal(err)
	}
	var stdout, stderr bytes.Buffer
	if code := RunOpenAPICLI([]string{"check", "Billing", "--workspace", root}, &stdout, &stderr); code != 0 || !strings.Contains(stdout.String(), "billing/openapi.yaml 1.3.0") {
		t.Fatalf("pinned 1.3.0 must be in sync: code %d\n%s%s", code, stdout.String(), stderr.String())
	}
	data, err := os.ReadFile(filepath.Join(root, "workspaces", "Team", "workspace.yml"))
	if err != nil {
		t.Fatal(err)
	}
	text := string(data)
	text = strings.Replace(text, "version: 1.3.0", "version: 1.4.0", 1)
	if err := os.WriteFile(filepath.Join(root, "workspaces", "Team", "workspace.yml"), []byte(text), 0o644); err != nil {
		t.Fatal(err)
	}
	stdout.Reset()
	stderr.Reset()
	if code := RunOpenAPICLI([]string{"check", "Billing", "--workspace", root}, &stdout, &stderr); code != 1 || !strings.Contains(stdout.String(), "+ POST /refunds") {
		t.Fatalf("moving the pin to 1.4.0 must report the new operation: code %d\n%s%s", code, stdout.String(), stderr.String())
	}
}

func TestAPISpecRepoInspectCountsLocalPathItemRefsAndSkipsTrace(t *testing.T) {
	t.Parallel()
	repo := apiSpecTestRepo(t)
	apiSpecTestCommit(t, repo, "specs", map[string]string{
		"refs/openapi.yaml":  "openapi: 3.1.0\ninfo: {title: Refs, version: 1.0.0}\npaths:\n  /me: {$ref: '#/components/pathItems/Me'}\n  /ping:\n    get: {$ref: '#/components/x-operations/Ping'}\n    trace: {responses: {}}\ncomponents:\n  pathItems:\n    Me:\n      get: {responses: {}}\n      post: {responses: {}}\n  x-operations:\n    Ping: {responses: {}}\n",
		"trace/openapi.yaml": "openapi: 3.0.3\ninfo: {title: Trace, version: 1.0.0}\npaths:\n  /debug:\n    trace: {responses: {}}\n",
	})
	info := newAPISpecTestRepos(t).inspect(repo, "", "", false)
	if info.Error != "" {
		t.Fatal(info.Error)
	}
	byPath := map[string]APISpecCandidate{}
	for _, candidate := range info.Candidates {
		byPath[candidate.Path] = candidate
	}
	if byPath["refs/openapi.yaml"].Operations != 3 {
		t.Fatalf("refs = %+v", byPath["refs/openapi.yaml"])
	}
	if byPath["trace/openapi.yaml"].Operations != 0 {
		t.Fatalf("trace = %+v", byPath["trace/openapi.yaml"])
	}
}

func TestAPISpecRepoInspectScansTheChosenTag(t *testing.T) {
	t.Parallel()
	repo := apiSpecTestRepo(t)
	apiSpecTestCommit(t, repo, "v1", map[string]string{
		"old/openapi.yaml": "openapi: 3.0.3\ninfo: {title: Old API, version: 1.0.0}\npaths:\n  /old:\n    get: {responses: {}}\n",
	})
	apiSpecTestGit(t, repo, "tag", "v1.0.0")
	apiSpecTestGit(t, repo, "rm", "--quiet", "old/openapi.yaml")
	apiSpecTestCommit(t, repo, "v2", map[string]string{
		"new/openapi.yaml": "openapi: 3.0.3\ninfo: {title: New API, version: 2.0.0}\npaths:\n  /new:\n    get: {responses: {}}\n",
	})
	repos := newAPISpecTestRepos(t)
	paths := func(info APISpecRepoInfo) []string {
		var out []string
		for _, candidate := range info.Candidates {
			out = append(out, candidate.Path)
		}
		return out
	}
	branch := repos.inspect(repo, "", "", false)
	if branch.Error != "" || branch.Tag != "" || strings.Join(paths(branch), ",") != "new/openapi.yaml" {
		t.Fatalf("branch = %+v", branch)
	}
	tagged := repos.inspect(repo, "", "v1.0.0", false)
	if tagged.Error != "" || tagged.Tag != "v1.0.0" || tagged.Branch != "main" || strings.Join(paths(tagged), ",") != "old/openapi.yaml" {
		t.Fatalf("tagged = %+v", tagged)
	}
	if missing := repos.inspect(repo, "", "v9", false); !strings.Contains(missing.Error, "tag v9 was not found") {
		t.Fatalf("missing = %+v", missing)
	}
}
