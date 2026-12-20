package api

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func TestRouterAIConnectionUsesCreditsAndTextModels(t *testing.T) {
	var paths []string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		paths = append(paths, r.URL.Path)
		if r.Header.Get("Authorization") != "Bearer sk-router-test" {
			t.Errorf("authorization on %s = %q", r.URL.Path, r.Header.Get("Authorization"))
		}
		switch r.URL.Path {
		case "/api/v1/credits":
			_, _ = w.Write([]byte(`{"data":{"total_credits":100}}`))
		case "/api/v1/models":
			_, _ = w.Write([]byte(`{"data":[{"id":"text-tools","name":"Text tools","architecture":{"output_modalities":["text"]},"supported_parameters":["tools"]},{"id":"image","architecture":{"output_modalities":["image"]},"supported_parameters":["tools"]},{"id":"video","architecture":{"output_modalities":["video"]}},{"id":"text-no-tools","architecture":{"output_modalities":["text"]},"supported_parameters":["temperature"]},{"id":"legacy","supported_parameters":["tools"]}]}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()
	result := listAiConnectionModels(context.Background(), server.Client(), model.AiConnectionRouterAI, server.URL+"/api/v1", "sk-router-test")
	if !result.OK || strings.Join(paths, ",") != "/api/v1/credits,/api/v1/models" {
		t.Fatalf("result = %+v, paths = %v", result, paths)
	}
	if len(result.Models) != 3 || result.Models[0].ID != "text-tools" || result.Models[1].ID != "legacy" || !result.Models[2].WeakTools {
		t.Fatalf("models = %+v", result.Models)
	}
}

func TestRouterAICreditsFailureStopsModelListAndRedactsKey(t *testing.T) {
	modelsRequested := false
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path == "/api/v1/models" {
			modelsRequested = true
		}
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"error":{"message":"bad key sk-router-secret"}}`))
	}))
	defer server.Close()
	result := listAiConnectionModels(context.Background(), server.Client(), model.AiConnectionRouterAI, server.URL+"/api/v1", "sk-router-secret")
	if result.OK || modelsRequested || strings.Contains(result.Error, "sk-router-secret") || !strings.Contains(result.Error, "[your key]") {
		t.Fatalf("result = %+v, models requested = %v", result, modelsRequested)
	}
}

func TestRouterAIConnectionDefaultsAndRequest(t *testing.T) {
	if got := aiConnectionDefaultBaseURL(model.AiConnectionRouterAI); got != "https://routerai.ru/api/v1" {
		t.Fatalf("base URL = %q", got)
	}
	if got := aiConnectionDefaultLabel(model.AiConnectionRouterAI); got != "RouterAI" || !aiConnectionNeedsKey(model.AiConnectionRouterAI) || !aiConnectionKindKnown(model.AiConnectionRouterAI) {
		t.Fatalf("RouterAI kind defaults are wrong: %q", got)
	}
	isolateAppData(t)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/api/v1/chat/completions" || r.Header.Get("Authorization") != "Bearer sk-router-request" {
			t.Errorf("request = %s %s authorization %q", r.Method, r.URL.Path, r.Header.Get("Authorization"))
		}
		var body map[string]any
		if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
			t.Error(err)
		}
		if body["model"] != "vendor/model" {
			t.Errorf("model = %v", body["model"])
		}
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"Done"},"finish_reason":"stop"}],"usage":{"prompt_tokens":8,"completion_tokens":2,"cost":0.03}}`))
	}))
	defer server.Close()
	app := NewApp()
	state := app.SaveAiConnection(model.AiConnectionInput{Kind: model.AiConnectionRouterAI, BaseURL: server.URL + "/api/v1", Key: "sk-router-request", Model: "vendor/model"})
	if state.Error != "" || len(state.Connections) != 1 || state.Connections[0].Label != "RouterAI" {
		t.Fatalf("saved state = %+v", state)
	}
	resolved, key, err := resolveKurloAiRequest(model.AiRequest{Provider: model.AiProviderKurlo})
	if err != nil || key != "sk-router-request" || resolved.Provider != model.AiProviderOpenAI || resolved.HTTP.URL != server.URL+"/api/v1" || resolved.Model != "vendor/model" {
		t.Fatalf("resolved = %+v, key = %q, err = %v", resolved, key, err)
	}
	out := app.SendAiRequest(model.AiRequest{Provider: model.AiProviderKurlo, Messages: []model.AiMessage{{Role: "user", Blocks: []model.AiBlock{{Type: model.AiBlockText, Text: "Hi"}}}}})
	if out.Error != "" || out.Text != "Done" || out.Usage.Cost != .03 {
		t.Fatalf("response = %+v", out)
	}
}

func TestRouterAICostCurrencyDoesNotMix(t *testing.T) {
	if !isRouterAIURL("https://routerai.ru/api/v1") || isRouterAIURL("https://openrouter.ai/api/v1") {
		t.Fatal("RouterAI host recognition is incorrect")
	}
	usage := model.AiUsage{Cost: .02, CostCurrency: "RUB"}
	usage.Add(model.AiUsage{Cost: .01, CostCurrency: "RUB"})
	if usage.Cost != .03 || usage.CostCurrency != "RUB" {
		t.Fatalf("same currency usage = %+v", usage)
	}
	usage.Add(model.AiUsage{Cost: .02, CostCurrency: "USD"})
	if usage.Cost != 0 || usage.CostCurrency != "mixed" {
		t.Fatalf("mixed currency usage = %+v", usage)
	}
}

func TestRouterAIToolCallContinuesStreaming(t *testing.T) {
	server := newAiTestServer(t,
		sseScript{events: []string{
			openAIChunkEvent(`{"choices":[{"index":0,"delta":{"tool_calls":[{"index":0,"id":"call_1","type":"function","function":{"name":"lookup","arguments":"{\"term\":\"kurlo\"}"}}]},"finish_reason":"tool_calls"}]}`),
			openAIChunkEvent(`[DONE]`),
		}},
		sseScript{events: []string{
			openAIChunkEvent(`{"choices":[{"index":0,"delta":{"content":"Found it."},"finish_reason":"stop"}],"usage":{"prompt_tokens":12,"completion_tokens":3,"cost":0.01}}`),
			openAIChunkEvent(`[DONE]`),
		}},
	)
	req := aiTestRequest(model.AiProviderOpenAI, routerAIAPIBase)
	req.ToolServers = []model.AiToolServer{{Name: "Echo", Request: model.HttpRequest{URL: "http://mcp.test"}}}
	var methods []string
	runner, _ := newTestAiRunner(req, func(r model.HttpRequest) model.McpResponse {
		methods = append(methods, r.McpMethod)
		if r.McpMethod == "tools/list" {
			return model.McpResponse{Tools: []model.McpTool{{Name: "lookup", Description: "Look up a term", InputSchema: `{"type":"object","properties":{"term":{"type":"string"}}}`}}}
		}
		return model.McpResponse{Content: []model.McpContent{{Type: "text", Text: "match"}}}
	})
	send := runner.send
	runner.send = func(ctx context.Context, request model.HttpRequest, sink responseBodySinkFactory) model.HttpResponse {
		if request.URL != routerAIAPIBase+"/chat/completions" {
			t.Fatalf("unexpected endpoint: %s", request.URL)
		}
		request.URL = server.URL + "/chat/completions"
		return send(ctx, request, sink)
	}
	out := runner.run()
	if !strings.Contains(aiScriptView(out), `"costCurrency":"RUB"`) {
		t.Fatal("missing currency in script output")
	}
	if out.Usage.CostCurrency != "RUB" || out.Usage.Cost != 0.01 {
		t.Fatalf("usage = %+v", out.Usage)
	}
	if out.Error != "" || out.Text != "Found it." || len(out.Steps) != 2 || strings.Join(methods, ",") != "tools/list,tools/call" {
		t.Fatalf("response = %+v, MCP methods = %v", out, methods)
	}
	if server.body(0)["model"] != "test-model" || server.body(1)["model"] != "test-model" {
		t.Fatalf("model body 0 = %+v, model body 1 = %+v", server.body(0), server.body(1))
	}
}

func TestRouterAIAgentSendsModelAndTools(t *testing.T) {
	useTempConfigDir(t, t.TempDir())
	root := fileWorkspaceStorePath()
	copyWorkspaceTo(t, agentTestWorkspace(t, "http://127.0.0.1:1"), root)
	server := newAiTestServer(t,
		sseScript{events: []string{
			openAIChunkEvent(`{"choices":[{"index":0,"delta":{"content":"Ready."},"finish_reason":"stop"}],"usage":{"prompt_tokens":12,"completion_tokens":3}}`),
			openAIChunkEvent(`[DONE]`),
		}},
	)
	app := NewApp()
	state := app.SaveAiConnection(model.AiConnectionInput{Kind: model.AiConnectionRouterAI, BaseURL: server.URL + "/api/v1", Key: "sk-router-test", Model: "vendor/model"})
	if state.Error != "" {
		t.Fatal(state.Error)
	}
	turn := app.SendAgentMessage(model.AgentSendInput{WorkspaceID: fixtureWorkspaceID(t, root), Text: "Say hello"})
	if turn.Error != "" || turn.Text != "Ready." {
		t.Fatalf("turn = %q, err = %s", turn.Text, turn.Error)
	}
	body := server.body(0)
	if body["model"] != "vendor/model" || body["tools"] == nil || body["stream"] != true || server.paths[0] != "/api/v1/chat/completions" || server.headers[0].Get("Authorization") != "Bearer sk-router-test" || server.headers[0].Get("X-Title") != "" {
		t.Fatalf("wrong RouterAI agent request: %s %v", server.paths[0], body["model"])
	}
}
