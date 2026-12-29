package api

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"mime"
	"net/url"
	"os"
	"path/filepath"
	goruntime "runtime"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/stormhop/kurlo/apps/desktop/internal/api/auth"
	"github.com/stormhop/kurlo/apps/desktop/internal/api/state"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
	"github.com/stormhop/kurlo/apps/desktop/internal/proxycapture"
	"github.com/stormhop/kurlo/apps/desktop/internal/systemproxy"
	"github.com/wailsapp/wails/v2/pkg/runtime"
)

var appVersion = "dev"

const maxTextFileReadSize = 100 * 1024 * 1024

type App struct {
	capture            proxycapture.Recorder
	captureRulesOnce   sync.Once
	captureLifecycle   sync.Mutex
	captureProxyOnce   sync.Once
	captureProxy       *systemproxy.Manager
	performance        performanceMonitor
	historyStore       *historyResponseStore
	credentialStore    *gitCredentialStore
	ctx                context.Context
	workspacePrefetch  workspacePrefetchSlot
	quit               *quitGate
	requestMu          sync.Mutex
	requestSeq         uint64
	requestCancels     map[string]requestCancel
	state              *state.Manager
	cookieJars         *cookieJarRegistry
	preflightCache     *preflightCache
	sse                *sseManager
	ws                 *websocketManager
	sio                *socketIOManager
	mqtt               *mqttManager
	mock               *mockServer
	cookieSync         *cookieSyncServer
	binaryBodies       *binaryResponseCache
	pagedTextBodies    *pagedTextResponseCache
	mcpSessions        *mcpSessionRegistry
	mcpStdio           *mcpStdioPool
	loadRuns           loadRunManager
	agentOnce          sync.Once
	agent              *agentRuntime
	agentEmit          aiEmitter
	globalsRevision    atomic.Pointer[string]
	realtimeWorkspaces sync.Map
	grpcStreams        sync.Map
}

type SaveRequestStoreResult struct {
	Ok       bool     `json:"ok"`
	Error    string   `json:"error,omitempty"`
	Revision int64    `json:"revision,omitempty"`
	NeedFull bool     `json:"needFull,omitempty"`
	Delta    bool     `json:"delta,omitempty"`
	Written  []string `json:"written,omitempty"`
}

type requestCancel struct {
	seq    uint64
	cancel context.CancelFunc
}

func NewApp() *App {
	jars := newCookieJarRegistry()
	return &App{
		quit:            newQuitGate(),
		requestCancels:  make(map[string]requestCancel),
		binaryBodies:    newBinaryResponseCache(),
		pagedTextBodies: newPagedTextResponseCache(),
		mcpSessions:     newMCPSessionRegistry(),
		mcpStdio:        newMCPStdioPool(),
		state:           state.New(),
		cookieJars:      jars,
		preflightCache:  newPreflightCache(),
		sse:             newSSEManager(jars),
		ws:              newWebSocketManager(jars),
		sio:             newSocketIOManager(jars),
		mqtt:            newMqttManager(),
		mock:            newMockServer(),
		cookieSync:      newCookieSyncServer(jars),
	}
}

func (a *App) Startup(ctx context.Context) {
	a.ctx = ctx
	applyCertificateSources(nil)
	go a.restoreAppIcon()
	linkedSecrets.manager.SetBrowser(a.openAuthorizeURL)
	a.prefetchWorkspace()
	go a.watchWorkspaceDisk(ctx)
	repairStaleBundleInBackground(ctx)
	go refreshInstalledBrowserExtensions()
	go func() {
		if err := restoreSystemProxy(newSystemProxy()); err != nil {
			log.Printf("kurlo: restore system proxy: %v", err)
		}
	}()
}

func (a *App) DiagnosticsReport() string {
	return DiagnosticsReport()
}

func (a *App) LogFilePath() string {
	return LogFilePath()
}

func (a *App) OpenLogFolder() string {
	dir := logDir()
	if err := os.MkdirAll(dir, 0700); err != nil {
		return "Could not open the log folder: " + err.Error()
	}
	if err := revealInFileManager(dir); err != nil {
		return "Could not open the log folder: " + err.Error()
	}
	return ""
}

func (a *App) Shutdown(_ context.Context) {
	a.captureLifecycle.Lock()
	if err := restoreSystemProxy(a.systemProxyManager()); err != nil {
		log.Printf("kurlo: restore system proxy: %v", err)
	}
	a.capture.Close()
	a.captureLifecycle.Unlock()
	a.StopPerformanceStream()
	a.CancelCodexLogin()
	a.agentRuntime().closeMcpClients()
	a.mcpStdio.closeAll()
	a.requestMu.Lock()
	for _, pending := range a.requestCancels {
		pending.cancel()
	}
	a.requestMu.Unlock()
	defer CloseLogFile()
	if a.ws != nil {
		a.ws.disconnectAll()
	}
	if a.sio != nil {
		a.sio.disconnectAll()
	}
	if a.mqtt != nil {
		a.mqtt.disconnectAll()
	}
	if a.sse != nil {
		a.sse.disconnectAll()
	}
	if a.mock != nil {
		a.mock.stop()
	}
	a.stopLoadRunForShutdown()
	if a.cookieSync != nil {
		a.cookieSync.stopServer()
	}
	httpTransports.closeAll()
}

func (a *App) BeforeClose(ctx context.Context) bool {
	return a.quit.beforeClose(ctx)
}

func (a *App) AppInfo() model.AppInfo {
	policy := currentAppPolicy()
	info := model.AppInfo{
		Name:                  "Kurlo",
		Version:               appVersion,
		Runtime:               goruntime.GOOS + "/" + goruntime.GOARCH,
		GoVersion:             goruntime.Version(),
		Packaged:              runningAsPackagedApp(),
		UpdatesDisabled:       policy.Disabled,
		UpdatesDisabledSource: policy.Source,
	}
	if !policy.Disabled && policy.UpdateURL != "" {
		info.UpdateMirror = policy.UpdateURL
		info.UpdateMirrorSource = policy.UpdateURLSource
		info.UpdateMirrorError = policy.UpdateURLError
	}
	return info
}

func (a *App) Show() {
	if a.ctx != nil {
		runtime.WindowShow(a.ctx)
	}
}

func (a *App) MenuZoom(action string) {
	if a.ctx == nil {
		return
	}
	switch action {
	case "in", "out", "reset":
		runtime.EventsEmit(a.ctx, "kurlo:zoom", action)
	}
}

func (a *App) emitWorkspaceChanged(reason string) {
	if a.ctx == nil {
		return
	}
	if root := workspaceDisk.trackedRoot(); root != "" {
		workspaceDisk.markAnnounced(root)
	}
	runtime.EventsEmit(a.ctx, "kurlo:workspace-changed", reason)
}

func (a *App) Quit() {
	if a.ctx != nil {
		runtime.Quit(a.ctx)
	}
}

func (a *App) AckQuit() {
	a.quit.acknowledge()
}

func (a *App) ConfirmQuit() {
	if a.ctx == nil {
		return
	}
	a.quit.confirm(a.ctx)
}

func (a *App) CancelQuit() {
	a.quit.cancel()
}

func (a *App) SetAppThemeBackground(theme string, background string) {
	resolved := normalizeResolvedTheme(theme)
	_ = saveResolvedThemePreference(resolved)
	_ = saveWindowBackgroundPreference(background)
	if a.ctx == nil {
		return
	}
	r, g, b, alpha := loadWindowBackgroundPreference(resolved)
	runtime.WindowSetBackgroundColour(a.ctx, r, g, b, alpha)
}

func (a *App) ClipboardSet(text string) {
	if a.ctx != nil {
		runtime.ClipboardSetText(a.ctx, text)
	}
}

func (a *App) ClipboardGet() string {
	if a.ctx == nil {
		return ""
	}
	text, _ := runtime.ClipboardGetText(a.ctx)
	return text
}

func (a *App) OpenFileDialog(title string) string {
	if a.ctx == nil {
		return ""
	}
	path, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{Title: title})
	if err != nil {
		return ""
	}
	return path
}

func (a *App) ReadTextFile(path string) string {
	if path == "" {
		return ""
	}
	fi, err := os.Stat(path)
	if err != nil || fi.IsDir() || fi.Size() > maxTextFileReadSize {
		return ""
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return ""
	}
	return string(data)
}

func (a *App) SaveFileDialog(defaultName string, content string) string {
	if a.ctx == nil {
		return ""
	}
	path, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		DefaultFilename: defaultName,
		Title:           "Save file",
	})
	if err != nil || path == "" {
		return ""
	}
	if err := os.WriteFile(path, []byte(content), 0600); err != nil {
		return ""
	}
	return path
}

type WorkspaceLoadResult struct {
	Root        string                `json:"root"`
	Payload     string                `json:"payload"`
	Diagnostics []WorkspaceDiagnostic `json:"diagnostics"`
	Revision    int64                 `json:"revision,omitempty"`
}

func (a *App) LoadRequestStore() string {
	return a.LoadWorkspace().Payload
}

func (a *App) LoadWorkspace() WorkspaceLoadResult {
	root := fileWorkspaceStorePath()
	if result, ok := a.takePrefetchedWorkspace(root); ok {
		return result
	}
	gitOperationMu.RLock()
	defer gitOperationMu.RUnlock()
	return a.loadWorkspaceLocked(root)
}

func (a *App) loadWorkspaceLocked(root string) WorkspaceLoadResult {
	payload, diagnostics, revision, err := loadKurloStoreRemembering(requestStorePath(), root, func() { a.emitWorkspaceChanged(workspaceExternalChangeNote) })
	if diagnostics == nil {
		diagnostics = []WorkspaceDiagnostic{}
	}
	if errors.Is(err, os.ErrNotExist) || errors.Is(err, errNoKurloWorkspace) {
		failedStoreLoads.note(root, nil)
	} else {
		failedStoreLoads.note(root, err)
	}
	if err != nil {
		return WorkspaceLoadResult{Root: root, Diagnostics: diagnostics}
	}
	globals := profileGlobalsRevision(payload)
	a.globalsRevision.Store(&globals)
	return WorkspaceLoadResult{Root: root, Payload: payload, Diagnostics: diagnostics, Revision: revision}
}

func (a *App) LoadWorkspaceDiagnostics() []WorkspaceDiagnostic {
	gitOperationMu.RLock()
	defer gitOperationMu.RUnlock()
	_, diagnostics, _ := loadKurloStorePayloadLocked(requestStorePath(), fileWorkspaceStorePath())
	if diagnostics == nil {
		return []WorkspaceDiagnostic{}
	}
	return diagnostics
}

func (a *App) SaveRequestStore(payload string) bool {
	return a.SaveRequestStoreWithError(payload).Ok
}

func (a *App) SaveRequestStoreWithError(payload string) SaveRequestStoreResult {
	gitOperationMu.Lock()
	defer gitOperationMu.Unlock()
	revision, err := a.saveRequestStorePayload(payload, false)
	if err != nil {
		return SaveRequestStoreResult{Ok: false, Error: err.Error()}
	}
	return SaveRequestStoreResult{Ok: true, Revision: revision}
}

func (a *App) ReplaceRequestStoreWithError(payload string) SaveRequestStoreResult {
	gitOperationMu.Lock()
	defer gitOperationMu.Unlock()
	revision, err := a.saveRequestStorePayload(payload, true)
	if err != nil {
		return SaveRequestStoreResult{Ok: false, Error: err.Error()}
	}
	return SaveRequestStoreResult{Ok: true, Revision: revision}
}

func (a *App) SaveRequestStoreView(payload string) SaveRequestStoreResult {
	gitOperationMu.Lock()
	defer gitOperationMu.Unlock()
	if err := saveRequestStoreView(requestStorePath(), payload); err != nil {
		return SaveRequestStoreResult{Ok: false, Error: err.Error()}
	}
	return SaveRequestStoreResult{Ok: true}
}

func (a *App) saveRequestStorePayload(payload string, replaceAll bool) (int64, error) {
	workspaceDisk.forgetSavedShape()
	root := fileWorkspaceStorePath()
	unlock, err := lockWorkspaceWrites(root)
	if err != nil {
		return 0, err
	}
	defer unlock()
	if replaceAll {
		if err := backupBeforeImport(root); err != nil {
			return 0, fmt.Errorf("could not back up the current data, so nothing was replaced: %w", err)
		}
	}
	if !replaceAll && failedStoreLoads.failed(root) {
		return 0, fmt.Errorf("Kurlo could not read this workspace when it opened, so it will not save over it. Reload the workspace and try again")
	}
	if seen := a.globalsRevision.Load(); seen != nil && *seen != currentProfileGlobalsRevision() {
		return 0, fmt.Errorf("global variables changed outside the editor; reload the workspace before saving")
	}
	before, external, err := workspaceDisk.externalChanges(root)
	if err != nil {
		return 0, err
	}
	hints := &workspaceSaveHints{}
	if len(external) == 0 {
		hints = workspaceDisk.saveHints(root)
	}
	hints.replaceAll = replaceAll
	store, savedExamples, kept, shape, err := withUnloadedRequestExamples(root, payload, replaceAll, len(external) == 0 && !hints.mayHoldLegacyExampleBodies())
	if err != nil {
		return 0, err
	}
	hints.kept = kept
	if err := a.writeRequestStorePayload(root, store, hints); err != nil {
		loadedRequestExamples.forget(root)
		return 0, err
	}
	revision := storeSaveRevision.Add(1)
	workspaceDisk.rememberStamps(root, hints.written)
	if len(external) == 0 {
		loadedRequestExamples.replace(root, savedExamples)
		if hints.healthy && hints.segments != nil {
			workspaceDisk.rememberSavedSegments(root, hints.segments)
			shape.revision = revision
			workspaceDisk.rememberSavedShape(root, shape)
		}
		return revision, nil
	}
	loadedRequestExamples.forget(root)
	reason := workspaceDisk.changeReason(root, external)
	if err := reapplyExternalChanges(root, before, external); err != nil {
		return 0, err
	}
	a.emitWorkspaceChanged(reason)
	return revision, nil
}

func withUnloadedRequestExamples(root, payload string, replaceAll, keepUnchanged bool) (map[string]any, map[string]json.RawMessage, map[string]json.RawMessage, *storeSaveShape, error) {
	store, err := decodeJSONMap(payload)
	if err != nil {
		return nil, nil, nil, nil, err
	}
	shape := storeShapeFromPayload(store)
	previous := map[string]json.RawMessage{}
	var kept map[string]json.RawMessage
	if replaceAll {
		for _, request := range mapSlice(store["requests"]) {
			delete(request, exampleCountField)
		}
	} else {
		cached, err := requestExamplesForRoot(root)
		if err != nil {
			return nil, nil, nil, nil, err
		}
		if keepUnchanged {
			kept = keepUnchangedRequestExamples(store, cached)
		} else if err := attachUnloadedRequestExamples(store, cached); err != nil {
			return nil, nil, nil, nil, err
		}
		previous = cached
	}
	saved := requestExamplesAfterSave(store, previous)
	return store, saved, kept, shape, nil
}

func requestExamplesForRoot(root string) (map[string]json.RawMessage, error) {
	cached, ok, err := loadedRequestExamples.await(root)
	if err != nil {
		return nil, err
	}
	if ok {
		return cached, nil
	}
	if !hasYAMLWorkspaceStore(root) {
		return map[string]json.RawMessage{}, nil
	}
	store, _, err := loadKurloStoreWithDiagnostics(requestStorePath(), root)
	if err != nil {
		return nil, err
	}
	examples := moveRequestExamplesOut(store)
	loadedRequestExamples.replace(root, examples)
	return examples, nil
}

func (a *App) LoadRequestExamples(requestIDs []string) map[string][]any {
	root := fileWorkspaceStorePath()
	result := map[string][]any{}
	unlock, err := lockWorkspaceWrites(root)
	if err != nil {
		return result
	}
	defer unlock()
	cached, err := requestExamplesForRoot(root)
	if err != nil {
		return result
	}
	for _, id := range requestIDs {
		encoded, ok := cached[id]
		if !ok {
			result[id] = []any{}
			continue
		}
		var examples []any
		if json.Unmarshal(encoded, &examples) == nil {
			result[id] = examples
		}
	}
	return result
}

func (a *App) writeRequestStorePayload(root string, store map[string]any, hints *workspaceSaveHints) error {
	localStoreAuthFailed := false
	if _, err := loadRequestStorePayload(requestStorePath()); err != nil && isRequestStoreAuthenticationError(err) {
		localStoreAuthFailed = true
	}
	if hasYAMLWorkspaceStore(root) {
		if localStoreAuthFailed {
			if _, backupErr := backupRequestStoreForRecovery(requestStorePath()); backupErr != nil {
				return fmt.Errorf("request store could not be decrypted and backup failed: %w", backupErr)
			}
			return saveKurloStoreWithHints(requestStorePath(), root, store, nil, nil)
		}
		if hints.cachedDisk() != nil {
			hints.healthy = true
			return saveKurloStoreWithHints(requestStorePath(), root, store, nil, hints)
		}
		_, diagnostics, err := loadKurloStoreWithDiagnostics(requestStorePath(), root)
		if err != nil {
			if isRequestStoreAuthenticationError(err) {
				if _, backupErr := backupRequestStoreForRecovery(requestStorePath()); backupErr != nil {
					return fmt.Errorf("request store could not be decrypted and backup failed: %w", backupErr)
				}
				return saveKurloStoreWithHints(requestStorePath(), root, store, nil, nil)
			}
			return err
		}
		if hints != nil {
			hints.healthy = len(diagnostics) == 0
		}
		return saveKurloStoreWithHints(requestStorePath(), root, store, diagnosticPreserveDirs(root, diagnostics), hints)
	}
	return saveKurloStoreWithHints(requestStorePath(), root, store, nil, nil)
}

func (a *App) GetVariables() map[string]string         { return a.state.GetVariables() }
func (a *App) GetEnvironment() map[string]string       { return a.state.GetEnvironment() }
func (a *App) SetVariable(key, value string)           { a.state.SetVariable(key, value) }
func (a *App) SetEnvironmentVar(key, value string)     { a.state.SetEnvironmentVar(key, value) }
func (a *App) SetEnvironment(values map[string]string) { a.state.SetEnvironment(values) }
func (a *App) SetVariables(values map[string]string)   { a.state.SetVariables(values) }
func (a *App) DeleteVariable(key string)               { a.state.DeleteVariable(key) }
func (a *App) ClearVariables()                         { a.state.ClearVariables() }

func (a *App) FetchOAuth2Token(cfg model.AuthConfig) model.OAuth2TokenResponse {
	if cfg.OAuth2GrantType == "password" {
		return auth.FetchTokenPassword(cfg)
	}
	return auth.FetchToken(cfg)
}

func (a *App) PreviewJWTBearer(cfg model.AuthConfig) model.JWTBearerPreview {
	token, err := auth.SignJWTBearer(cfg, time.Now())
	if err != nil {
		return model.JWTBearerPreview{Error: err.Error()}
	}
	return model.JWTBearerPreview{Token: token}
}

func (a *App) AuthorizeOAuth2(cfg model.AuthConfig) model.OAuth2TokenResponse {
	ctx := a.ctx
	if ctx == nil {
		ctx = context.Background()
	}
	return auth.AuthorizeCode(ctx, cfg, a.openAuthorizeURL)
}

func (a *App) AuthorizeOAuth2Device(cfg model.AuthConfig) model.OAuth2TokenResponse {
	ctx := a.ctx
	if ctx == nil {
		ctx = context.Background()
	}
	return auth.AuthorizeDevice(ctx, cfg, func(prompt model.OAuth2DevicePrompt) {
		if a.ctx != nil {
			runtime.EventsEmit(a.ctx, "oauth2:device-prompt", prompt)
		}
	}, a.openAuthorizeURL)
}

func (a *App) openAuthorizeURL(target string) error {
	parsed, err := url.Parse(target)
	if err != nil || (!strings.EqualFold(parsed.Scheme, "http") && !strings.EqualFold(parsed.Scheme, "https")) || parsed.Host == "" {
		return errors.New("the sign-in page must be an http:// or https:// address")
	}
	if a.ctx != nil {
		runtime.BrowserOpenURL(a.ctx, target)
	}
	return nil
}

func (a *App) RefreshOAuth2Token(cfg model.AuthConfig) model.OAuth2TokenResponse {
	return auth.RefreshToken(cfg)
}

func (a *App) ListCookies(workspaceID string) []model.Cookie {
	return a.cookieJars.jar(workspaceID).ListCookies()
}

func (a *App) UpsertCookie(workspaceID string, cookie model.Cookie) model.CookieJarResult {
	cookies, err := a.cookieJars.jar(workspaceID).UpsertCookie(cookie)
	result := model.CookieJarResult{Cookies: cookies}
	if err != nil {
		result.Error = err.Error()
	}
	return result
}

func (a *App) DeleteCookie(workspaceID string, cookie model.Cookie) model.CookieJarResult {
	return model.CookieJarResult{Cookies: a.cookieJars.jar(workspaceID).DeleteCookie(cookie)}
}

func (a *App) ClearCookies(workspaceID string) []model.Cookie {
	return a.cookieJars.jar(workspaceID).ClearCookies()
}

func isDevBuild() bool {
	v := strings.TrimSpace(appVersion)
	return v == "" || v == "dev"
}

func (a *App) CheckForUpdate() model.UpdateCheckResult {
	policy := currentAppPolicy()
	if isDevBuild() || policy.Disabled {
		return model.UpdateCheckResult{}
	}
	if policy.UpdateURLError != "" {
		return model.UpdateCheckResult{Error: "Could not check for updates. " + policy.UpdateURLError + "."}
	}
	ctx, cancel := context.WithTimeout(updateBaseContext(a.ctx), updateMetadataTimeout)
	defer cancel()
	info, err := checkForUpdate(ctx)
	if errors.Is(err, errUpdateNoReleaseAsset) {
		return model.UpdateCheckResult{}
	}
	if err != nil {
		return model.UpdateCheckResult{Error: friendlyUpdateError(err, "check for updates")}
	}
	if !semverIsNewer(info.Version, appVersion) {
		return model.UpdateCheckResult{}
	}
	return model.UpdateCheckResult{Info: info}
}

func (a *App) ApplyUpdate(info model.UpdateInfo) string {
	policy := currentAppPolicy()
	if policy.Disabled {
		return updateDisabledMessage(policy.Source)
	}
	if policy.UpdateURLError != "" {
		return "Could not install the update. " + policy.UpdateURLError + "."
	}
	if isDevBuild() {
		return "Updates are disabled in development builds. Install a release build to receive updates."
	}
	if runningAsPackagedApp() {
		return friendlyUpdateError(errUpdateManagedByPackage, "install the update")
	}
	ctx, cancel := context.WithTimeout(updateBaseContext(a.ctx), updateDownloadTimeout)
	defer cancel()
	trusted, err := resolveTrustedUpdateInfo(ctx)
	if err != nil {
		return friendlyUpdateError(err, "install the update")
	}
	if requested := strings.TrimSpace(strings.TrimPrefix(info.Version, "v")); requested != "" {
		if requested != trusted.Version && !semverIsNewer(trusted.Version, requested) {
			return friendlyUpdateError(errUpdateVersionRollback, "install the update")
		}
	}
	if err := downloadAndApply(ctx, trusted); err != nil {
		return friendlyUpdateError(err, "install the update")
	}
	return ""
}

func updateBaseContext(ctx context.Context) context.Context {
	if ctx != nil {
		return ctx
	}
	return context.Background()
}

func (a *App) RestartApp() {
	relaunchSelf()
}

func (a *App) SendRequest(req model.HttpRequest) model.HttpResponse {
	req = withRequestFileRoot(req, fileWorkspaceStorePath())
	baseCtx := context.Background()
	if a.ctx != nil {
		baseCtx = a.ctx
	}
	ctx, cancel := context.WithCancel(baseCtx)
	seq := a.registerRequestCancel(req.RequestID, cancel)
	defer func() {
		cancel()
		a.unregisterRequestCancel(req.RequestID, seq)
	}()
	linked, failed := a.linkSecretsIntoHTTP(ctx, &req)
	if failed != nil {
		return *failed
	}
	if req.KafkaStreamID != "" && req.Kafka != nil && a.ctx != nil {
		ctx = context.WithValue(ctx, kafkaStreamKey{}, func(records []kafkaRecord) {
			if records = maskedRecords(linked, records); records != nil {
				runtime.EventsEmit(a.ctx, "kafka:records:"+req.KafkaStreamID, records)
			}
		})
	}
	if req.NatsStreamID != "" && req.Nats != nil && a.ctx != nil {
		ctx = context.WithValue(ctx, natsStreamKey{}, func(messages []natsMessage) {
			if messages = maskedRecords(linked, messages); messages != nil {
				runtime.EventsEmit(a.ctx, "nats:messages:"+req.NatsStreamID, messages)
			}
		})
	}
	if req.AmqpStreamID != "" && req.Amqp != nil && a.ctx != nil {
		ctx = context.WithValue(ctx, amqpStreamKey{}, func(messages []amqpMessage) {
			if messages = maskedRecords(linked, messages); messages != nil {
				runtime.EventsEmit(a.ctx, "amqp:messages:"+req.AmqpStreamID, messages)
			}
		})
	}
	resp := sendRequest(ctx, req, a.state, a.cookieJars, a.preflightCache)
	linked.finish(&resp)
	if req.WholeBody {
		return a.keepBinaryBodyOutOfTheWindow(req.RequestID, resp)
	}
	return a.keepLargeBodyOutOfTheWindow(req.RequestID, resp)
}

func maskedRecords[T any](linked linkedHTTPSecrets, records []T) []T {
	if len(linked.values) == 0 {
		return records
	}
	body, _ := json.Marshal(records)
	masked := model.HttpResponse{Body: string(body)}
	linked.finish(&masked)
	var out []T
	if json.Unmarshal([]byte(masked.Body), &out) != nil {
		return nil
	}
	return out
}

type DownloadResult struct {
	Response  model.HttpResponse `json:"response"`
	SavedPath string             `json:"savedPath"`
}

func newResponseDownloadSink(path string, onCommit func()) (*responseBodySink, error) {
	dir := filepath.Dir(path)
	tmp, err := os.CreateTemp(dir, ".kurlo-download-*.tmp")
	if err != nil {
		return nil, err
	}
	tmpPath := tmp.Name()
	closed := false
	closeFile := func() error {
		if closed {
			return nil
		}
		closed = true
		return tmp.Close()
	}
	return &responseBodySink{
		writer: tmp,
		commit: func() error {
			if err := tmp.Sync(); err != nil {
				_ = closeFile()
				return err
			}
			if err := closeFile(); err != nil {
				return err
			}
			if err := replaceFile(tmpPath, path); err != nil {
				return err
			}
			if err := syncDir(dir); err != nil {
				return err
			}
			if onCommit != nil {
				onCommit()
			}
			return nil
		},
		abort: func() {
			_ = closeFile()
			_ = os.Remove(tmpPath)
		},
	}, nil
}

func (a *App) SendRequestToFile(req model.HttpRequest, defaultName string) DownloadResult {
	req = withRequestFileRoot(req, fileWorkspaceStorePath())
	baseCtx := context.Background()
	if a.ctx != nil {
		baseCtx = a.ctx
	}
	ctx, cancel := context.WithCancel(baseCtx)
	seq := a.registerRequestCancel(req.RequestID, cancel)
	defer func() {
		cancel()
		a.unregisterRequestCancel(req.RequestID, seq)
	}()
	linked, failed := a.linkSecretsIntoHTTP(ctx, &req)
	if failed != nil {
		return DownloadResult{Response: *failed}
	}
	stagedPath := ""
	stagedReady := false
	var stageErr error
	resp := sendRequestWithBodySink(ctx, req, a.state, a.cookieJars, a.preflightCache, func([]model.KeyValue) *responseBodySink {
		if a.ctx == nil {
			return nil
		}
		tmp, err := os.CreateTemp("", "kurlo-download-*")
		if err != nil {
			stageErr = err
			return nil
		}
		stagedPath = tmp.Name()
		closed := false
		closeFile := func() error {
			if closed {
				return nil
			}
			closed = true
			return tmp.Close()
		}
		return &responseBodySink{
			writer: tmp,
			commit: func() error {
				if err := tmp.Sync(); err != nil {
					_ = closeFile()
					return err
				}
				if err := closeFile(); err != nil {
					return err
				}
				stagedReady = true
				return nil
			},
			abort: func() {
				_ = closeFile()
				_ = os.Remove(stagedPath)
			},
		}
	})
	if stagedPath != "" {
		defer os.Remove(stagedPath)
	}
	linked.finish(&resp)
	if stageErr != nil {
		resp.Error = "failed to stage response body: " + stageErr.Error()
		return DownloadResult{Response: resp}
	}
	if !stagedReady || a.ctx == nil || resp.StatusCode == 0 {
		return DownloadResult{Response: resp}
	}
	path, err := runtime.SaveFileDialog(a.ctx, runtime.SaveDialogOptions{
		DefaultFilename: downloadFilename(defaultName, resp.Headers),
		Title:           "Save response",
	})
	if err != nil || path == "" {
		return DownloadResult{Response: resp}
	}
	source, err := os.Open(stagedPath)
	if err != nil {
		resp.Error = "failed to save response body: " + err.Error()
		return DownloadResult{Response: resp}
	}
	defer source.Close()
	sink, err := newResponseDownloadSink(path, nil)
	if err != nil {
		resp.Error = "failed to save response body: " + err.Error()
		return DownloadResult{Response: resp}
	}
	if _, err := io.Copy(sink.writer, source); err != nil {
		sink.abort()
		resp.Error = "failed to save response body: " + err.Error()
		return DownloadResult{Response: resp}
	}
	if err := sink.commit(); err != nil {
		sink.abort()
		resp.Error = "failed to save response body: " + err.Error()
		return DownloadResult{Response: resp}
	}
	return DownloadResult{Response: resp, SavedPath: path}
}

func downloadFilename(defaultName string, headers []model.KeyValue) string {
	for _, h := range headers {
		if !strings.EqualFold(h.Key, "Content-Disposition") {
			continue
		}
		if _, params, err := mime.ParseMediaType(h.Value); err == nil {
			if fn := strings.TrimSpace(params["filename"]); fn != "" {
				return filepath.Base(fn)
			}
		}
	}
	name := strings.TrimSpace(defaultName)
	if name == "" {
		name = "response"
	}
	if filepath.Ext(name) == "" {
		if ext := extensionForContentType(contentTypeHeader(headers)); ext != "" {
			name += ext
		}
	}
	return name
}

func contentTypeHeader(headers []model.KeyValue) string {
	for _, h := range headers {
		if strings.EqualFold(h.Key, "Content-Type") {
			return h.Value
		}
	}
	return ""
}

func extensionForContentType(contentType string) string {
	mediaType, _, err := mime.ParseMediaType(contentType)
	if err != nil {
		return ""
	}
	switch mediaType {
	case "application/json":
		return ".json"
	case "text/html":
		return ".html"
	case "application/xml", "text/xml":
		return ".xml"
	case "text/plain":
		return ".txt"
	case "text/csv":
		return ".csv"
	case "application/pdf":
		return ".pdf"
	case "image/png":
		return ".png"
	case "image/jpeg":
		return ".jpg"
	case "image/gif":
		return ".gif"
	case "image/webp":
		return ".webp"
	case "image/svg+xml":
		return ".svg"
	case "application/zip":
		return ".zip"
	case "application/octet-stream":
		return ".bin"
	}
	if exts, _ := mime.ExtensionsByType(mediaType); len(exts) > 0 {
		return exts[0]
	}
	return ""
}

func (a *App) SendGrpcRequest(req model.GrpcRequest) model.GrpcResponse {
	baseCtx := context.Background()
	if a.ctx != nil {
		baseCtx = a.ctx
	}
	ctx, cancel := context.WithCancel(baseCtx)
	seq := a.registerRequestCancel(req.RequestID, cancel)
	defer func() {
		cancel()
		a.unregisterRequestCancel(req.RequestID, seq)
	}()
	linked, err := resolveLinkedSecretsIn(ctx, linkedSecrets, req.WorkspaceID, &req)
	if err != nil {
		return model.GrpcResponse{Error: linkedSecretErrorMessage(err)}
	}
	req.FileRoot = fileWorkspaceStorePath()
	invoke := doGrpcRequest
	var session *grpcStreamSession
	if req.Interactive && req.RequestID != "" {
		session = &grpcStreamSession{input: newGrpcStreamInput(), workspaceID: req.WorkspaceID, ctx: ctx}
		a.grpcStreams.Store(req.RequestID, session)
		defer a.grpcStreams.CompareAndDelete(req.RequestID, session)
		invoke = doInteractiveGrpcRequest(session.input)
	}
	resp := sendGrpcRequestWith(ctx, req, a.state, a.grpcEventEmitter(), invoke, grpcRunIteration{index: req.Iteration, count: req.IterationCount, data: req.IterationData})
	if session != nil {
		linked = append(linked, session.linkedValues()...)
	}
	redactLinkedSecretValues(&resp, linked)
	return resp
}

func (a *App) GrpcStreamSend(requestID string, message string) model.GrpcStreamSendResult {
	value, ok := a.grpcStreams.Load(requestID)
	if !ok {
		return model.GrpcStreamSendResult{Error: errGrpcStreamAbsent.Error()}
	}
	return value.(*grpcStreamSession).send(message)
}

func (a *App) GrpcStreamEnd(requestID string) model.GrpcStreamSendResult {
	value, ok := a.grpcStreams.Load(requestID)
	if !ok {
		return model.GrpcStreamSendResult{Error: errGrpcStreamAbsent.Error()}
	}
	value.(*grpcStreamSession).input.closeSend()
	return model.GrpcStreamSendResult{OK: true}
}

func (a *App) grpcEventEmitter() grpcEventEmitter {
	if a.ctx == nil {
		return nil
	}
	return func(eventName string, payload any) {
		runtime.EventsEmit(a.ctx, eventName, payload)
	}
}

func (a *App) GrpcDiscover(req model.GrpcRequest) model.GrpcServiceDefinition {
	baseCtx := context.Background()
	if a.ctx != nil {
		baseCtx = a.ctx
	}
	req.FileRoot = fileWorkspaceStorePath()
	req, err := withGrpcSpecFiles(baseCtx, req)
	if err != nil {
		return model.GrpcServiceDefinition{Error: err.Error()}
	}
	ctx := baseCtx
	if req.TimeoutMs > 0 {
		var cancel context.CancelFunc
		ctx, cancel = context.WithTimeout(baseCtx, time.Duration(req.TimeoutMs)*time.Millisecond)
		defer cancel()
	}
	linked, err := resolveLinkedSecretsIn(ctx, linkedSecrets, req.WorkspaceID, &req)
	if err != nil {
		return model.GrpcServiceDefinition{Error: linkedSecretErrorMessage(err)}
	}
	definition := discoverGrpcServices(ctx, req)
	redactLinkedSecretValues(&definition, linked)
	return definition
}

func (a *App) registerRequestCancel(requestID string, cancel context.CancelFunc) uint64 {
	if requestID == "" {
		return 0
	}
	a.requestMu.Lock()
	defer a.requestMu.Unlock()
	if existing, ok := a.requestCancels[requestID]; ok {
		existing.cancel()
	}
	a.requestSeq++
	seq := a.requestSeq
	a.requestCancels[requestID] = requestCancel{seq: seq, cancel: cancel}
	return seq
}

func (a *App) unregisterRequestCancel(requestID string, seq uint64) {
	if requestID == "" {
		return
	}
	a.requestMu.Lock()
	defer a.requestMu.Unlock()
	if existing, ok := a.requestCancels[requestID]; ok && existing.seq == seq {
		delete(a.requestCancels, requestID)
	}
}

func (a *App) CancelRequest(requestID string) {
	if requestID == "" {
		return
	}
	a.requestMu.Lock()
	existing, ok := a.requestCancels[requestID]
	if ok {
		delete(a.requestCancels, requestID)
	}
	a.requestMu.Unlock()
	if ok {
		existing.cancel()
	}
}

func (a *App) SSEConnect(sessionID string, req model.HttpRequest) {
	if a.ctx == nil {
		return
	}
	linked, failed := a.linkSecretsIntoHTTP(a.ctx, &req)
	if failed != nil {
		runtime.EventsEmit(a.ctx, "sse:error", model.SSEErrorEvent{SessionID: sessionID, Message: failed.Error, Timestamp: time.Now().UnixMilli()})
		return
	}
	rememberRealtimeSecrets(sessionID, linked.values)
	a.sse.connect(a.ctx, sessionID, req)
}

func (a *App) SSEDisconnect(sessionID string) {
	linkedRealtimeValues.Delete(sessionID)
	a.sse.disconnect(sessionID)
}

func (a *App) WebSocketConnect(sessionID string, req model.HttpRequest) {
	if a.ctx == nil {
		return
	}
	linked, failed := a.linkSecretsIntoHTTP(a.ctx, &req)
	if failed != nil {
		runtime.EventsEmit(a.ctx, "ws:error", model.WebSocketErrorEvent{SessionID: sessionID, Message: failed.Error, Timestamp: time.Now().UnixMilli()})
		return
	}
	a.realtimeWorkspaces.Store(sessionID, req.WorkspaceID)
	rememberRealtimeSecrets(sessionID, linked.values)
	a.ws.connect(a.ctx, sessionID, req)
}

func (a *App) WebSocketDisconnect(sessionID string) {
	linkedRealtimeValues.Delete(sessionID)
	a.ws.disconnect(sessionID)
}

func (a *App) WebSocketSend(sessionID string, msg model.WebSocketSendMessage) model.WebSocketSendResult {
	if err := a.linkSecretsIntoRealtime(sessionID, &msg); err != nil {
		return model.WebSocketSendResult{Error: linkedSecretErrorMessage(err)}
	}
	return a.ws.send(sessionID, msg)
}

func (a *App) SocketIOConnect(sessionID string, req model.HttpRequest) {
	if a.ctx == nil {
		return
	}
	linked, failed := a.linkSecretsIntoHTTP(a.ctx, &req)
	if failed != nil {
		runtime.EventsEmit(a.ctx, "sio:error", model.SocketIOErrorEvent{SessionID: sessionID, Message: failed.Error, Timestamp: time.Now().UnixMilli()})
		return
	}
	a.realtimeWorkspaces.Store(sessionID, req.WorkspaceID)
	rememberRealtimeSecrets(sessionID, linked.values)
	a.sio.connect(a.ctx, sessionID, req)
}

func (a *App) SocketIODisconnect(sessionID string) {
	linkedRealtimeValues.Delete(sessionID)
	a.sio.disconnect(sessionID)
}

func (a *App) SocketIOEmit(sessionID string, msg model.SocketIOEmitMessage) model.SocketIOEmitResult {
	if err := a.linkSecretsIntoRealtime(sessionID, &msg); err != nil {
		return model.SocketIOEmitResult{Error: linkedSecretErrorMessage(err)}
	}
	return a.sio.emit(sessionID, msg)
}

func (a *App) MqttConnect(sessionID string, req model.HttpRequest) {
	if a.ctx == nil {
		return
	}
	linked, failed := a.linkSecretsIntoHTTP(a.ctx, &req)
	if failed != nil {
		runtime.EventsEmit(a.ctx, "mqtt:error", model.MqttErrorEvent{SessionID: sessionID, Message: failed.Error, Timestamp: time.Now().UnixMilli()})
		return
	}
	a.realtimeWorkspaces.Store(sessionID, req.WorkspaceID)
	rememberRealtimeSecrets(sessionID, linked.values)
	a.mqtt.connect(a.ctx, sessionID, req, a.mqtt.runtimeCallbacks(a.ctx, sessionID))
}

func (a *App) MqttDisconnect(sessionID string) {
	linkedRealtimeValues.Delete(sessionID)
	a.mqtt.disconnect(sessionID)
}

func (a *App) MqttPublish(sessionID string, msg model.MqttPublishMessage) model.MqttResult {
	if err := a.linkSecretsIntoRealtime(sessionID, &msg); err != nil {
		return model.MqttResult{Error: linkedSecretErrorMessage(err)}
	}
	return a.mqtt.publish(sessionID, msg)
}

func (a *App) MqttSubscribe(sessionID string, topic model.MqttTopic) model.MqttResult {
	return a.mqtt.subscribe(sessionID, topic)
}

func (a *App) MqttUnsubscribe(sessionID string, topic string) model.MqttResult {
	return a.mqtt.unsubscribe(sessionID, topic)
}

func (a *App) StartMockServer(config model.MockServerConfig) model.MockServerStatus {
	if a.mock == nil {
		return model.MockServerStatus{Error: "mock server is unavailable"}
	}
	if len(config.Requests) > 0 {
		routes, err := mockRoutesFromWorkspace(config.Requests, true)
		if err != nil {
			return model.MockServerStatus{Error: err.Error()}
		}
		config.Routes = append(config.Routes, routes...)
		config.Requests = nil
	}
	return a.mock.start(config, a.emitMockRequest)
}

func (a *App) StopMockServer() model.MockServerStatus {
	if a.mock == nil {
		return model.MockServerStatus{}
	}
	return a.mock.stop()
}

func (a *App) MockServerStatus() model.MockServerStatus {
	if a.mock == nil {
		return model.MockServerStatus{}
	}
	return a.mock.status()
}

func (a *App) MockServerLog() []model.MockRequestLog {
	if a.mock == nil {
		return []model.MockRequestLog{}
	}
	return a.mock.recentLog()
}

func (a *App) emitMockRequest(entry model.MockRequestLog) {
	if a.ctx == nil {
		return
	}
	runtime.EventsEmit(a.ctx, "mock:request", entry)
}
