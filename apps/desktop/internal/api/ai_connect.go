package api

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"crypto/subtle"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"
	"time"

	"github.com/stormhop/kurlo/apps/desktop/internal/callbackpage"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

const (
	aiConnectEvent = "ai:connect"
	routerAIIssuer = "https://routerai.ru"
)

var (
	routerAIAuthURL         = routerAIIssuer + "/auth"
	routerAIKeysURL         = routerAIAPIBase + "/auth/keys"
	openRouterAuthURL       = "https://openrouter.ai/auth"
	openRouterKeysURL       = "https://openrouter.ai/api/v1/auth/keys"
	openRouterBridgeURL     = "https://kurlo.dev/connect/openrouter/"
	openRouterBridgeTimeout = 3 * time.Second
	aiConnectTimeout        = 5 * time.Minute
	aiSignInOpenBrowser     = func(a *App, target string) error { return a.openAuthorizeURL(target) }
)

type aiConnector struct {
	mu      sync.Mutex
	seq     uint64
	state   model.AiConnectState
	cancel  context.CancelFunc
	servers []*http.Server
}

var aiConnect = &aiConnector{state: model.AiConnectState{Status: model.AiConnectIdle}}

func aiSignInRandom(size int) (string, error) {
	buf := make([]byte, size)
	if _, err := rand.Read(buf); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(buf), nil
}

func aiSignInVerifier() (string, string, error) {
	verifier, err := aiSignInRandom(32)
	if err != nil {
		return "", "", err
	}
	sum := sha256.Sum256([]byte(verifier))
	return verifier, base64.RawURLEncoding.EncodeToString(sum[:]), nil
}

func aiSignInListeners() ([]net.Listener, int, error) {
	var lastErr error
	for attempt := 0; attempt < 8; attempt++ {
		primary, err := net.Listen("tcp4", "127.0.0.1:0")
		if err != nil {
			return nil, 0, fmt.Errorf("Kurlo could not open a local port for the sign-in: %v", err)
		}
		port := primary.Addr().(*net.TCPAddr).Port
		secondary, err := net.Listen("tcp6", fmt.Sprintf("[::1]:%d", port))
		if err == nil {
			return []net.Listener{primary, secondary}, port, nil
		}
		lastErr = err
		if probe, probeErr := net.Listen("tcp6", "[::1]:0"); probeErr != nil {
			return []net.Listener{primary}, port, nil
		} else {
			_ = probe.Close()
		}
		_ = primary.Close()
	}
	return nil, 0, fmt.Errorf("Kurlo could not open a local port for the sign-in: %v", lastErr)
}

func openRouterBridgeAvailable(ctx context.Context) bool {
	if openRouterBridgeURL == "" {
		return false
	}
	probeCtx, cancel := context.WithTimeout(ctx, openRouterBridgeTimeout)
	defer cancel()
	req, err := http.NewRequestWithContext(probeCtx, http.MethodHead, openRouterBridgeURL, nil)
	if err != nil {
		return false
	}
	resp, err := aiConnectionHTTPClient.Do(req)
	if err != nil {
		log.Printf("kurlo: OpenRouter sign-in bridge is not reachable (%v); using a localhost callback", err)
		return false
	}
	_ = resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		log.Printf("kurlo: OpenRouter sign-in bridge answered %d; using a localhost callback", resp.StatusCode)
		return false
	}
	return true
}

type aiSignIn struct {
	kind     string
	authURL  string
	keysURL  string
	callback string
	state    string
	verifier string
}

func (in aiSignIn) authorizeURL(challenge string) string {
	query := url.Values{}
	query.Set("callback_url", in.callback)
	query.Set("code_challenge", challenge)
	query.Set("code_challenge_method", "S256")
	query.Set("state", in.state)
	query.Set("key_label", "Kurlo")
	if in.kind == model.AiConnectionRouterAI {
		query.Set("app_name", "Kurlo")
	}
	return in.authURL + "?" + query.Encode()
}

func (c *aiConnector) snapshot() model.AiConnectState {
	c.mu.Lock()
	defer c.mu.Unlock()
	return c.state
}

func (c *aiConnector) stopLocked() {
	if c.cancel != nil {
		c.cancel()
		c.cancel = nil
	}
	servers := c.servers
	c.servers = nil
	for _, server := range servers {
		go func(server *http.Server) {
			ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
			defer cancel()
			_ = server.Shutdown(ctx)
		}(server)
	}
}

func (c *aiConnector) finish(a *App, seq uint64, status, message, key string) model.AiConnectState {
	c.mu.Lock()
	if seq != c.seq || c.state.Status != model.AiConnectWaiting {
		c.mu.Unlock()
		return model.AiConnectState{Status: model.AiConnectCancelled, Error: "This sign-in is no longer active."}
	}
	state := model.AiConnectState{Kind: c.state.Kind, Status: status, Error: message}
	if status == model.AiConnectConnected {
		connection, err := saveAiSignInKey(state.Kind, key)
		if err != nil {
			state.Status = model.AiConnectFailed
			state.Error = err.Error()
		} else {
			state.Connection = &connection
		}
	}
	c.state = state
	c.stopLocked()
	c.mu.Unlock()
	log.Printf("kurlo: %s sign-in %s", aiConnectionDefaultLabel(state.Kind), state.Status)
	if a != nil && a.ctx != nil {
		runtime.EventsEmit(a.ctx, aiConnectEvent, state)
	}
	return state
}

func (in aiSignIn) exchange(ctx context.Context, client *http.Client, code string) (string, error) {
	label := aiConnectionDefaultLabel(in.kind)
	fields := map[string]string{
		"code":                  code,
		"code_verifier":         in.verifier,
		"code_challenge_method": "S256",
	}
	if in.kind == model.AiConnectionRouterAI {
		fields["callback_url"] = in.callback
	}
	body, err := aiConnectionPost(ctx, client, in.keysURL, http.Header{"Accept": []string{"application/json"}}, fields)
	var httpErr *aiHTTPError
	if errors.As(err, &httpErr) {
		if httpErr.status == http.StatusForbidden || httpErr.status == http.StatusBadRequest {
			return "", errors.New(label + " did not accept the sign-in code. Connect again.")
		}
		return "", fmt.Errorf("%s could not finish the sign-in (HTTP %d)", label, httpErr.status)
	}
	if err != nil {
		return "", err
	}
	var payload struct {
		Key string `json:"key"`
	}
	if err := json.Unmarshal(body, &payload); err != nil || strings.TrimSpace(payload.Key) == "" {
		return "", errors.New(label + " did not return an API key. Connect again.")
	}
	return strings.TrimSpace(payload.Key), nil
}

func saveAiSignInKey(kind, key string) (model.AiConnection, error) {
	input := model.AiConnectionInput{Kind: kind, Key: key}
	if connections, err := loadSavedAiConnections(); err == nil {
		for _, connection := range connections {
			if connection.Kind == kind && connection.BaseURL == aiConnectionDefaultBaseURL(kind) {
				input.ID = connection.ID
				input.Label = connection.Label
				input.BaseURL = connection.BaseURL
				input.Model = connection.Model
				break
			}
		}
	}
	saved, _, err := upsertAiConnection(input)
	if err != nil {
		return model.AiConnection{}, err
	}
	return aiConnectionView(saved), nil
}

func aiCallbackPage(ok bool, title, detail string) string {
	return callbackpage.Render(ok, title, detail, true)
}

func (c *aiConnector) callbackHandler(a *App, seq uint64, ctx context.Context, in aiSignIn) http.Handler {
	label := aiConnectionDefaultLabel(in.kind)
	var once sync.Once
	mux := http.NewServeMux()
	mux.HandleFunc("GET /callback", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "text/html; charset=utf-8")
		w.Header().Set("Cache-Control", "no-store")
		query := r.URL.Query()
		wrongIssuer := in.kind == model.AiConnectionRouterAI && query.Has("iss") && query.Get("iss") != routerAIIssuer
		if wrongIssuer || subtle.ConstantTimeCompare([]byte(query.Get("state")), []byte(in.state)) != 1 {
			w.WriteHeader(http.StatusBadRequest)
			_, _ = w.Write([]byte(aiCallbackPage(false, "This sign-in link is not for this Kurlo window", "Go back to Kurlo and click Connect "+label+" again.")))
			return
		}
		handled := false
		once.Do(func() {
			handled = true
			code := strings.TrimSpace(query.Get("code"))
			var key string
			var err error
			switch {
			case query.Has("error"):
				err = errors.New(label + " sign-in was declined. Connect again to retry.")
			case code == "":
				err = errors.New(label + " did not return a sign-in code. Connect again.")
			default:
				key, err = in.exchange(ctx, aiConnectionHTTPClient, code)
			}
			var final model.AiConnectState
			if err != nil {
				final = c.finish(a, seq, model.AiConnectFailed, err.Error(), "")
			} else {
				final = c.finish(a, seq, model.AiConnectConnected, "", key)
			}
			if final.Status != model.AiConnectConnected {
				_, _ = w.Write([]byte(aiCallbackPage(false, "Sign-in did not finish", final.Error)))
				return
			}
			_, _ = w.Write([]byte(aiCallbackPage(true, "Kurlo is connected to "+label, "You can close this tab and go back to Kurlo.")))
		})
		if !handled {
			w.WriteHeader(http.StatusGone)
			_, _ = w.Write([]byte(aiCallbackPage(false, "This sign-in link was already used", "Go back to Kurlo and connect again if you need to.")))
		}
	})
	return mux
}

func (c *aiConnector) start(a *App, kind string) model.AiConnectState {
	verifier, challenge, err := aiSignInVerifier()
	if err != nil {
		return model.AiConnectState{Kind: kind, Status: model.AiConnectFailed, Error: err.Error()}
	}
	nonce, err := aiSignInRandom(18)
	if err != nil {
		return model.AiConnectState{Kind: kind, Status: model.AiConnectFailed, Error: err.Error()}
	}
	listeners, port, err := aiSignInListeners()
	if err != nil {
		return model.AiConnectState{Kind: kind, Status: model.AiConnectFailed, Error: err.Error()}
	}
	in := aiSignIn{
		kind: kind, authURL: openRouterAuthURL, keysURL: openRouterKeysURL,
		state: fmt.Sprintf("%d.%s", port, nonce), verifier: verifier,
		callback: fmt.Sprintf("http://localhost:%d/callback", port),
	}
	if kind == model.AiConnectionRouterAI {
		in.authURL, in.keysURL = routerAIAuthURL, routerAIKeysURL
	} else if openRouterBridgeAvailable(a.appContext()) {
		in.callback = openRouterBridgeURL
	}
	authURL := in.authorizeURL(challenge)

	c.mu.Lock()
	c.stopLocked()
	c.seq++
	seq := c.seq
	ctx, cancel := context.WithTimeout(context.Background(), aiConnectTimeout)
	c.cancel = cancel
	c.state = model.AiConnectState{Kind: kind, Status: model.AiConnectWaiting, AuthURL: authURL}
	handler := c.callbackHandler(a, seq, ctx, in)
	for _, listener := range listeners {
		server := &http.Server{Handler: handler, ReadHeaderTimeout: 10 * time.Second}
		c.servers = append(c.servers, server)
		go func(server *http.Server, listener net.Listener) { _ = server.Serve(listener) }(server, listener)
	}
	c.mu.Unlock()
	log.Printf("kurlo: %s sign-in started", aiConnectionDefaultLabel(kind))

	go func() {
		<-ctx.Done()
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			c.finish(a, seq, model.AiConnectFailed, "The sign-in timed out. Connect again.", "")
		}
	}()

	if err := aiSignInOpenBrowser(a, authURL); err != nil {
		c.finish(a, seq, model.AiConnectFailed, "Kurlo could not open the browser: "+err.Error(), "")
	}
	return c.snapshot()
}

func (c *aiConnector) cancelConnect(a *App) model.AiConnectState {
	c.mu.Lock()
	seq := c.seq
	c.mu.Unlock()
	c.finish(a, seq, model.AiConnectCancelled, "", "")
	return c.snapshot()
}

func (a *App) StartAiConnect(kind string) model.AiConnectState {
	if kind != model.AiConnectionOpenRouter && kind != model.AiConnectionRouterAI {
		return model.AiConnectState{Status: model.AiConnectFailed, Kind: kind, Error: "Unknown AI connection"}
	}
	return aiConnect.start(a, kind)
}

func (a *App) CancelAiConnect() model.AiConnectState {
	return aiConnect.cancelConnect(a)
}

func (a *App) AiConnectStatus() model.AiConnectState {
	return aiConnect.snapshot()
}

func (a *App) ReopenAiConnect() model.AiConnectState {
	state := aiConnect.snapshot()
	if state.Status == model.AiConnectWaiting && state.AuthURL != "" {
		if err := aiSignInOpenBrowser(a, state.AuthURL); err != nil {
			state.Error = "Kurlo could not open the browser: " + err.Error()
		}
	}
	return state
}
