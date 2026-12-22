package api

import (
	"bytes"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/api/state"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func savedRunServer(t *testing.T) *httptest.Server {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		body, _ := io.ReadAll(r.Body)
		_ = json.NewEncoder(w).Encode(map[string]string{"path": r.URL.Path, "auth": r.Header.Get("Authorization"), "body": string(body), "token": "t-" + string(body)})
	}))
	t.Cleanup(server.Close)
	return server
}

func TestScriptRunsASavedRequestAndUsesWhatItSets(t *testing.T) {
	server := savedRunServer(t)
	values := map[string]string{"baseUrl": server.URL, "user": "ann", "token": "old"}
	login := model.HttpRequest{
		Name: "Login", CollectionID: "col", Method: "POST", URL: "{{baseUrl}}/login", BodyType: "text", Body: "{{user}}",
		TestScript: `pm.environment.set("token", pm.response.json().token); pm.collectionVariables.set("logins", "1"); pm.test("never", () => pm.expect(1).to.equal(2))`,
		ProxyMode:  "off", TemplateValues: values, ResolveTemplates: true,
	}
	req := model.HttpRequest{
		Name: "Orders", CollectionID: "col", Method: "GET", URL: "{{baseUrl}}/orders", ProxyMode: "off",
		Headers:           []model.KeyValue{{Key: "Authorization", Value: "Bearer {{token}}", Enabled: true}},
		PreRequestScript:  `const res = await pm.execution.runRequest("Auth/Login", { variables: { user: "bob" } }); pm.test("called", () => pm.expect(res.json().path).to.equal("/login"));`,
		AllowSendRequest:  true,
		ScriptTimeoutMs:   10000,
		TemplateValues:    values,
		ResolveTemplates:  true,
		ScriptEnvironment: map[string]string{"baseUrl": server.URL, "user": "ann", "token": "old"},
		ScriptVariables:   map[string]string{},
		LinkedRequests:    []model.LinkedRequest{{ID: "req-login", Collection: "Shop", Path: "Auth/Login", Request: login}},
	}
	resp := sendRequest(t.Context(), req, state.New(), newCookieJarRegistry(), newPreflightCache())
	if resp.Error != "" || !strings.Contains(resp.Body, `"auth":"Bearer t-bob"`) {
		t.Fatalf("body = %s, error = %q", resp.Body, resp.Error)
	}
	if resp.EnvironmentUpdates["token"] != "t-bob" || resp.CollectionVariableUpdates["logins"] != "1" {
		t.Fatalf("updates = %v, %v", resp.EnvironmentUpdates, resp.CollectionVariableUpdates)
	}
	if tests := resp.PreRequestResult.Tests; len(tests) != 1 || !tests[0].Passed {
		t.Fatalf("tests = %+v", tests)
	}
	logs := strings.Join(resp.PreRequestResult.Logs, "\n")
	if !strings.Contains(logs, `runRequest "Auth/Login" → 200 OK`) || !strings.Contains(logs, "test failed: never") {
		t.Fatalf("logs = %s", logs)
	}
}

func TestScriptRunOfASavedRequestFailsClearly(t *testing.T) {
	server := savedRunServer(t)
	loop := model.HttpRequest{Name: "Loop", Method: "GET", URL: server.URL, ProxyMode: "off", AllowSendRequest: true, ScriptTimeoutMs: 10000, PreRequestScript: `pm.execution.runRequest("Loop")`}
	linked := []model.LinkedRequest{{ID: "loop", Path: "Loop", Request: loop}}
	tests := []struct {
		name, script, want string
		allow              bool
	}{
		{"off", `pm.execution.runRequest("Loop")`, "pm.execution.runRequest is disabled", false},
		{"missing", `pm.execution.runRequest("Nope")`, `no saved HTTP or GraphQL request called "Nope"`, true},
		{"empty", `pm.execution.runRequest()`, "requires the name or id", true},
		{"cycle", `pm.execution.runRequest("Loop")`, "is already running", true},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			req := loop
			req.PreRequestScript, req.AllowSendRequest, req.LinkedRequests = tc.script, tc.allow, linked
			resp := sendRequest(t.Context(), req, state.New(), nil, nil)
			if !strings.Contains(resp.Error, tc.want) {
				t.Fatalf("error = %q", resp.Error)
			}
		})
	}
}

func TestSavedRunTargets(t *testing.T) {
	names, dynamic := savedRunTargets("pm.execution.runRequest('It\\'s'); pm.execution.runRequest( \"A/B\", {}); pm.execution.runRequest(`C`)")
	if !reflect.DeepEqual(names, []string{"It's", "A/B", "C"}) || dynamic {
		t.Fatalf("names = %q, dynamic = %v", names, dynamic)
	}
	if _, dynamic := savedRunTargets("runRequest(name)"); !dynamic {
		t.Fatal("a variable name was not noticed")
	}
}

func writeCalledRequest(t *testing.T, root string) {
	t.Helper()
	target := filepath.Join(root, "workspaces", "Demo", "collections", "Smoke", "requests", "Login.yml")
	matches, _ := filepath.Glob(filepath.Join(root, "workspaces", "Demo", "collections", "Smoke", "*", "*.yml"))
	if len(matches) > 0 {
		target = filepath.Join(filepath.Dir(matches[0]), "Login.yml")
	}
	content := "version: 1\nrequest:\n  id: req-login\n  name: Login\n  filesystemName: Login\n  requestType: http\n  collectionId: col\n  collection: Smoke\n  method: POST\n  url: \"{{baseUrl}}/login\"\n  auth:\n    type: none\n  bodyType: text\n  rawBodyType: text\n  bodyContent: bob\n  testScriptJs: pm.environment.set(\"token\", pm.response.json().token)\n"
	if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(target, []byte(content), 0o644); err != nil {
		t.Fatal(err)
	}
}

func TestCLIRunsASavedRequestFromAScript(t *testing.T) {
	server := savedRunServer(t)
	root := writeScriptWorkspace(t, server.URL, `pm.execution.runRequest("Login")`, `pm.test("token", () => pm.expect(pm.environment.get("token")).to.equal("t-bob"))`)
	writeCalledRequest(t, root)
	var out, errOut bytes.Buffer
	code := runCLI(cliOptions{workspace: root, env: "Local", collection: "Smoke", iterations: 1, allowSendRequest: true, scriptTimeoutMs: 10000, reporters: []string{"cli"}, stdout: &out, stderr: &errOut})
	if code != 0 || !strings.Contains(out.String(), "1/1 assertions") {
		t.Fatalf("exit %d\n%s\n%s", code, out.String(), errOut.String())
	}
}

func TestMCPRunsASavedRequestFromAScript(t *testing.T) {
	useTempConfigDir(t, t.TempDir())
	server := savedRunServer(t)
	root := writeScriptWorkspace(t, server.URL, `pm.execution.runRequest("Login")`, `pm.test("token", () => pm.expect(pm.environment.get("token")).to.equal("t-bob"))`)
	writeCalledRequest(t, root)
	h := startMCPHarness(t, mcpServerOptions{workspace: root, allowSendRequest: true})
	var result struct {
		TestsPassed int    `json:"testsPassed"`
		Error       string `json:"error"`
	}
	h.tool("run_request", map[string]any{"request": "Scripted", "environment": "Local"}, &result)
	if result.TestsPassed != 1 || result.Error != "" {
		t.Fatalf("result = %+v", result)
	}
}
