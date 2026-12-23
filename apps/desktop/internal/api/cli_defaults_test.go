package api

import (
	"bytes"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
)

func writeDefaultsWorkspace(t *testing.T, baseURL, collectionDefaults, requestBody string) string {
	t.Helper()
	root := t.TempDir()
	write := func(rel, content string) {
		p := filepath.Join(root, rel)
		if err := os.MkdirAll(filepath.Dir(p), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(p, []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write("kurlo.yml", "version: 1\nformat: kurlo.workspace.yaml.v1\nworkspaceOrder:\n  - ws\n")
	write("workspaces/Demo/workspace.yml", "version: 1\nworkspace:\n  id: ws\n  name: Demo\n  filesystemName: Demo\n  collectionOrder:\n    - col\n")
	write("workspaces/Demo/collections/Smoke/collection.yml", strings.Join([]string{
		"version: 1",
		"collection:",
		"  id: col",
		"  workspaceId: ws",
		"  name: Smoke",
		"  filesystemName: Smoke",
		"  requestOrder: [req]",
		"  defaults:",
		collectionDefaults,
		"",
	}, "\n"))
	write("workspaces/Demo/collections/Smoke/requests/GET-x.yml", strings.Join([]string{
		"version: 1",
		"request:",
		"  id: req",
		"  name: X",
		"  filesystemName: GET-x",
		"  requestType: http",
		"  isDraft: false",
		"  collectionId: col",
		"  collection: Smoke",
		"  folderPath: []",
		"  method: GET",
		"  url: " + baseURL + "/x",
		requestBody,
		"",
	}, "\n"))
	return root
}

func TestRunCLIAppliesCollectionAuthForInherit(t *testing.T) {
	httpTransports.closeAll()
	t.Cleanup(httpTransports.closeAll)

	var sawAuth string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		sawAuth = r.Header.Get("Authorization")
		fmt.Fprint(w, "{}")
	}))
	defer server.Close()

	root := writeDefaultsWorkspace(t, server.URL, strings.Join([]string{
		"    auth:",
		"      type: bearer",
		"      bearerToken: collection-token",
		"    settings: {}",
	}, "\n"), strings.Join([]string{
		"  auth:",
		"    type: inherit",
		"  bodyType: none",
		"  bodyContent: \"\"",
		"  settings: {}",
	}, "\n"))

	var out bytes.Buffer
	code := runCLI(cliOptions{workspace: root, reporters: []string{"cli"}, iterations: 1, stdout: &out, stderr: &out})
	if code != 0 {
		t.Fatalf("expected exit 0, got %d\n%s", code, out.String())
	}
	if sawAuth != "Bearer collection-token" {
		t.Errorf("Authorization = %q, want the collection's bearer token", sawAuth)
	}
}

func TestRunCLIInheritWithoutCollectionAuthSendsNone(t *testing.T) {
	httpTransports.closeAll()
	t.Cleanup(httpTransports.closeAll)

	var sawAuth string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		sawAuth = r.Header.Get("Authorization")
		fmt.Fprint(w, "{}")
	}))
	defer server.Close()

	root := writeDefaultsWorkspace(t, server.URL, "    settings: {}", strings.Join([]string{
		"  auth:",
		"    type: inherit",
		"  bodyType: none",
		"  bodyContent: \"\"",
		"  settings: {}",
	}, "\n"))

	var out bytes.Buffer
	if code := runCLI(cliOptions{workspace: root, reporters: []string{"cli"}, iterations: 1, stdout: &out, stderr: &out}); code != 0 {
		t.Fatalf("expected exit 0, got %d\n%s", code, out.String())
	}
	if sawAuth != "" {
		t.Errorf("Authorization = %q, want none", sawAuth)
	}
}

func TestRunCLIAppliesCollectionScriptSettings(t *testing.T) {
	httpTransports.closeAll()
	t.Cleanup(httpTransports.closeAll)

	helper := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"token":"from-helper"}`))
	}))
	defer helper.Close()

	var sawAuth string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		sawAuth = r.Header.Get("Authorization")
		fmt.Fprint(w, "{}")
	}))
	defer server.Close()

	root := writeDefaultsWorkspace(t, server.URL, strings.Join([]string{
		"    settings:",
		"      scriptTimeoutMs: 8000",
		"      allowSendRequest: true",
	}, "\n"), strings.Join([]string{
		"  auth:",
		"    type: none",
		"  bodyType: none",
		"  bodyContent: \"\"",
		"  preRequestScriptJs: |",
		"    const start = Date.now()",
		"    while (Date.now() - start < 2400) { }",
		"    const res = pm.sendRequest(\"" + helper.URL + "/token\")",
		"    pm.request.headers.set(\"Authorization\", \"Bearer \" + res.json().token)",
		"  settings: {}",
	}, "\n"))

	var out bytes.Buffer
	code := runCLI(cliOptions{workspace: root, reporters: []string{"cli"}, iterations: 1, stdout: &out, stderr: &out})
	if code != 0 {
		t.Fatalf("expected exit 0 with the collection's script settings, got %d\n%s", code, out.String())
	}
	if sawAuth != "Bearer from-helper" {
		t.Errorf("Authorization = %q, want the token pm.sendRequest fetched", sawAuth)
	}
}

func TestRunCLIWaitsForAsyncCollectionScripts(t *testing.T) {
	httpTransports.closeAll()
	helper := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"token":"async"}`))
	}))
	defer helper.Close()
	var sawAuth, sawStep string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		sawAuth, sawStep = r.Header.Get("Authorization"), r.Header.Get("X-Step")
		_, _ = w.Write([]byte(`{}`))
	}))
	defer server.Close()

	root := writeDefaultsWorkspace(t, server.URL, strings.Join([]string{
		"    preRequestScriptJs: |",
		"      (async () => {",
		"        const res = await pm.sendRequest(\"" + helper.URL + "/token\")",
		"        pm.environment.set(\"token\", res.json().token)",
		"      })()",
		"    settings:",
		"      allowSendRequest: true",
	}, "\n"), strings.Join([]string{
		"  auth:",
		"    type: none",
		"  bodyType: none",
		"  bodyContent: \"\"",
		"  preRequestScriptJs: |",
		"    pm.request.headers.set(\"Authorization\", \"Bearer \" + pm.environment.get(\"token\"))",
		"    setTimeout(() => pm.request.headers.set(\"X-Step\", \"after timer\"), 20)",
		"  testScriptJs: |",
		"    pm.test(\"async\", async () => { await new Promise(r => setTimeout(r, 5)); pm.expect(pm.response.code).to.equal(201) })",
		"  settings: {}",
	}, "\n"))

	var out bytes.Buffer
	code := runCLI(cliOptions{workspace: root, reporters: []string{"cli"}, iterations: 1, stdout: &out, stderr: &out})
	if sawAuth != "Bearer async" || sawStep != "after timer" {
		t.Errorf("Authorization = %q, X-Step = %q\n%s", sawAuth, sawStep, out.String())
	}
	if code == 0 || !strings.Contains(out.String(), "expected 200 to equal 201") {
		t.Errorf("a failing async test passed: exit %d\n%s", code, out.String())
	}
}

func TestRunCLIAppliesCollectionHeadersAndScripts(t *testing.T) {
	httpTransports.closeAll()
	t.Cleanup(httpTransports.closeAll)

	var sawClient, sawOwn, sawScript string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		sawClient = r.Header.Get("X-Client")
		sawOwn = r.Header.Get("X-Own")
		sawScript = r.Header.Get("X-From-Script")
		fmt.Fprint(w, "{}")
	}))
	defer server.Close()

	root := writeDefaultsWorkspace(t, server.URL, strings.Join([]string{
		"    headers:",
		"      - id: 1",
		"        enabled: true",
		"        key: X-Client",
		"        value: kurlo",
		"    preRequestScript: |",
		`      throw new Error("old collection script");`,
		"    preRequestScriptJs: |",
		"      pm.request.headers.set(\"X-From-Script\", \"collection\")",
		"    testScriptJs: |",
		"      pm.test(\"collection assertion ran\", () => pm.expect(pm.response.code).to.equal(200))",
		"    settings: {}",
	}, "\n"), strings.Join([]string{
		"  auth:",
		"    type: none",
		"  headers:",
		"    - id: 1",
		"      enabled: true",
		"      key: X-Own",
		"      value: mine",
		"  testScript: |",
		`    throw new Error("old request script");`,
		"  bodyType: none",
		"  bodyContent: \"\"",
		"  settings: {}",
	}, "\n"))

	var out bytes.Buffer
	code := runCLI(cliOptions{workspace: root, reporters: []string{"json"}, iterations: 1, stdout: &out, stderr: &out})
	if code != 0 {
		t.Fatalf("expected exit 0, got %d\n%s", code, out.String())
	}
	if sawClient != "kurlo" {
		t.Errorf("collection header missing: X-Client = %q", sawClient)
	}
	if sawOwn != "mine" {
		t.Errorf("request header lost: X-Own = %q", sawOwn)
	}
	if sawScript != "collection" {
		t.Errorf("collection pre-request script did not run: X-From-Script = %q", sawScript)
	}
	if !strings.Contains(out.String(), "collection assertion ran") {
		t.Errorf("collection test script did not run:\n%s", out.String())
	}
}

func TestRunCLIRequestTestsUseCollectionTestHelpers(t *testing.T) {
	httpTransports.closeAll()
	t.Cleanup(httpTransports.closeAll)

	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		fmt.Fprint(w, "{}")
	}))
	defer server.Close()

	root := writeDefaultsWorkspace(t, server.URL, strings.Join([]string{
		"    preRequestScriptJs: |",
		"      scripts = { log: function (text) { console.log(\"BEFORE-\" + text) } }",
		"    testScriptJs: |",
		"      scripts = { log: function (text) { console.log(\"AFTER-\" + text); pm.test(\"collection helper \" + text, () => {}) } }",
		"    settings: {}",
	}, "\n"), strings.Join([]string{
		"  auth:",
		"    type: none",
		"  preRequestScriptJs: |",
		"    scripts.log(1)",
		"  testScriptJs: |",
		"    scripts.log(1)",
		"  bodyType: none",
		"  bodyContent: \"\"",
		"  settings: {}",
	}, "\n"))

	var out bytes.Buffer
	code := runCLI(cliOptions{workspace: root, reporters: []string{"json"}, iterations: 1, stdout: &out, stderr: &out})
	if code != 0 {
		t.Fatalf("expected exit 0, got %d\n%s", code, out.String())
	}
	for _, want := range []string{"BEFORE-1", "AFTER-1", "collection helper 1"} {
		if !strings.Contains(out.String(), want) {
			t.Errorf("missing %q:\n%s", want, out.String())
		}
	}
	if strings.Contains(out.String(), "is not defined") {
		t.Errorf("request test could not see the collection helper:\n%s", out.String())
	}
}

func TestMergeCollectionAuth(t *testing.T) {
	collectionAuth := cliAuth{Type: "bearer", BearerToken: "t"}

	if got := mergeCollectionAuth(collectionAuth, cliAuth{Type: "inherit"}); got.Type != "bearer" {
		t.Errorf("inherit should take the collection auth, got %q", got.Type)
	}
	own := cliAuth{Type: "basic", BasicUser: "u"}
	if got := mergeCollectionAuth(collectionAuth, own); got.Type != "basic" {
		t.Errorf("request auth should win, got %q", got.Type)
	}
	if got := mergeCollectionAuth(cliAuth{Type: "none"}, cliAuth{Type: "inherit"}); got.Type != "none" {
		t.Errorf("got %q, want none", got.Type)
	}
	if got := mergeCollectionAuth(cliAuth{}, cliAuth{Type: "inherit"}); got.Type != "none" {
		t.Errorf("got %q, want none", got.Type)
	}
	if got := mergeCollectionAuth(cliAuth{Type: "inherit"}, cliAuth{Type: "inherit"}); got.Type != "none" {
		t.Errorf("got %q, want none", got.Type)
	}
}

func TestMergeDefaultRows(t *testing.T) {
	defaults := []cliKV{{Key: "X-Client", Value: "kurlo", Enabled: true}, {Key: "Accept", Value: "application/json", Enabled: true}}
	request := []cliKV{{Key: "accept", Value: "text/plain", Enabled: true}}

	merged := mergeDefaultRows(defaults, request)
	if len(merged) != 2 {
		t.Fatalf("expected 2 rows, got %#v", merged)
	}
	if merged[0].Key != "X-Client" || merged[1].Key != "accept" {
		t.Errorf("unexpected merge order/content: %#v", merged)
	}
	if merged[1].Value != "text/plain" {
		t.Errorf("request header should win: %#v", merged[1])
	}
}

func TestMergeDefaultRowsSkipsBlankKeys(t *testing.T) {
	merged := mergeDefaultRows([]cliKV{{Key: "  ", Value: "x"}}, nil)
	if len(merged) != 0 {
		t.Errorf("blank keys should be dropped, got %#v", merged)
	}
}

func TestJoinScripts(t *testing.T) {
	if got := joinScripts("a", "", "  ", "b"); got != "a\n\nb" {
		t.Errorf("got %q", got)
	}
	if got := joinScripts("", ""); got != "" {
		t.Errorf("got %q, want empty", got)
	}
}

func TestMergeCollectionSettingsFillsOnlyUnset(t *testing.T) {
	yes := true
	no := false
	defaults := cliSettings{HTTPVersion: "2", TimeoutMs: intPointer(5000), EnableSSLVerification: &yes, MaxRedirects: 3}
	req := cliSettings{TimeoutMs: intPointer(1000), EnableSSLVerification: &no}

	merged := mergeCollectionSettings(defaults, req, nil)
	if merged.TimeoutMs == nil || *merged.TimeoutMs != 1000 {
		t.Errorf("request timeout should win, got %v", merged.TimeoutMs)
	}
	if merged.EnableSSLVerification == nil || *merged.EnableSSLVerification {
		t.Error("an explicit false on the request must not be overwritten by the default")
	}
	if merged.HTTPVersion != "2" {
		t.Errorf("unset httpVersion should come from defaults, got %q", merged.HTTPVersion)
	}
	if merged.MaxRedirects != 3 {
		t.Errorf("unset maxRedirects should come from defaults, got %d", merged.MaxRedirects)
	}
}

func TestApplyCollectionDefaultsWithoutCollection(t *testing.T) {
	req := cliSavedRequest{Auth: cliAuth{Type: "inherit"}}
	got := applyCollectionDefaults(req, nil)
	if got.Auth.Type != "none" {
		t.Errorf("a missing collection should resolve inherit to none, got %q", got.Auth.Type)
	}
}

func intPointer(value int) *int {
	return &value
}

func TestCLIRequestOptsOutOfCollectionSettings(t *testing.T) {
	collection := strings.Join([]string{
		"    settings:",
		"      httpVersion: \"1.1\"",
		"      enableSSLVerification: false",
		"      followRedirects: false",
		"      followOriginalMethod: true",
		"      followAuthorizationHeader: true",
		"      removeRefererHeader: true",
		"      encodeUrlAutomatically: false",
		"      disableCookieJar: true",
		"      maxRedirects: 3",
		"      timeoutMs: 5000",
		"      scriptTimeoutMs: 9000",
		"      allowSendRequest: true",
		"      compressRequestBody: true",
		"      hostOverrides: api.example.test:443:127.0.0.1",
		"      proxyUrl: http://127.0.0.1:9999",
		"      clientCertPath: client.pem",
		"      clientKeyPath: client.key",
	}, "\n")
	keys := []string{"httpVersion", "enableSSLVerification", "followRedirects", "followOriginalMethod", "followAuthorizationHeader", "removeRefererHeader", "encodeUrlAutomatically", "disableCookieJar", "maxRedirects", "timeoutMs", "scriptTimeoutMs", "allowSendRequest", "compressRequestBody", "hostOverrides", "proxyUrl", "clientCertPath", "clientKeyPath"}
	settingsFor := func(t *testing.T, overrides string) cliSettings {
		t.Helper()
		root := writeDefaultsWorkspace(t, "http://127.0.0.1:1", collection, "  auth:\n    type: none\n  bodyType: none\n  bodyContent: \"\"\n  settings: {}"+overrides)
		_, collections, requests, _, err := loadCLIWorkspace(root)
		if err != nil {
			t.Fatal(err)
		}
		return applyCollectionDefaults(requests[0], &collections[0]).Settings
	}

	inherited := settingsFor(t, "")
	if !inherited.FollowAuthorizationHeader || !inherited.RemoveRefererHeader || !inherited.CompressRequestBody || inherited.HostOverrides == "" || inherited.MaxRedirects != 3 {
		t.Errorf("a request without overrides should use the collection settings: %+v", inherited)
	}
	built := buildHTTPRequest(cliSavedRequest{Method: "GET", URL: "http://127.0.0.1:1", Settings: inherited}, nil, nil, 0)
	if !built.FollowAuthorizationHeader || !built.RemoveRefererHeader {
		t.Errorf("redirect header settings did not reach the request: %+v", built)
	}

	overrides := "\n  settingsOverrides:"
	for _, key := range keys {
		overrides += "\n    " + key + ": true"
	}
	if own := settingsFor(t, overrides); !reflect.DeepEqual(own, cliSettings{}) {
		t.Errorf("settings the request returned to their defaults came from the collection: %+v", own)
	}

	partial := settingsFor(t, "\n  settingsOverrides:\n    hostOverrides: true")
	if partial.HostOverrides != "" || !partial.CompressRequestBody {
		t.Errorf("only the overridden setting should leave the collection: %+v", partial)
	}
}

func TestCLIRequestTimeoutFromSavedFiles(t *testing.T) {
	cases := []struct {
		name       string
		collection string
		request    string
		want       int
	}{
		{"default when neither sets it", "    settings: {}", "  settings: {}", defaultCLIRequestTimeoutMs},
		{"explicit zero turns it off", "    settings: {}", "  settings:\n    timeoutMs: 0", 0},
		{"collection default fills an unset request", "    settings:\n      timeoutMs: 5000", "  settings: {}", 5000},
		{"request zero beats the collection default", "    settings:\n      timeoutMs: 5000", "  settings:\n    timeoutMs: 0", 0},
		{"request value beats the collection default", "    settings:\n      timeoutMs: 5000", "  settings:\n    timeoutMs: 750", 750},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			root := writeDefaultsWorkspace(t, "http://127.0.0.1:1", tc.collection, strings.Join([]string{
				"  auth:",
				"    type: none",
				"  bodyType: none",
				"  bodyContent: \"\"",
				tc.request,
			}, "\n"))
			_, collections, requests, _, err := loadCLIWorkspace(root)
			if err != nil {
				t.Fatal(err)
			}
			if len(collections) != 1 || len(requests) != 1 {
				t.Fatalf("expected one collection and one request, got %d and %d", len(collections), len(requests))
			}
			built := buildHTTPRequest(applyCollectionDefaults(requests[0], &collections[0]), nil, nil, 0)
			if built.TimeoutMs != tc.want {
				t.Fatalf("timeoutMs = %d, want %d", built.TimeoutMs, tc.want)
			}
		})
	}
}

func TestRunCLICompactAndLegacyRows(t *testing.T) {
	for _, tc := range []struct{ name, active string }{{"compact", ""}, {"legacy", ", enabled: true, description: ''"}} {
		t.Run(tc.name, func(t *testing.T) {
			observed := make(chan *http.Request, 1)
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				observed <- r
				w.WriteHeader(http.StatusNoContent)
			}))
			defer server.Close()
			root := writeDefaultsWorkspace(t, server.URL,
				"    headers:\n      - {key: X-Inherited, value: shared"+tc.active+"}\n      - {key: X-Inherited-Off, value: ignored, enabled: false}",
				"  headers:\n    - {key: X-Own, value: own"+tc.active+"}\n    - {key: X-Off, value: ignored, enabled: false}\n  params:\n    - {key: on, value: active"+tc.active+"}\n    - {key: off, value: ignored, enabled: false}")
			var out bytes.Buffer
			if code := runCLI(cliOptions{workspace: root, reporters: []string{"json"}, iterations: 1, stdout: &out, stderr: &out}); code != 0 {
				t.Fatalf("CLI exited %d: %s", code, out.String())
			}
			select {
			case r := <-observed:
				if r.Header.Get("X-Inherited") != "shared" || r.Header.Get("X-Own") != "own" || r.Header.Get("X-Off") != "" || r.Header.Get("X-Inherited-Off") != "" || r.URL.Query().Get("on") != "active" || r.URL.Query().Has("off") {
					t.Fatalf("unexpected request: %s %#v", r.URL, r.Header)
				}
			default:
				t.Fatal("request did not reach the server")
			}
		})
	}
}
