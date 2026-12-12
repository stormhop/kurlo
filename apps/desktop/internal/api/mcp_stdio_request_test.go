package api

import (
	"bufio"
	"context"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func TestMCPRequestStdioHelperProcess(t *testing.T) {
	if os.Getenv("KURLO_MCP_REQUEST_HELPER") != "1" {
		t.Skip("helper process")
	}
	fmt.Fprintln(os.Stderr, "helper started")
	var writeMu sync.Mutex
	write := func(format string, args ...any) {
		writeMu.Lock()
		defer writeMu.Unlock()
		fmt.Printf(format+"\n", args...)
	}
	pings := map[string]chan struct{}{}
	var pingMu sync.Mutex
	initialized := false
	scanner := bufio.NewScanner(os.Stdin)
	for scanner.Scan() {
		var message struct {
			ID     json.RawMessage `json:"id"`
			Method string          `json:"method"`
			Params struct {
				ProtocolVersion string         `json:"protocolVersion"`
				Name            string         `json:"name"`
				Arguments       map[string]any `json:"arguments"`
				Meta            map[string]any `json:"_meta"`
			} `json:"params"`
			Result json.RawMessage `json:"result"`
		}
		if json.Unmarshal(scanner.Bytes(), &message) != nil {
			continue
		}
		if message.Method == "" && len(message.ID) > 0 {
			pingMu.Lock()
			if done := pings[string(message.ID)]; done != nil {
				close(done)
				delete(pings, string(message.ID))
			}
			pingMu.Unlock()
			continue
		}
		if len(message.ID) == 0 {
			continue
		}
		fmt.Fprintf(os.Stderr, "handled %s token=%s\n", message.Method, os.Getenv("HELPER_TOKEN"))
		id := string(message.ID)
		switch {
		case message.Method == "initialize":
			initialized = true
			version := message.Params.ProtocolVersion
			if forced := os.Getenv("HELPER_VERSION"); forced != "" {
				version = forced
			}
			write(`{"jsonrpc":"2.0","id":%s,"result":{"protocolVersion":%q,"capabilities":{"tools":{}},"serverInfo":{"name":"request-helper","version":"2"},"instructions":"Use echo."}}`, id, version)
		case message.Method == "server/discover":
			if message.Params.Meta == nil {
				write(`{"jsonrpc":"2.0","id":%s,"error":{"code":-32602,"message":"missing _meta"}}`, id)
				continue
			}
			write(`{"jsonrpc":"2.0","id":%s,"result":{"supportedVersions":["2026-07-28"],"capabilities":{"tools":{}},"_meta":{"io.modelcontextprotocol/serverInfo":{"name":"stateless-helper","version":"3"}}}}`, id)
		case !initialized && message.Params.Meta == nil:
			write(`{"jsonrpc":"2.0","id":%s,"error":{"code":-32002,"message":"not initialized"}}`, id)
		case message.Method == "tools/list":
			write(`{"jsonrpc":"2.0","method":"notifications/message","params":{"level":"info","data":"listing"}}`)
			write(`{"jsonrpc":"2.0","id":%s,"result":{"tools":[{"name":"echo","inputSchema":{"type":"object","properties":{"text":{"type":"string"}}}}]}}`, id)
		case message.Method == "tools/call":
			switch message.Params.Name {
			case "echo":
				text, _ := message.Params.Arguments["text"].(string)
				write(`{"jsonrpc":"2.0","id":%s,"result":{"content":[{"type":"text","text":%q}]}}`, id, text+" token="+os.Getenv("HELPER_TOKEN"))
			case "pid":
				write(`{"jsonrpc":"2.0","id":%s,"result":{"content":[{"type":"text","text":"%d"}]}}`, id, os.Getpid())
			case "cwd":
				dir, _ := os.Getwd()
				write(`{"jsonrpc":"2.0","id":%s,"result":{"content":[{"type":"text","text":%q}]}}`, id, dir)
			case "fail":
				write(`{"jsonrpc":"2.0","id":%s,"error":{"code":-32000,"message":"tool failed","data":{"why":"bad input"}}}`, id)
			case "slow":
				go func() {
					time.Sleep(3 * time.Second)
					write(`{"jsonrpc":"2.0","id":%s,"result":{"content":[{"type":"text","text":"late"}]}}`, id)
				}()
			case "crash":
				fmt.Fprintln(os.Stderr, "boom: the helper crashed")
				os.Exit(3)
			case "ping-client":
				done := make(chan struct{})
				pingMu.Lock()
				pings["\"srv-1\""] = done
				pingMu.Unlock()
				write(`{"jsonrpc":"2.0","id":"srv-1","method":"ping"}`)
				go func() {
					select {
					case <-done:
						write(`{"jsonrpc":"2.0","id":%s,"result":{"content":[{"type":"text","text":"pong received"}]}}`, id)
					case <-time.After(2 * time.Second):
						write(`{"jsonrpc":"2.0","id":%s,"error":{"code":-32001,"message":"no pong"}}`, id)
					}
				}()
			}
		default:
			write(`{"jsonrpc":"2.0","id":%s,"error":{"code":-32601,"message":"nope"}}`, id)
		}
	}
	os.Exit(0)
}

func helperCommandLine() string {
	return `"` + strings.ReplaceAll(os.Args[0], `\`, `\\`) + `" -test.run=^TestMCPRequestStdioHelperProcess$`
}

func stdioRequest(method string) model.HttpRequest {
	return model.HttpRequest{
		RequestID:    "req-stdio",
		WorkspaceID:  "ws",
		McpTransport: "stdio",
		McpCommand:   helperCommandLine(),
		McpEnv: []model.KeyValue{
			{Key: "KURLO_MCP_REQUEST_HELPER", Value: "1", Enabled: true},
			{Key: "HELPER_TOKEN", Value: "s3cret", Enabled: true},
			{Key: "DISABLED", Value: "x", Enabled: false},
		},
		McpMethod:               method,
		SecretEnvironmentValues: []string{"s3cret"},
	}
}

func stdioCall(name string, args string) model.HttpRequest {
	req := stdioRequest("tools/call")
	req.McpName = name
	req.McpArguments = args
	return req
}

func newStdioTestApp(t *testing.T) *App {
	t.Helper()
	app := NewApp()
	t.Cleanup(app.mcpStdio.closeAll)
	return app
}

func firstText(t *testing.T, resp model.McpResponse) string {
	t.Helper()
	if resp.Error != "" || len(resp.Content) == 0 {
		t.Fatalf("response = %+v", resp)
	}
	return resp.Content[0].Text
}

func TestSendMcpStdioDiscoversListsAndCallsTools(t *testing.T) {
	app := newStdioTestApp(t)

	discovered := app.SendMcpRequest(stdioRequest("server/discover"))
	if discovered.Error != "" || discovered.ServerName != "request-helper" || discovered.ServerVersion != "2" || discovered.Instructions != "Use echo." {
		t.Fatalf("discover = %+v", discovered)
	}
	if discovered.ProtocolVersion != "2025-11-25" || strings.Join(discovered.Capabilities, ",") != "tools" || strings.Join(discovered.SupportedVersions, ",") != "2025-11-25" {
		t.Fatalf("discover = %+v", discovered)
	}
	if !strings.Contains(discovered.Stderr, "helper started") || !strings.Contains(discovered.Stderr, "handled initialize") {
		t.Fatalf("stderr = %q", discovered.Stderr)
	}
	if strings.Contains(discovered.Stderr, "s3cret") || !strings.Contains(discovered.Stderr, "token=[secret]") {
		t.Fatalf("stderr must hide secret values: %q", discovered.Stderr)
	}

	listed := app.SendMcpRequest(stdioRequest("tools/list"))
	if listed.Error != "" || len(listed.Tools) != 1 || listed.Tools[0].Name != "echo" {
		t.Fatalf("list = %+v", listed)
	}
	if len(listed.Notifications) != 1 || listed.Notifications[0].Method != "notifications/message" || !strings.Contains(listed.Notifications[0].Params, "listing") {
		t.Fatalf("notifications = %+v", listed.Notifications)
	}
	if strings.Contains(listed.Stderr, "helper started") || !strings.Contains(listed.Stderr, "handled tools/list") {
		t.Fatalf("stderr should only hold this call's output: %q", listed.Stderr)
	}
	if listed.HTTP.StatusCode != 200 || !strings.Contains(listed.HTTP.Body, `"tools"`) {
		t.Fatalf("http = %+v", listed.HTTP)
	}

	if text := firstText(t, app.SendMcpRequest(stdioCall("echo", `{"text":"hi"}`))); text != "hi token=s3cret" {
		t.Fatalf("echo = %q", text)
	}
	first := firstText(t, app.SendMcpRequest(stdioCall("pid", "")))
	second := firstText(t, app.SendMcpRequest(stdioCall("pid", "")))
	if first != second {
		t.Fatalf("calls should reuse one process: %s then %s", first, second)
	}
	home, _ := os.UserHomeDir()
	if dir := firstText(t, app.SendMcpRequest(stdioCall("cwd", ""))); filepath.Clean(dir) != filepath.Clean(home) {
		if resolved, err := filepath.EvalSymlinks(home); err != nil || filepath.Clean(dir) != filepath.Clean(resolved) {
			t.Fatalf("server should start in the home folder %q, got %q", home, dir)
		}
	}
}

func TestSendMcpStdioRunsRequestScripts(t *testing.T) {
	app := newStdioTestApp(t)
	req := stdioRequest("tools/list")
	req.PreRequestScript = `pm.environment.set("before", pm.request.body.raw.indexOf("tools/list") >= 0 ? "yes" : "no")`
	req.TestScript = `pm.test("one tool", () => pm.expect(pm.response.json().result.tools.length).to.equal(1)); postman.setNextRequest("Next")`

	resp := app.SendMcpRequest(req)
	if resp.Error != "" || len(resp.HTTP.TestResult.Tests) != 1 || !resp.HTTP.TestResult.Tests[0].Passed {
		t.Fatalf("tests = %+v error=%q", resp.HTTP.TestResult, resp.Error)
	}
	if resp.HTTP.EnvironmentUpdates["before"] != "yes" {
		t.Fatalf("pre-request script did not see the JSON-RPC body: %+v", resp.HTTP.EnvironmentUpdates)
	}
	if resp.HTTP.TestResult.NextRequest == nil || *resp.HTTP.TestResult.NextRequest != "Next" {
		t.Fatalf("next request = %v", resp.HTTP.TestResult.NextRequest)
	}
}

func TestSendMcpStdioReportsToolErrorsAndCrashes(t *testing.T) {
	app := newStdioTestApp(t)

	failed := app.SendMcpRequest(stdioCall("fail", ""))
	if failed.RPCErrorCode != -32000 || failed.RPCErrorMessage != "tool failed" || !strings.Contains(failed.RPCErrorData, "bad input") {
		t.Fatalf("fail = %+v", failed)
	}

	before := firstText(t, app.SendMcpRequest(stdioCall("pid", "")))
	crashed := app.SendMcpRequest(stdioCall("crash", ""))
	if !strings.Contains(crashed.Error, "boom: the helper crashed") {
		t.Fatalf("crash = %+v", crashed)
	}
	after := firstText(t, app.SendMcpRequest(stdioCall("pid", "")))
	if before == after {
		t.Fatalf("a crashed server should start again on the next send, pid stayed %s", after)
	}
}

func TestSendMcpStdioCancelAndTimeoutKeepTheServer(t *testing.T) {
	app := newStdioTestApp(t)
	pid := firstText(t, app.SendMcpRequest(stdioCall("pid", "")))

	go func() {
		time.Sleep(150 * time.Millisecond)
		app.CancelRequest("req-stdio")
	}()
	started := time.Now()
	canceled := app.SendMcpRequest(stdioCall("slow", ""))
	if canceled.Error != "Request canceled" || time.Since(started) > 2*time.Second {
		t.Fatalf("cancel = %+v after %s", canceled, time.Since(started))
	}

	timed := stdioCall("slow", "")
	timed.TimeoutMs = 200
	if out := app.SendMcpRequest(timed); out.Error != "the MCP server did not answer within 200 ms" {
		t.Fatalf("timeout = %+v", out)
	}
	if again := firstText(t, app.SendMcpRequest(stdioCall("pid", ""))); again != pid {
		t.Fatalf("cancel and timeout should keep the server running: %s then %s", pid, again)
	}
}

func TestRestartMcpServerStartsANewProcess(t *testing.T) {
	app := newStdioTestApp(t)
	before := firstText(t, app.SendMcpRequest(stdioCall("pid", "")))
	if msg := app.RestartMcpServer(stdioRequest("tools/call")); msg != "" {
		t.Fatal(msg)
	}
	if after := firstText(t, app.SendMcpRequest(stdioCall("pid", ""))); after == before {
		t.Fatalf("restart kept pid %s", after)
	}
}

func TestSendMcpStdioClosesTheOldServerWhenTheCommandChanges(t *testing.T) {
	app := newStdioTestApp(t)
	discover := stdioRequest("server/discover")
	discover.RequestID = "mcp-discover-req-stdio-1"
	discover.McpRequestID = "req-stdio"
	if out := app.SendMcpRequest(discover); out.Error != "" {
		t.Fatal(out.Error)
	}
	first := stdioCall("pid", "")
	first.McpRequestID = "req-stdio"
	firstText(t, app.SendMcpRequest(first))
	app.mcpStdio.mu.Lock()
	var old *mcpStdioServer
	for _, server := range app.mcpStdio.servers {
		old = server
	}
	app.mcpStdio.mu.Unlock()

	changed := stdioCall("pid", "")
	changed.McpRequestID = "req-stdio"
	changed.McpEnv = append(changed.McpEnv, model.KeyValue{Key: "EXTRA", Value: "1", Enabled: true})
	firstText(t, app.SendMcpRequest(changed))

	deadline := time.Now().Add(5 * time.Second)
	for old.client.alive() {
		if time.Now().After(deadline) {
			t.Fatal("the server for the old command is still running")
		}
		time.Sleep(20 * time.Millisecond)
	}
	app.mcpStdio.mu.Lock()
	count := len(app.mcpStdio.servers)
	app.mcpStdio.mu.Unlock()
	if count != 1 {
		t.Fatalf("servers = %d", count)
	}
}

func TestSendMcpStdioAnswersServerPings(t *testing.T) {
	app := newStdioTestApp(t)
	if text := firstText(t, app.SendMcpRequest(stdioCall("ping-client", ""))); text != "pong received" {
		t.Fatalf("ping = %q", text)
	}
}

func TestSendMcpStdioSpeaksTheStatelessRevisionWhenAsked(t *testing.T) {
	app := newStdioTestApp(t)
	req := stdioRequest("server/discover")
	req.McpProtocolVersion = model.McpDefaultProtocolVersion
	resp := app.SendMcpRequest(req)
	if resp.Error != "" || resp.ServerName != "stateless-helper" || resp.ProtocolVersion != model.McpDefaultProtocolVersion {
		t.Fatalf("stateless discover = %+v", resp)
	}
}

func TestSendMcpStdioExplainsSetupProblems(t *testing.T) {
	app := newStdioTestApp(t)
	cases := []struct {
		name    string
		edit    func(*model.HttpRequest)
		message string
	}{
		{"empty command", func(r *model.HttpRequest) { r.McpCommand = "  " }, "enter the command that starts the MCP server"},
		{"missing program", func(r *model.HttpRequest) { r.McpCommand = "kurlo-no-such-mcp-server --stdio" }, "kurlo-no-such-mcp-server was not found"},
		{"unclosed quote", func(r *model.HttpRequest) { r.McpCommand = `node "server.js` }, `unclosed " quote`},
		{"unknown protocol", func(r *model.HttpRequest) { r.McpProtocolVersion = "1999-01-01" }, "Kurlo does not speak MCP 1999-01-01"},
		{"bad env name", func(r *model.HttpRequest) {
			r.McpEnv = append(r.McpEnv, model.KeyValue{Key: "A=B", Value: "x", Enabled: true})
		}, "cannot contain ="},
		{"unsupported version answer", func(r *model.HttpRequest) {
			r.McpEnv = append(r.McpEnv, model.KeyValue{Key: "HELPER_VERSION", Value: "2024-01-01", Enabled: true})
		}, `answered initialize with MCP "2024-01-01"`},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			req := stdioRequest("tools/list")
			tc.edit(&req)
			resp := app.SendMcpRequest(req)
			if !strings.Contains(resp.Error, tc.message) {
				t.Fatalf("error = %q, want %q", resp.Error, tc.message)
			}
		})
	}
}

func TestSendMcpStdioResolvesTemplates(t *testing.T) {
	app := newStdioTestApp(t)
	req := stdioCall("echo", `{"text":"hi"}`)
	req.McpEnv[1].Value = "{{token}}"
	req.ResolveTemplates = true
	req.TemplateValues = map[string]string{"token": "from-env"}
	if text := firstText(t, app.SendMcpRequest(req)); text != "hi token=from-env" {
		t.Fatalf("echo = %q", text)
	}
}

func TestSplitCommandLine(t *testing.T) {
	t.Parallel()
	cases := map[string][]string{
		`npx -y @modelcontextprotocol/server-everything`: {"npx", "-y", "@modelcontextprotocol/server-everything"},
		`  node   "my server.js"  --port=3000 `:          {"node", "my server.js", "--port=3000"},
		`python -c 'print("hi")'`:                        {"python", "-c", `print("hi")`},
		`"C:\Program Files\nodejs\npx.cmd" -y pkg`:       {`C:\Program Files\nodejs\npx.cmd`, "-y", "pkg"},
		`echo "say \"hi\"" ""`:                           {"echo", `say "hi"`, ""},
		`uvx mcp-server-fetch`:                           {"uvx", "mcp-server-fetch"},
	}
	for line, want := range cases {
		got, err := splitCommandLine(line)
		if err != nil || strings.Join(got, "|") != strings.Join(want, "|") || len(got) != len(want) {
			t.Fatalf("%s: got %q %v, want %q", line, got, err, want)
		}
	}
	if _, err := splitCommandLine(`node 'x`); err == nil {
		t.Fatal("expected an unclosed quote error")
	}
}

func TestMCPStdioEnvironmentHelpers(t *testing.T) {
	t.Parallel()
	if got := parseLoginShellPath([]byte("motd\n__KURLO_PATH__/a:/b__KURLO_PATH__\n")); got != "/a:/b" {
		t.Fatalf("parse = %q", got)
	}
	if got := parseLoginShellPath([]byte("no markers")); got != "" {
		t.Fatalf("parse = %q", got)
	}
	sep := string(os.PathListSeparator)
	if got := mergePathLists("/a"+sep+"/b", "/b"+sep+"/c", ""); got != "/a"+sep+"/b"+sep+"/c" {
		t.Fatalf("merge = %q", got)
	}
	env := setEnvironmentValue([]string{"A=1", "B=2"}, "A", "3")
	if environmentValue(env, "A") != "3" || environmentValue(env, "B") != "2" || len(env) != 2 {
		t.Fatalf("env = %v", env)
	}
	if runtime.GOOS == "windows" {
		return
	}
	dir := t.TempDir()
	tool := filepath.Join(dir, "fake-mcp")
	if err := os.WriteFile(tool, []byte("#!/bin/sh\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "not-executable"), []byte(""), 0o644); err != nil {
		t.Fatal(err)
	}
	if got, err := lookPathIn("fake-mcp", "/nonexistent"+sep+dir); err != nil || got != tool {
		t.Fatalf("lookPath = %q %v", got, err)
	}
	if _, err := lookPathIn("not-executable", dir); err == nil {
		t.Fatal("a file without the executable bit must not be found")
	}
}

func TestLoginShellPathReadsTheShellPath(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("no login shell on Windows")
	}
	dir := t.TempDir()
	shell := filepath.Join(dir, "fake-shell")
	if err := os.WriteFile(shell, []byte("#!/bin/sh\necho 'welcome'\nPATH=/from/login:/usr/bin\nexport PATH\neval \"$2\"\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	if got := readLoginShellPath(shell, 5*time.Second); got != "/from/login:/usr/bin" {
		t.Fatalf("path = %q", got)
	}
	slow := filepath.Join(dir, "slow-shell")
	if err := os.WriteFile(slow, []byte("#!/bin/sh\nsleep 10\n"), 0o755); err != nil {
		t.Fatal(err)
	}
	started := time.Now()
	if got := readLoginShellPath(slow, 300*time.Millisecond); got != "" || time.Since(started) > 3*time.Second {
		t.Fatalf("slow shell = %q after %s", got, time.Since(started))
	}
}

func TestMCPServerRefusesStdioRequests(t *testing.T) {
	server, _ := flowServer(t)
	root := writeFlowWorkspace(t, server.URL, []flowRequest{{id: "local", name: "Local server"}})
	path := filepath.Join(root, "workspaces/Demo/collections/Flow/requests/GET-local.yml")
	if err := os.WriteFile(path, []byte(strings.Join([]string{
		"version: 1",
		"request:",
		"  id: local",
		"  name: Local server",
		"  filesystemName: GET-local",
		"  requestType: mcp",
		"  isDraft: false",
		"  collectionId: col",
		"  collection: Flow",
		"  folderPath: []",
		"  url: \"\"",
		"  mcpTransport: stdio",
		"  mcpCommand: npx -y some-server",
		"  mcpMethod: tools/list",
		"  auth:",
		"    type: none",
		"  settings: {}",
		"",
	}, "\n")), 0o644); err != nil {
		t.Fatal(err)
	}
	s := newMCPServer(mcpServerOptions{workspace: root}, nil)
	_, err := s.toolRunRequest(context.Background(), json.RawMessage(`{"request":"Flow/Local server"}`))
	if err == nil || !strings.Contains(err.Error(), "runs only in the Kurlo app") {
		t.Fatalf("err = %v", err)
	}
}

func TestSendMcpStdioStartsOneProcessForConcurrentSends(t *testing.T) {
	app := newStdioTestApp(t)
	var wg sync.WaitGroup
	pids := make([]string, 6)
	for i := range pids {
		wg.Add(1)
		go func() {
			defer wg.Done()
			req := stdioCall("pid", "")
			req.RequestID = fmt.Sprintf("req-%d", i)
			resp := app.SendMcpRequest(req)
			if len(resp.Content) > 0 {
				pids[i] = resp.Content[0].Text
			} else {
				pids[i] = "error: " + resp.Error
			}
		}()
	}
	wg.Wait()
	for _, pid := range pids {
		if pid != pids[0] || strings.HasPrefix(pid, "error") {
			t.Fatalf("pids = %v", pids)
		}
	}
}
