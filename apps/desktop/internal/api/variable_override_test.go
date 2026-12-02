package api

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"sync"
	"testing"
)

func overrideWorkspace(t *testing.T, url string, vars []any, script string) string {
	t.Helper()
	root := t.TempDir()
	workspaces := []map[string]any{{"id": "ws", "name": "Demo"}}
	collections := []map[string]any{{"id": "col", "workspaceId": "ws", "name": "Smoke"}}
	requests := []map[string]any{{
		"id": "req", "collectionId": "col", "name": "Probe", "method": "POST", "url": url, "requestType": "http",
		"auth": map[string]any{"type": "none"}, "vars": vars, "testScriptJs": script,
	}}
	ensureStoreFilesystemNames(workspaces, collections, requests, nil, nil, false)
	if err := writeFilesystemWorkspaceStore(root, workspaces, collections, requests, nil, nil, nil); err != nil {
		t.Fatal(err)
	}
	return root
}

func pathServer(t *testing.T) (string, func() []string) {
	t.Helper()
	var mu sync.Mutex
	var paths []string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		paths = append(paths, r.URL.Path)
	}))
	t.Cleanup(server.Close)
	return server.URL, func() []string {
		mu.Lock()
		defer mu.Unlock()
		return append([]string(nil), paths...)
	}
}

func requestVar(key, value string, secret bool) map[string]any {
	return map[string]any{"id": 1, "key": key, "value": value, "enabled": true, "secret": secret}
}

func TestRunCLIVarFlagWinsOverRequestVariables(t *testing.T) {
	saved, savedPaths := pathServer(t)
	chosen, chosenPaths := pathServer(t)
	script := `console.log("pin " + pm.variables.get("pin")); pm.test("flag", () => pm.expect(pm.variables.get("baseUrl")).to.equal("` + chosen + `"))`
	root := overrideWorkspace(t, "{{baseUrl}}/{{full}}", []any{
		requestVar("baseUrl", saved, false), requestVar("region", "eu", false), requestVar("full", "{{region}}-x", false), requestVar("pin", "0000", true),
	}, script)
	var out bytes.Buffer
	code := runCLI(cliOptions{workspace: root, reporters: []string{"cli"}, verbose: true, iterations: 1, stdout: &out, stderr: &out,
		vars: map[string]string{"baseUrl": chosen, "region": "us", "pin": "98765"}})
	if code != 0 || len(savedPaths()) != 0 || !reflect.DeepEqual(chosenPaths(), []string{"/us-x"}) {
		t.Fatalf("code=%d saved=%v chosen=%v output=%s", code, savedPaths(), chosenPaths(), out.String())
	}
	if strings.Contains(out.String(), "98765") {
		t.Fatalf("the override of a secret variable was printed: %s", out.String())
	}
}

func TestRunCLIDataRowReachesDerivedRequestVariables(t *testing.T) {
	server, paths := pathServer(t)
	root := overrideWorkspace(t, server+"/{{derived}}/{{own}}", []any{requestVar("derived", "{{tenant}}-x", false), requestVar("own", "saved", false)}, "")
	data := filepath.Join(t.TempDir(), "rows.json")
	if err := os.WriteFile(data, []byte(`[{"tenant":"one","own":"a"},{"tenant":"two","own":"b"}]`), 0o600); err != nil {
		t.Fatal(err)
	}
	var out bytes.Buffer
	code := runCLI(cliOptions{workspace: root, reporters: []string{"cli"}, dataFile: data, stdout: &out, stderr: &out, vars: map[string]string{"tenant": "default", "own": "flag"}})
	if code != 0 || !reflect.DeepEqual(paths(), []string{"/one-x/a", "/two-x/b"}) {
		t.Fatalf("code=%d paths=%v output=%s", code, paths(), out.String())
	}
}

func TestMCPVariablesWinOverRequestVariables(t *testing.T) {
	saved, savedPaths := pathServer(t)
	chosen, chosenPaths := pathServer(t)
	s := newMCPServer(mcpServerOptions{workspace: overrideWorkspace(t, "{{baseUrl}}/orders", []any{requestVar("baseUrl", saved, false)}, "")}, nil)
	args, _ := json.Marshal(map[string]any{"request": "Smoke/Probe", "variables": map[string]any{"baseUrl": chosen}})
	if target := agentRunTargets(s, "run_request", args); !reflect.DeepEqual(target.urls, []string{chosen + "/orders"}) {
		t.Fatalf("the approval must check the address that is called: %v", target.urls)
	}
	if _, err := s.toolRunRequest(context.Background(), args); err != nil {
		t.Fatal(err)
	}
	collection, _ := json.Marshal(map[string]any{"variables": map[string]any{"baseUrl": chosen}})
	if _, err := s.toolRunCollection(context.Background(), collection); err != nil {
		t.Fatal(err)
	}
	if len(savedPaths()) != 0 || len(chosenPaths()) != 2 {
		t.Fatalf("saved=%v chosen=%v", savedPaths(), chosenPaths())
	}
}

func TestLoadCLIVarFlagWinsOverRequestVariables(t *testing.T) {
	root, _ := writeCLILoadFixture(t, "http://127.0.0.1:1")
	workspaces, collections, requests, environments, err := loadCLIWorkspace(root)
	if err != nil {
		t.Fatal(err)
	}
	for i := range requests {
		requests[i].Vars = []cliKV{{Key: "baseUrl", Value: "https://saved.test", Enabled: true, Secret: true}, {Key: "page", Value: "2", Enabled: true}}
	}
	entry := loadCLIEntries(root, workspaces, collections, "col-smoke")[0]
	plan, err := buildCLILoadPlan(root, loadCLIOptions{vars: map[string]string{"baseUrl": "https://flag.test"}}, entry, requests, environments)
	if err != nil {
		t.Fatal(err)
	}
	for _, request := range plan.Requests {
		if len(request.Variables) != 1 || request.Variables[0].Name != "page" {
			t.Fatalf("request variables: %+v", request.Variables)
		}
	}
	for _, variable := range plan.Variables {
		if variable.Name == "baseUrl" && (variable.Value != "https://flag.test" || !variable.Secret) {
			t.Fatalf("baseUrl: %+v", variable)
		}
	}
}
