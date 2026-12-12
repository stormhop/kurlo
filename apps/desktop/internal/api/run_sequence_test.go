package api

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
)

type flowRequest struct {
	id, name, pre, test string
}

func writeFlowWorkspace(t *testing.T, baseURL string, requests []flowRequest) string {
	t.Helper()
	root := t.TempDir()
	write := func(rel, content string) {
		path := filepath.Join(root, rel)
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatalf("mkdir: %v", err)
		}
		if err := os.WriteFile(path, []byte(content), 0o644); err != nil {
			t.Fatalf("write: %v", err)
		}
	}
	indent := func(src string) string {
		lines := strings.Split(strings.TrimRight(src, "\n"), "\n")
		for i, line := range lines {
			lines[i] = "    " + line
		}
		return strings.Join(lines, "\n")
	}
	ids := make([]string, len(requests))
	for i, req := range requests {
		ids[i] = req.id
	}
	write("kurlo.yml", "version: 1\nformat: kurlo.workspace.yaml.v1\nworkspaceOrder:\n  - ws\n")
	write("workspaces/Demo/workspace.yml", "version: 1\nworkspace:\n  id: ws\n  name: Demo\n  filesystemName: Demo\n  collectionOrder:\n    - col\n")
	write("workspaces/Demo/collections/Flow/collection.yml", strings.Join([]string{
		"version: 1",
		"requestOrder: [" + strings.Join(ids, ", ") + "]",
		"collection:",
		"  id: col",
		"  workspaceId: ws",
		"  name: Flow",
		"  filesystemName: Flow",
		"  defaults:",
		"    settings: {}",
		"",
	}, "\n"))
	write("workspaces/Demo/environments/Local.yml", strings.Join([]string{
		"version: 1",
		"environment:",
		"  id: env",
		"  workspaceId: ws",
		"  name: Local",
		"  filesystemName: Local",
		"  values:",
		"    - id: 1",
		"      enabled: true",
		"      key: baseUrl",
		"      value: " + baseURL,
		"",
	}, "\n"))
	for _, req := range requests {
		lines := []string{
			"version: 1",
			"request:",
			"  id: " + req.id,
			"  name: " + req.name,
			"  filesystemName: GET-" + req.id,
			"  requestType: http",
			"  isDraft: false",
			"  collectionId: col",
			"  collection: Flow",
			"  folderPath: []",
			"  method: GET",
			"  url: \"{{baseUrl}}/" + req.id + "\"",
			"  auth:",
			"    type: none",
			"  bodyType: none",
			"  bodyContent: \"\"",
		}
		if req.pre != "" {
			lines = append(lines, "  preRequestScriptJs: |", indent(req.pre))
		}
		if req.test != "" {
			lines = append(lines, "  testScriptJs: |", indent(req.test))
		}
		lines = append(lines, "  settings: {}", "")
		write("workspaces/Demo/collections/Flow/requests/GET-"+req.id+".yml", strings.Join(lines, "\n"))
	}
	return root
}

type pathRecorder struct {
	mu    sync.Mutex
	paths []string
}

func (r *pathRecorder) record(path string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	r.paths = append(r.paths, strings.TrimPrefix(path, "/"))
}

func (r *pathRecorder) joined() string {
	r.mu.Lock()
	defer r.mu.Unlock()
	return strings.Join(r.paths, ",")
}

func flowServer(t *testing.T) (*httptest.Server, *pathRecorder) {
	t.Helper()
	httpTransports.closeAll()
	t.Cleanup(httpTransports.closeAll)
	recorder := &pathRecorder{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		recorder.record(r.URL.Path)
		fmt.Fprint(w, `{"ok":true}`)
	}))
	t.Cleanup(server.Close)
	return server, recorder
}

type flowReport struct {
	Results []struct {
		Name      string `json:"name"`
		Iteration int    `json:"iteration"`
		Error     string `json:"error"`
		Skipped   bool   `json:"skipped"`
	} `json:"results"`
}

func runFlowCLI(t *testing.T, root string, opts cliOptions) (int, flowReport, string) {
	t.Helper()
	var out, errOut bytes.Buffer
	opts.workspace = root
	opts.env = "Local"
	opts.reporters = []string{"json"}
	if opts.iterations == 0 {
		opts.iterations = 1
	}
	opts.stdout, opts.stderr = &out, &errOut
	code := runCLI(opts)
	var report flowReport
	if err := json.Unmarshal(out.Bytes(), &report); err != nil {
		t.Fatalf("json report: %v\n%s\n%s", err, out.String(), errOut.String())
	}
	return code, report, out.String()
}

func (r flowReport) sequence() string {
	names := make([]string, len(r.Results))
	for i, result := range r.Results {
		names[i] = fmt.Sprintf("%d:%s", result.Iteration, result.Name)
	}
	return strings.Join(names, ",")
}

var pollingFlow = []flowRequest{
	{id: "login", name: "Login", test: `pm.environment.set("attempt", "0")`},
	{id: "poll", name: "Poll", test: `var attempt = Number(pm.environment.get("attempt")) + 1
pm.environment.set("attempt", String(attempt))
pm.test("attempt " + attempt, function () {})
postman.setNextRequest(attempt < 3 ? "Poll" : "Report")`},
	{id: "cleanup", name: "Cleanup"},
	{id: "report", name: "Report"},
}

func TestRunCLIFollowsSetNextRequestLoopsAndJumps(t *testing.T) {
	server, recorder := flowServer(t)
	root := writeFlowWorkspace(t, server.URL, pollingFlow)

	code, report, raw := runFlowCLI(t, root, cliOptions{iterations: 2})
	if code != 0 {
		t.Fatalf("exit code = %d\n%s", code, raw)
	}
	want := "1:Login,1:Poll,1:Poll,1:Poll,1:Report,2:Login,2:Poll,2:Poll,2:Poll,2:Report"
	if got := report.sequence(); got != want {
		t.Fatalf("sequence = %s, want %s", got, want)
	}
	if got := recorder.joined(); got != "login,poll,poll,poll,report,login,poll,poll,poll,report" {
		t.Fatalf("server saw %s", got)
	}
}

func TestRunCLISetNextRequestFindsRequestsByID(t *testing.T) {
	server, recorder := flowServer(t)
	root := writeFlowWorkspace(t, server.URL, []flowRequest{
		{id: "first", name: "First", pre: `pm.execution.setNextRequest("third")`},
		{id: "second", name: "Second"},
		{id: "third", name: "Third"},
	})

	code, _, raw := runFlowCLI(t, root, cliOptions{})
	if code != 0 || recorder.joined() != "first,third" {
		t.Fatalf("exit %d, server saw %s\n%s", code, recorder.joined(), raw)
	}
}

func TestRunCLISetNextRequestNullEndsOnlyTheIteration(t *testing.T) {
	server, recorder := flowServer(t)
	root := writeFlowWorkspace(t, server.URL, []flowRequest{
		{id: "first", name: "First", test: `postman.setNextRequest(null)`},
		{id: "second", name: "Second"},
	})

	code, report, raw := runFlowCLI(t, root, cliOptions{iterations: 3})
	if code != 0 {
		t.Fatalf("exit code = %d\n%s", code, raw)
	}
	if got := report.sequence(); got != "1:First,2:First,3:First" {
		t.Fatalf("sequence = %s", got)
	}
	if recorder.joined() != "first,first,first" {
		t.Fatalf("server saw %s", recorder.joined())
	}
}

func TestRunCLIFailsWhenSetNextRequestNamesAMissingRequest(t *testing.T) {
	server, recorder := flowServer(t)
	root := writeFlowWorkspace(t, server.URL, []flowRequest{
		{id: "first", name: "First", test: `postman.setNextRequest("Lgoin")`},
		{id: "second", name: "Second"},
	})

	code, report, raw := runFlowCLI(t, root, cliOptions{iterations: 2})
	if code != 1 {
		t.Fatalf("exit code = %d, want 1\n%s", code, raw)
	}
	if got := report.sequence(); got != "1:First,2:First" {
		t.Fatalf("sequence = %s", got)
	}
	if !strings.Contains(report.Results[0].Error, `setNextRequest: no request named "Lgoin" in this run`) {
		t.Fatalf("error = %q", report.Results[0].Error)
	}
	if recorder.joined() != "first,first" {
		t.Fatalf("server saw %s", recorder.joined())
	}
}

func TestRunCLISetNextRequestOnlyReachesSelectedRequests(t *testing.T) {
	server, recorder := flowServer(t)
	root := writeFlowWorkspace(t, server.URL, []flowRequest{
		{id: "first", name: "First", test: `postman.setNextRequest("Draft")`},
		{id: "second", name: "Second"},
	})
	draft := filepath.Join(root, "workspaces/Demo/collections/Flow/requests/GET-draft.yml")
	if err := os.WriteFile(draft, []byte(strings.Join([]string{
		"version: 1",
		"request:",
		"  id: draft",
		"  name: Draft",
		"  filesystemName: GET-draft",
		"  requestType: ws",
		"  isDraft: false",
		"  collectionId: col",
		"  collection: Flow",
		"  folderPath: []",
		"  method: GET",
		"  url: \"ws://127.0.0.1:1/socket\"",
		"  auth:",
		"    type: none",
		"  settings: {}",
		"",
	}, "\n")), 0o644); err != nil {
		t.Fatal(err)
	}

	code, report, raw := runFlowCLI(t, root, cliOptions{})
	if code != 1 || !strings.Contains(report.Results[0].Error, `no request named "Draft"`) || recorder.joined() != "first" {
		t.Fatalf("exit %d, server saw %s\n%s", code, recorder.joined(), raw)
	}
}

func TestRunCLIFailFastStopsAJumpingRun(t *testing.T) {
	server, recorder := flowServer(t)
	root := writeFlowWorkspace(t, server.URL, []flowRequest{
		{id: "first", name: "First", test: `postman.setNextRequest("Third")`},
		{id: "second", name: "Second"},
		{id: "third", name: "Third", test: `pm.test("fails", function () { pm.expect(1).to.equal(2) }); postman.setNextRequest("First")`},
	})

	code, report, raw := runFlowCLI(t, root, cliOptions{iterations: 2, failFast: true})
	if code != 1 || report.sequence() != "1:First,1:Third" || recorder.joined() != "first,third" {
		t.Fatalf("exit %d sequence %s server %s\n%s", code, report.sequence(), recorder.joined(), raw)
	}
}

func TestRunCLIHonoursSetNextRequestOnASkippedRequest(t *testing.T) {
	server, recorder := flowServer(t)
	root := writeFlowWorkspace(t, server.URL, []flowRequest{
		{id: "first", name: "First", pre: `pm.execution.skipRequest(); pm.execution.setNextRequest("Third")`},
		{id: "second", name: "Second"},
		{id: "third", name: "Third"},
	})

	code, report, raw := runFlowCLI(t, root, cliOptions{})
	if code != 0 || report.sequence() != "1:First,1:Third" || !report.Results[0].Skipped || recorder.joined() != "third" {
		t.Fatalf("exit %d sequence %s server %s\n%s", code, report.sequence(), recorder.joined(), raw)
	}
}

func TestRunCLITestScriptOverridesThePreRequestTarget(t *testing.T) {
	server, recorder := flowServer(t)
	root := writeFlowWorkspace(t, server.URL, []flowRequest{
		{id: "first", name: "First", pre: `postman.setNextRequest("Second")`, test: `postman.setNextRequest("Third")`},
		{id: "second", name: "Second"},
		{id: "third", name: "Third"},
	})

	code, _, raw := runFlowCLI(t, root, cliOptions{})
	if code != 0 || recorder.joined() != "first,third" {
		t.Fatalf("exit %d server %s\n%s", code, recorder.joined(), raw)
	}
}

func TestMCPRunCollectionFollowsSetNextRequest(t *testing.T) {
	server, recorder := flowServer(t)
	root := writeFlowWorkspace(t, server.URL, pollingFlow)
	s := newMCPServer(mcpServerOptions{workspace: root}, nil)

	result, err := s.toolRunCollection(context.Background(), json.RawMessage(`{"collection":"Flow","environment":"Local"}`))
	if err != nil {
		t.Fatal(err)
	}
	out := result.(mcpCollectionRun)
	names := make([]string, len(out.Results))
	for i, r := range out.Results {
		names[i] = r.Name
	}
	if got := strings.Join(names, ","); got != "Login,Poll,Poll,Poll,Report" {
		t.Fatalf("sequence = %s", got)
	}
	if out.Summary["stoppedEarly"] != false || out.Summary["ok"] != true || out.Summary["requests"] != 5 {
		t.Fatalf("summary = %+v", out.Summary)
	}
	if recorder.joined() != "login,poll,poll,poll,report" {
		t.Fatalf("server saw %s", recorder.joined())
	}
}

func TestMCPRunCollectionReportsAMissingSetNextRequestTarget(t *testing.T) {
	server, _ := flowServer(t)
	root := writeFlowWorkspace(t, server.URL, []flowRequest{
		{id: "first", name: "First", test: `postman.setNextRequest("Nowhere")`},
		{id: "second", name: "Second"},
	})
	s := newMCPServer(mcpServerOptions{workspace: root}, nil)

	result, err := s.toolRunCollection(context.Background(), json.RawMessage(`{"collection":"Flow","environment":"Local"}`))
	if err != nil {
		t.Fatal(err)
	}
	out := result.(mcpCollectionRun)
	if len(out.Results) != 1 || !strings.Contains(out.Results[0].Error, `no request named "Nowhere"`) || out.Summary["ok"] != false {
		t.Fatalf("outcome = %+v", out)
	}
}

func TestWalkRunIterationStopsAnEndlessLoop(t *testing.T) {
	t.Parallel()

	self := "loop"
	requests := []cliSavedRequest{{ID: "loop", Name: "Loop"}, {ID: "after", Name: "After"}}
	sent := 0
	var emitted []cliRunResult
	finished := walkRunIteration(requests, func(req cliSavedRequest) (cliRunResult, bool) {
		sent++
		return cliRunResult{Name: req.Name, next: &self}, true
	}, func(result cliRunResult) bool {
		emitted = append(emitted, result)
		return true
	})
	if !finished || sent != runnerMaxStepsPerIteration || len(emitted) != runnerMaxStepsPerIteration {
		t.Fatalf("finished=%v sent=%d emitted=%d", finished, sent, len(emitted))
	}
	last := emitted[len(emitted)-1]
	if !strings.Contains(last.Error, "stopped the iteration after 10000 requests") || emitted[0].Error != "" {
		t.Fatalf("first=%q last=%q", emitted[0].Error, last.Error)
	}
}

func TestRunnerNextIndexPrefersIDsAndTheFirstMatchingName(t *testing.T) {
	t.Parallel()

	requests := []cliSavedRequest{{ID: "a", Name: "Same"}, {ID: "b", Name: "Same"}, {ID: "Same", Name: "Other"}}
	target := func(value string) *string { return &value }
	cases := []struct {
		next    *string
		want    int
		problem bool
	}{
		{nil, 1, false},
		{target(""), 3, false},
		{target("Same"), 2, false},
		{target("b"), 1, false},
		{target("Other"), 2, false},
		{target("missing"), 3, true},
	}
	for _, tc := range cases {
		got, problem := runnerNextIndex(requests, 0, tc.next)
		if got != tc.want || (problem != "") != tc.problem {
			t.Fatalf("next %v: got %d %q", tc.next, got, problem)
		}
	}
}
