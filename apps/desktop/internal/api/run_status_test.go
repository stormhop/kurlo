package api

import (
	"bytes"
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func statusServer(t *testing.T) *httptest.Server {
	t.Helper()
	httpTransports.closeAll()
	t.Cleanup(httpTransports.closeAll)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if strings.HasPrefix(r.URL.Path, "/missing") {
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	t.Cleanup(server.Close)
	return server
}

func TestRunnerJudgesErrorStatusLikeTheApp(t *testing.T) {
	t.Parallel()
	passing := []cliTestResult{{Name: "ok", Passed: true}}
	cases := []struct {
		name   string
		result cliRunResult
		want   string
	}{
		{"success", cliRunResult{StatusCode: 200, statusText: "200 OK"}, ""},
		{"redirect", cliRunResult{StatusCode: 302, statusText: "302 Found"}, ""},
		{"error without tests", cliRunResult{StatusCode: 404, statusText: "404 Not Found"}, "404 Not Found"},
		{"error without status text", cliRunResult{StatusCode: 503}, "HTTP 503"},
		{"expected error", cliRunResult{StatusCode: 404, statusText: "404 Not Found", checked: true, Tests: passing, TestsPassed: 1, TestsTotal: 1}, ""},
		{"only a pre-request test", cliRunResult{StatusCode: 500, statusText: "500 Boom", Tests: passing, TestsPassed: 1, TestsTotal: 1}, "500 Boom"},
		{"failed test keeps its own reason", cliRunResult{StatusCode: 500, statusText: "500 Boom", checked: true, TestsTotal: 1}, ""},
		{"transport error stays", cliRunResult{StatusCode: 500, statusText: "500 Boom", Error: "timeout"}, "timeout"},
		{"skipped", cliRunResult{StatusCode: 500, Skipped: true}, ""},
		{"secret in status", cliRunResult{StatusCode: 401, statusText: "401 bad hunter2secret", secrets: []string{"hunter2secret"}}, "401 bad [secret]"},
	}
	for _, c := range cases {
		c.result.judgeStatus()
		if c.result.Error != c.want {
			t.Errorf("%s: error = %q, want %q", c.name, c.result.Error, c.want)
		}
	}
}

func TestRunCLIFailsOnAnErrorStatusWithoutTests(t *testing.T) {
	server := statusServer(t)
	root := writeFlowWorkspace(t, server.URL, []flowRequest{
		{id: "missing", name: "Missing"},
		{id: "after", name: "After"},
	})
	var out bytes.Buffer
	code := runCLI(cliOptions{workspace: root, env: "Local", reporters: []string{"cli", "junit"}, iterations: 1, verbose: true, stdout: &out, stderr: &out})
	if code != 1 {
		t.Fatalf("exit = %d, want 1\n%s", code, out.String())
	}
	for _, want := range []string{"2 requests, 1 passed, 1 failed", "404 Not Found", `failures="1"`, "← 404"} {
		if !strings.Contains(out.String(), want) {
			t.Errorf("no %q in\n%s", want, out.String())
		}
	}

	out.Reset()
	code = runCLI(cliOptions{workspace: root, env: "Local", reporters: []string{"cli"}, iterations: 1, failFast: true, stdout: &out, stderr: &out})
	if code != 1 || !strings.Contains(out.String(), "1 requests, 0 passed, 1 failed") {
		t.Fatalf("fail-fast exit = %d\n%s", code, out.String())
	}
}

func TestRunCLIPassesAnErrorStatusTheTestsExpect(t *testing.T) {
	server := statusServer(t)
	root := writeFlowWorkspace(t, server.URL, []flowRequest{
		{id: "missing", name: "Missing", test: `pm.test("is missing", () => pm.expect(pm.response.code).to.equal(404))`},
	})
	var out bytes.Buffer
	if code := runCLI(cliOptions{workspace: root, env: "Local", reporters: []string{"cli"}, iterations: 1, stdout: &out, stderr: &out}); code != 0 {
		t.Fatalf("exit = %d, want 0\n%s", code, out.String())
	}
}

func TestMCPRunCollectionFailsOnAnErrorStatusWithoutTests(t *testing.T) {
	server := statusServer(t)
	root := writeFlowWorkspace(t, server.URL, []flowRequest{{id: "missing", name: "Missing"}})
	s := newMCPServer(mcpServerOptions{workspace: root}, nil)
	result, err := s.toolRunCollection(context.Background(), json.RawMessage(`{"collection":"Flow","environment":"Local"}`))
	if err != nil {
		t.Fatal(err)
	}
	out := result.(mcpCollectionRun)
	if out.Summary["ok"] != false || out.Summary["failed"] != 1 || out.Results[0].Error != "404 Not Found" {
		t.Fatalf("outcome = %+v", out)
	}
}

func TestRunCLIJSONReportNamesTheRequestFile(t *testing.T) {
	server := statusServer(t)
	root := writeYAMLWorkspace(t, server.URL)
	requests := filepath.Join(root, "workspaces", "Demo", "collections", "Smoke", "requests")
	if err := os.MkdirAll(filepath.Join(requests, "moved"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.Rename(filepath.Join(requests, "GET-2-chain.yml"), filepath.Join(requests, "moved", "renamed.yml")); err != nil {
		t.Fatal(err)
	}
	var out bytes.Buffer
	runCLI(cliOptions{workspace: root, env: "Local", reporters: []string{"json"}, iterations: 1, stdout: &out, stderr: &out})
	var report struct {
		Results []struct{ RequestID, File string } `json:"results"`
	}
	if err := json.Unmarshal(out.Bytes(), &report); err != nil {
		t.Fatalf("%v\n%s", err, out.String())
	}
	want := map[string]string{
		"req-ok":   "workspaces/Demo/collections/Smoke/requests/GET-1-ok.yml",
		"req-fail": "workspaces/Demo/collections/Smoke/requests/moved/renamed.yml",
	}
	if len(report.Results) != len(want) {
		t.Fatalf("results = %+v", report.Results)
	}
	for _, result := range report.Results {
		if result.File != want[result.RequestID] {
			t.Errorf("%s: file = %q, want %q", result.RequestID, result.File, want[result.RequestID])
		}
	}
}
