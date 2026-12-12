package api

import (
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"net/url"
	"os"
	"strings"
	"sync"
	"sync/atomic"
	"time"
	"unicode"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

const mcpStdioStatelessVersion = model.McpDefaultProtocolVersion

type mcpStdioExchangeKey struct{}

type mcpStdioExchange func(ctx context.Context, req model.HttpRequest) model.HttpResponse

type mcpStdioSpec struct {
	key       string
	argv      []string
	env       []string
	dir       string
	requested string
}

type mcpStdioServer struct {
	key        string
	ready      chan struct{}
	err        error
	client     *mcpStdioClient
	version    string
	initialize json.RawMessage

	mu        sync.Mutex
	listeners map[int]*[]model.McpNotification
	nextID    int
	claimed   atomic.Bool
}

type mcpStdioPool struct {
	mu        sync.Mutex
	servers   map[string]*mcpStdioServer
	byRequest map[string]string
}

func newMCPStdioPool() *mcpStdioPool {
	return &mcpStdioPool{servers: map[string]*mcpStdioServer{}, byRequest: map[string]string{}}
}

func isMCPStdioRequest(req model.HttpRequest) bool {
	return strings.EqualFold(strings.TrimSpace(req.McpTransport), model.McpTransportStdio)
}

func splitCommandLine(line string) ([]string, error) {
	var args []string
	var current strings.Builder
	inArg := false
	quote := rune(0)
	runes := []rune(line)
	for i := 0; i < len(runes); i++ {
		r := runes[i]
		switch {
		case quote == '\'':
			if r == '\'' {
				quote = 0
			} else {
				current.WriteRune(r)
			}
		case quote == '"':
			if r == '"' {
				quote = 0
			} else if r == '\\' && i+1 < len(runes) && (runes[i+1] == '"' || runes[i+1] == '\\') {
				i++
				current.WriteRune(runes[i])
			} else {
				current.WriteRune(r)
			}
		case r == '\'' || r == '"':
			quote = r
			inArg = true
		case unicode.IsSpace(r):
			if inArg {
				args = append(args, current.String())
				current.Reset()
				inArg = false
			}
		default:
			current.WriteRune(r)
			inArg = true
		}
	}
	if quote != 0 {
		return nil, fmt.Errorf("the command has an unclosed %c quote", quote)
	}
	if inArg {
		args = append(args, current.String())
	}
	return args, nil
}

func mcpStdioSpecFor(req model.HttpRequest) (mcpStdioSpec, error) {
	values := req.TemplateValues
	resolve := func(value string) string {
		if req.ResolveTemplates {
			return resolveTemplateValue(value, values)
		}
		return value
	}
	argv, err := splitCommandLine(resolve(req.McpCommand))
	if err != nil {
		return mcpStdioSpec{}, err
	}
	if len(argv) == 0 {
		return mcpStdioSpec{}, errors.New("enter the command that starts the MCP server")
	}
	var env []string
	for _, row := range req.McpEnv {
		key := strings.TrimSpace(row.Key)
		if !row.Enabled || key == "" {
			continue
		}
		if strings.ContainsAny(key, "=\x00") {
			return mcpStdioSpec{}, fmt.Errorf("the environment variable name %q cannot contain = or a null character", key)
		}
		env = append(env, key+"="+resolve(row.Value))
	}
	dir, _ := os.UserHomeDir()
	requested := strings.TrimSpace(req.McpProtocolVersion)
	if requested != "" && requested != mcpStdioStatelessVersion && !mcpIsSessionVersion(requested) {
		return mcpStdioSpec{}, fmt.Errorf("Kurlo does not speak MCP %s; it speaks %s", requested, mcpSpokenVersions())
	}
	sum := sha256.New()
	_ = json.NewEncoder(sum).Encode([]any{req.WorkspaceID, argv, env, dir, requested})
	return mcpStdioSpec{key: hex.EncodeToString(sum.Sum(nil)), argv: argv, env: env, dir: dir, requested: requested}, nil
}

func (p *mcpStdioPool) acquire(ctx context.Context, spec mcpStdioSpec, requestKey string) (*mcpStdioServer, error) {
	if p == nil {
		return nil, errors.New("local MCP servers are not available")
	}
	p.mu.Lock()
	server := p.servers[spec.key]
	if server != nil {
		select {
		case <-server.ready:
			if server.err != nil || !server.client.alive() {
				delete(p.servers, spec.key)
				server = nil
			}
		default:
		}
	}
	starting := server == nil
	if starting {
		server = &mcpStdioServer{key: spec.key, ready: make(chan struct{}), listeners: map[int]*[]model.McpNotification{}}
		p.servers[spec.key] = server
	}
	var stale *mcpStdioServer
	if requestKey != "" {
		if previous, ok := p.byRequest[requestKey]; ok && previous != spec.key {
			p.byRequest[requestKey] = spec.key
			if !p.referencedLocked(previous) {
				stale = p.servers[previous]
				delete(p.servers, previous)
			}
		}
		p.byRequest[requestKey] = spec.key
	}
	p.mu.Unlock()
	if stale != nil {
		go stale.close()
	}

	if starting {
		go func() {
			server.start(spec)
			if server.err != nil {
				p.mu.Lock()
				if p.servers[spec.key] == server {
					delete(p.servers, spec.key)
				}
				p.mu.Unlock()
			}
		}()
	}
	select {
	case <-server.ready:
	case <-ctx.Done():
		return nil, ctx.Err()
	}
	if server.err != nil {
		return nil, server.err
	}
	return server, nil
}

func (p *mcpStdioPool) referencedLocked(key string) bool {
	for _, used := range p.byRequest {
		if used == key {
			return true
		}
	}
	return false
}

func (p *mcpStdioPool) restart(key string) bool {
	if p == nil {
		return false
	}
	p.mu.Lock()
	server := p.servers[key]
	delete(p.servers, key)
	p.mu.Unlock()
	if server == nil {
		return false
	}
	server.close()
	return true
}

func (p *mcpStdioPool) closeAll() {
	if p == nil {
		return
	}
	p.mu.Lock()
	servers := make([]*mcpStdioServer, 0, len(p.servers))
	for _, server := range p.servers {
		servers = append(servers, server)
	}
	p.servers = map[string]*mcpStdioServer{}
	p.byRequest = map[string]string{}
	p.mu.Unlock()
	var wg sync.WaitGroup
	for _, server := range servers {
		wg.Add(1)
		go func() {
			defer wg.Done()
			server.close()
		}()
	}
	wg.Wait()
}

func (s *mcpStdioServer) start(spec mcpStdioSpec) {
	defer close(s.ready)
	client, err := spawnMCPStdio(spec.argv[0], spec.argv[1:], spec.env, spec.dir, s.notify)
	if err != nil {
		s.err = err
		return
	}
	s.client = client
	if spec.requested == mcpStdioStatelessVersion {
		s.version = mcpStdioStatelessVersion
		return
	}
	offered := spec.requested
	if offered == "" {
		offered = mcpSessionProtocolVersions[0]
	}
	result, err := client.initialize(context.Background(), offered, "Kurlo")
	if err != nil {
		client.close()
		s.err = fmt.Errorf("the MCP server did not accept initialize: %w", err)
		return
	}
	var negotiated struct {
		ProtocolVersion string `json:"protocolVersion"`
	}
	_ = json.Unmarshal(result, &negotiated)
	if !mcpIsSessionVersion(negotiated.ProtocolVersion) {
		client.close()
		s.err = fmt.Errorf("the server answered initialize with MCP %q, which Kurlo does not speak; it speaks %s", negotiated.ProtocolVersion, mcpSpokenVersions())
		return
	}
	s.version = negotiated.ProtocolVersion
	s.initialize = result
}

func (s *mcpStdioServer) close() {
	<-s.ready
	if s.client != nil {
		s.client.close()
	}
}

func (s *mcpStdioServer) notify(method string, params json.RawMessage) {
	s.mu.Lock()
	defer s.mu.Unlock()
	for _, list := range s.listeners {
		*list = append(*list, model.McpNotification{Method: method, Params: mcpPrettyJSON(params)})
	}
}

func (s *mcpStdioServer) listen() (func() []model.McpNotification, func()) {
	s.mu.Lock()
	s.nextID++
	id := s.nextID
	list := &[]model.McpNotification{}
	s.listeners[id] = list
	s.mu.Unlock()
	collected := func() []model.McpNotification {
		s.mu.Lock()
		defer s.mu.Unlock()
		return append([]model.McpNotification(nil), (*list)...)
	}
	stop := func() {
		s.mu.Lock()
		delete(s.listeners, id)
		s.mu.Unlock()
	}
	return collected, stop
}

func (s *mcpStdioServer) stateless() bool {
	return s.version == mcpStdioStatelessVersion
}

func (s *mcpStdioServer) exchange(ctx context.Context, req model.HttpRequest) model.HttpResponse {
	started := time.Now()
	var envelope struct {
		ID     json.RawMessage `json:"id"`
		Method string          `json:"method"`
		Params json.RawMessage `json:"params"`
	}
	if err := json.Unmarshal([]byte(req.Body), &envelope); err != nil || strings.TrimSpace(envelope.Method) == "" {
		return model.HttpResponse{Error: "the request body is not a JSON-RPC request for the MCP server"}
	}
	var params any
	if len(envelope.Params) > 0 && string(envelope.Params) != "null" {
		params = envelope.Params
	}
	callCtx := ctx
	if req.TimeoutMs > 0 {
		var cancel context.CancelFunc
		callCtx, cancel = context.WithTimeout(ctx, time.Duration(req.TimeoutMs)*time.Millisecond)
		defer cancel()
	}
	reply := map[string]any{"jsonrpc": "2.0", "id": envelope.ID}
	result, err := s.client.request(callCtx, envelope.Method, params)
	var rpcErr *mcpStdioRPCError
	switch {
	case errors.As(err, &rpcErr):
		failure := map[string]any{"code": rpcErr.Code, "message": rpcErr.Message}
		if len(rpcErr.Data) > 0 {
			failure["data"] = rpcErr.Data
		}
		reply["error"] = failure
	case err != nil && ctx.Err() != nil:
		return model.HttpResponse{Error: "Request canceled", Duration: time.Since(started).Milliseconds()}
	case errors.Is(err, context.DeadlineExceeded):
		return model.HttpResponse{Error: fmt.Sprintf("the MCP server did not answer within %d ms", req.TimeoutMs), Duration: time.Since(started).Milliseconds()}
	case err != nil:
		return model.HttpResponse{Error: err.Error(), Duration: time.Since(started).Milliseconds()}
	default:
		reply["result"] = result
	}
	body, _ := json.MarshalIndent(reply, "", "  ")
	return model.HttpResponse{
		StatusCode: 200,
		Status:     "200 OK",
		Headers:    []model.KeyValue{{Key: "Content-Type", Value: "application/json", Enabled: true}},
		Body:       string(body),
		Size:       int64(len(body)),
		Duration:   time.Since(started).Milliseconds(),
	}
}

func (a *App) sendMcpStdio(ctx context.Context, req model.HttpRequest) model.McpResponse {
	req, err := mcpValidateStdioCall(req)
	if err != nil {
		return model.McpResponse{Error: err.Error()}
	}
	spec, err := mcpStdioSpecFor(req)
	if err != nil {
		return model.McpResponse{Error: err.Error()}
	}
	owner := req.McpRequestID
	if owner == "" {
		owner = req.RequestID
	}
	server, err := a.mcpStdio.acquire(ctx, spec, req.WorkspaceID+"\n"+owner)
	if err != nil {
		if ctx.Err() != nil {
			return model.McpResponse{Error: "Request canceled"}
		}
		return model.McpResponse{Error: redactSecrets(err.Error(), req.SecretEnvironmentValues)}
	}
	mark := server.client.stderrMark()
	if server.claimed.CompareAndSwap(false, true) {
		mark = 0
	}
	collected, stop := server.listen()
	defer stop()

	var out model.McpResponse
	switch {
	case req.McpMethod == mcpMethodDiscover && !server.stateless():
		mcpApplyResult(&out, req, server.initialize)
		out.SupportedVersions = []string{server.version}
	default:
		prepared, err := mcpStdioPrepare(req, server)
		if err != nil {
			return model.McpResponse{Error: err.Error(), ProtocolVersion: server.version}
		}
		requestCtx := context.WithValue(ctx, mcpStdioExchangeKey{}, mcpStdioExchange(server.exchange))
		out = mcpResponseFrom(prepared, sendRequest(requestCtx, prepared, a.state, a.cookieJars, a.preflightCache), nil)
	}
	out.ProtocolVersion = server.version
	out.Notifications = append(collected(), out.Notifications...)
	server.client.waitForQuietStderr(20*time.Millisecond, 200*time.Millisecond)
	out.Stderr = redactSecrets(server.client.stderrSince(mark), req.SecretEnvironmentValues)
	if out.Error != "" {
		out.Error = redactSecrets(out.Error, req.SecretEnvironmentValues)
	}
	return out
}

func mcpValidateStdioCall(req model.HttpRequest) (model.HttpRequest, error) {
	req.McpMethod = strings.TrimSpace(req.McpMethod)
	if strings.TrimSpace(req.McpCommand) == "" {
		return req, errors.New("enter the command that starts the MCP server")
	}
	if req.McpMethod == "" {
		return req, fmt.Errorf("choose a method to send")
	}
	if !mcpMethodIsKnown(req.McpMethod) {
		return req, fmt.Errorf("%q is not a method Kurlo knows how to send", req.McpMethod)
	}
	if req.McpMethod == mcpMethodToolsCall {
		if reason := McpToolRejection(req.McpInputSchema); reason != "" {
			return req, fmt.Errorf("this tool cannot be called: %s", reason)
		}
	}
	return req, nil
}

func mcpStdioPrepare(req model.HttpRequest, server *mcpStdioServer) (model.HttpRequest, error) {
	params, err := mcpBuildParams(req)
	if err != nil {
		return req, err
	}
	if !server.stateless() {
		delete(params, "_meta")
		delete(params, "inputResponses")
		delete(params, "requestState")
	}
	body, err := json.MarshalIndent(map[string]any{"jsonrpc": "2.0", "id": 1, "method": req.McpMethod, "params": params}, "", "  ")
	if err != nil {
		return req, err
	}
	req.Method = "POST"
	req.URL = "stdio://local/" + url.PathEscape(strings.TrimSpace(req.McpCommand))
	req.ResolveTemplates = false
	req.BodyType = "json"
	req.Body = string(body)
	req.BodyFilePath = ""
	req.FormData = nil
	req.Headers = nil
	req.Params = nil
	req.Auth = model.AuthConfig{Type: "none"}
	return req, nil
}

func (a *App) RestartMcpServer(req model.HttpRequest) string {
	spec, err := mcpStdioSpecFor(req)
	if err != nil {
		return err.Error()
	}
	a.mcpStdio.restart(spec.key)
	return ""
}
