package api

import (
	"bytes"
	"context"
	"encoding/json"
	"encoding/xml"
	"flag"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strings"
	"time"

	"github.com/stormhop/kurlo/apps/desktop/internal/api/auth"
	"github.com/stormhop/kurlo/apps/desktop/internal/api/state"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"

	secretmgr "github.com/stormhop/kurlo/apps/desktop/internal/secrets"
)

type cliOptions struct {
	workspace           string
	env                 string
	collection          string
	folder              []string
	reporters           []string
	reporterJSONExport  string
	reporterJUnitExport string
	exportEnvironment   string
	exportGlobals       string
	globalsFile         string
	globalVars          map[string]string
	vars                map[string]string
	envFile             string
	dataFile            string
	timeoutMs           int
	scriptTimeoutMs     int
	allowSendRequest    bool
	saved               func() savedRequestSource
	delayMs             int
	iterations          int
	iterationCount      int
	failFast            bool
	insecure            bool
	verbose             bool
	linked              *cliLinkedSecrets
	secretProviders     string
	secretTimeout       time.Duration
	allowSecretCommands bool
	stdout              io.Writer
	stderr              io.Writer
}

type cliTestResult struct {
	Name   string `json:"name"`
	Passed bool   `json:"passed"`
	Error  string `json:"error,omitempty"`
}

type cliRunResult struct {
	secrets     []string
	next        *string
	statusText  string
	checked     bool
	RequestID   string          `json:"requestId,omitempty"`
	File        string          `json:"file,omitempty"`
	Name        string          `json:"name"`
	Method      string          `json:"method"`
	URL         string          `json:"url"`
	Iteration   int             `json:"iteration"`
	StatusCode  int             `json:"statusCode"`
	DurationMs  int64           `json:"durationMs"`
	Size        int64           `json:"size"`
	ContentType string          `json:"contentType,omitempty"`
	Error       string          `json:"error,omitempty"`
	Skipped     bool            `json:"skipped,omitempty"`
	SkipReason  string          `json:"skipReason,omitempty"`
	Tests       []cliTestResult `json:"tests"`
	TestsPassed int             `json:"testsPassed"`
	TestsTotal  int             `json:"testsTotal"`
	Logs        []string        `json:"logs,omitempty"`
}

func (r cliRunResult) failed() bool {
	return !r.Skipped && (r.Error != "" || (r.TestsTotal > 0 && r.TestsPassed != r.TestsTotal))
}

func (r *cliRunResult) judgeStatus() {
	if r.Skipped || r.Error != "" || r.StatusCode < 400 || r.checked || r.failed() {
		return
	}
	r.Error = defaultString(redactSecrets(r.statusText, r.secrets), fmt.Sprintf("HTTP %d", r.StatusCode))
}

func RunCLI(args []string) int {
	opts, err := parseCLIArgs(args, os.Stdout, os.Stderr)
	if err != nil {
		if err == flag.ErrHelp {
			return 0
		}
		fmt.Fprintln(os.Stderr, "kurlo run:", err)
		return 2
	}
	return runCLI(opts)
}

func parseCLIArgs(args []string, stdout, stderr io.Writer) (cliOptions, error) {
	fs := flag.NewFlagSet("kurlo run", flag.ContinueOnError)
	fs.SetOutput(stderr)
	opts := cliOptions{vars: map[string]string{}, globalVars: map[string]string{}, stdout: stdout, stderr: stderr}

	fs.StringVar(&opts.workspace, "workspace", ".", "path to the Kurlo YAML workspace directory")
	fs.StringVar(&opts.env, "env", "", "environment name to resolve variables from")
	fs.StringVar(&opts.collection, "collection", "", "only run requests in this collection (by name)")
	folder := fs.String("folder", "", "only run requests under this folder path (slash-separated)")
	reporters := fs.String("reporters", "", "comma-separated reporters: cli, json, junit (default cli)")
	reporter := fs.String("reporter", "", "shorthand for a single reporter (cli, json, or junit)")
	fs.StringVar(&opts.reporterJSONExport, "reporter-json-export", "", "write the JSON report to this file")
	fs.StringVar(&opts.reporterJUnitExport, "reporter-junit-export", "", "write the JUnit report to this file")
	fs.StringVar(&opts.exportEnvironment, "export-environment", "", "write final environment variables to this file after the run")
	fs.StringVar(&opts.exportGlobals, "export-globals", "", "write final global variables to this file after the run")
	fs.StringVar(&opts.globalsFile, "globals", "", "KEY=VALUE or JSON file of global variables")
	fs.StringVar(&opts.envFile, "env-file", "", "KEY=VALUE file whose values override environment variables")
	fs.StringVar(&opts.dataFile, "data", "", "CSV or JSON data file; each row is one iteration")
	fs.IntVar(&opts.timeoutMs, "timeout", 0, "per-request timeout in milliseconds (overrides request settings)")
	fs.IntVar(&opts.scriptTimeoutMs, "script-timeout", 0, "per-script execution timeout in milliseconds (default 2000, max 60000)")
	fs.BoolVar(&opts.allowSendRequest, "allow-send-request", false, "allow pm.sendRequest to make HTTP calls from scripts")
	fs.IntVar(&opts.delayMs, "delay", 0, "delay in milliseconds between requests")
	fs.IntVar(&opts.iterations, "iterations", 1, "number of times to run the selected set (ignored when --data is set)")
	fs.BoolVar(&opts.failFast, "fail-fast", false, "stop at the first failing request")
	fs.BoolVar(&opts.failFast, "bail", false, "alias for --fail-fast")
	fs.BoolVar(&opts.insecure, "insecure", false, "disable TLS certificate verification for every request")
	fs.BoolVar(&opts.insecure, "k", false, "alias for --insecure")
	fs.BoolVar(&opts.verbose, "verbose", false, "print request and response detail for each request")
	fs.StringVar(&opts.secretProviders, "secret-providers", "on", "on: get linked variables from the secret providers in workspace.yml; off: require --var or --env-file for them")
	fs.DurationVar(&opts.secretTimeout, "secret-timeout", 0, "time limit for each secret provider call, like 10s (default: the provider's timeout setting)")
	fs.BoolVar(&opts.allowSecretCommands, "allow-secret-commands", false, "let secret providers of type command run their command")
	var varFlags, globalVarFlags multiFlag
	fs.Var(&varFlags, "var", "override a variable as KEY=VALUE (repeatable)")
	fs.Var(&globalVarFlags, "global-var", "set a global variable as KEY=VALUE (repeatable)")

	fs.Usage = func() {
		fmt.Fprintln(stderr, "Usage: kurlo run [workspace] [flags]")
		fmt.Fprint(stderr, "\nRun a Kurlo YAML workspace's requests and their test scripts, for CI or the terminal.\n\n")
		fs.PrintDefaults()
	}

	var flags, positional []string
	for index := 0; index < len(args); index++ {
		arg := args[index]
		if arg == "--" {
			positional = append(positional, args[index+1:]...)
			break
		}
		if !strings.HasPrefix(arg, "-") || arg == "-" {
			positional = append(positional, arg)
			continue
		}
		flags = append(flags, arg)
		name, _, assigned := strings.Cut(strings.TrimLeft(arg, "-"), "=")
		if option := fs.Lookup(name); option != nil && !assigned {
			boolean, ok := option.Value.(interface{ IsBoolFlag() bool })
			if !ok || !boolean.IsBoolFlag() {
				if index+1 < len(args) {
					index++
					flags = append(flags, args[index])
				}
			}
		}
	}
	if err := fs.Parse(flags); err != nil {
		return opts, err
	}
	if len(positional) > 1 {
		return opts, fmt.Errorf("expected at most one workspace argument, got %d", len(positional))
	}
	if len(positional) == 1 {
		opts.workspace = positional[0]
	}

	if err := collectKeyValues(varFlags, opts.vars, "--var"); err != nil {
		return opts, err
	}
	if err := collectKeyValues(globalVarFlags, opts.globalVars, "--global-var"); err != nil {
		return opts, err
	}
	if *folder != "" {
		for _, seg := range strings.Split(*folder, "/") {
			if seg = strings.TrimSpace(seg); seg != "" {
				opts.folder = append(opts.folder, seg)
			}
		}
	}
	if opts.iterations < 1 {
		opts.iterations = 1
	}

	names := splitCSV(*reporters)
	if len(names) == 0 && *reporter != "" {
		names = []string{*reporter}
	}
	if opts.reporterJSONExport != "" && !containsString(names, "json") {
		names = append(names, "json")
	}
	if opts.reporterJUnitExport != "" && !containsString(names, "junit") {
		names = append(names, "junit")
	}
	if len(names) == 0 {
		names = []string{"cli"}
	}
	for _, name := range names {
		switch name {
		case "cli", "pretty", "json", "junit":
		default:
			return opts, fmt.Errorf("unknown reporter %q (use cli, json, or junit)", name)
		}
	}
	opts.reporters = names
	switch strings.ToLower(strings.TrimSpace(opts.secretProviders)) {
	case "", "on", "true":
		opts.secretProviders = "on"
	case "off", "false":
		opts.secretProviders = "off"
	default:
		return opts, fmt.Errorf("--secret-providers must be on or off, got %q", opts.secretProviders)
	}
	if opts.secretTimeout < 0 {
		return opts, fmt.Errorf("--secret-timeout must be positive")
	}
	return opts, nil
}

func cliLinkedSecretsFor(opts cliOptions) *cliLinkedSecrets {
	if opts.secretProviders == "off" {
		return disabledLinkedSecrets("--secret-providers=off is set", "--var")
	}
	return newCLILinkedSecrets(opts.workspace, opts.secretTimeout, opts.allowSecretCommands)
}

func collectKeyValues(pairs []string, into map[string]string, flagName string) error {
	for _, pair := range pairs {
		key, value, ok := strings.Cut(pair, "=")
		if !ok {
			return fmt.Errorf("%s must be KEY=VALUE, got %q", flagName, pair)
		}
		into[strings.TrimSpace(key)] = value
	}
	return nil
}

func splitCSV(value string) []string {
	var out []string
	for _, part := range strings.Split(value, ",") {
		if part = strings.TrimSpace(part); part != "" {
			out = append(out, part)
		}
	}
	return out
}

func containsString(values []string, want string) bool {
	for _, v := range values {
		if v == want {
			return true
		}
	}
	return false
}

type multiFlag []string

func (m *multiFlag) String() string { return strings.Join(*m, ",") }
func (m *multiFlag) Set(v string) error {
	*m = append(*m, v)
	return nil
}

func runCLI(opts cliOptions) int {
	workspaces, collections, requests, environments, err := loadCLIWorkspace(opts.workspace)
	if err != nil {
		fmt.Fprintln(opts.stderr, "kurlo run:", err)
		return 2
	}

	globals, err := resolveGlobals(opts)
	if err != nil {
		fmt.Fprintln(opts.stderr, "kurlo run:", err)
		return 2
	}

	var dataRows []map[string]string
	if opts.dataFile != "" {
		dataRows, err = loadDataFile(opts.dataFile)
		if err != nil {
			fmt.Fprintln(opts.stderr, "kurlo run:", err)
			return 2
		}
	}
	iterations := opts.iterations
	if len(dataRows) > 0 {
		iterations = len(dataRows)
	}
	opts.iterationCount = iterations

	selected := selectCLIRequests(requests, opts)
	if len(selected) == 0 {
		fmt.Fprintln(opts.stderr, "kurlo run: no runnable requests matched the selection")
		return 2
	}
	collectionsByID := make(map[string]*cliCollection, len(collections))
	for i := range collections {
		collectionsByID[collections[i].ID] = &collections[i]
	}
	withDefaults := func(req cliSavedRequest) cliSavedRequest {
		return withVariableOverrides(applyCollectionDefaults(req, collectionsByID[req.CollectionID]), opts.vars)
	}
	saved := slices.Clone(requests)
	opts.saved = func() savedRequestSource {
		return savedRequestSource{requests: saved, withDefaults: withDefaults}
	}
	for i := range selected {
		selected[i] = withDefaults(selected[i])
	}

	byWorkspace := map[string][]cliSavedRequest{}
	for _, req := range selected {
		byWorkspace[req.WorkspaceID] = append(byWorkspace[req.WorkspaceID], req)
	}
	envValues := make(map[string]map[string]string)
	envSecrets := make(map[string][]string)
	for _, req := range selected {
		if _, ok := envValues[req.WorkspaceID]; ok {
			continue
		}
		opts.linked = cliLinkedSecretsFor(opts)
		opts.linked.globals = globals
		opts.linked.dataRows = dataRows
		for _, target := range byWorkspace[req.WorkspaceID] {
			opts.linked.onlyFor(&target)
			for _, called := range linkedCLIRequests(target, opts) {
				opts.linked.onlyFor(&called)
			}
		}
		values, secretValues, err := resolveCLIValuesForWorkspace(opts, environments, req.WorkspaceID)
		if err != nil {
			fmt.Fprintln(opts.stderr, "kurlo run:", err)
			return 2
		}
		envValues[req.WorkspaceID] = values
		envSecrets[req.WorkspaceID] = secretValues
	}
	if opts.exportEnvironment != "" && len(envValues) > 1 {
		fmt.Fprintln(opts.stderr, "kurlo run: --export-environment needs a run in one workspace; select one with --collection or --folder")
		return 2
	}

	sm := state.New()
	sm.SetVariables(globals)
	jars := newCookieJarRegistry()
	cache := newPreflightCache()
	tokens := newOAuth2TokenCache()
	defer httpTransports.closeAll()

	results := make([]cliRunResult, 0, len(selected))
	start := time.Now()
	firstRequest := true

runLoop:
	for iteration := 1; iteration <= iterations; iteration++ {
		var dataRow map[string]string
		if len(dataRows) > 0 {
			dataRow = dataRows[iteration-1]
		}
		send := func(req cliSavedRequest) (cliRunResult, bool) {
			if opts.delayMs > 0 && !firstRequest {
				time.Sleep(time.Duration(opts.delayMs) * time.Millisecond)
			}
			firstRequest = false

			sm.SetEnvironment(envValues[req.WorkspaceID])
			result := runCLIRequest(sm, jars, cache, tokens, req, iteration, dataRow, opts, envSecrets[req.WorkspaceID])
			envValues[req.WorkspaceID] = sm.GetEnvironment()
			return result, true
		}
		emit := func(result cliRunResult) bool {
			results = append(results, result)
			if opts.verbose {
				printVerbose(opts.stdout, result)
			}
			return !opts.failFast || !result.failed()
		}
		if !walkRunIteration(selected, send, emit) {
			break runLoop
		}
	}

	elapsed := time.Since(start)
	if slices.Contains(opts.reporters, "json") {
		attachRequestFiles(opts.workspace, workspaces, collections, selected, results)
	}
	if err := runReporters(opts, results, elapsed); err != nil {
		fmt.Fprintln(opts.stderr, "kurlo run:", err)
		return 2
	}
	if err := exportScopes(opts, sm); err != nil {
		fmt.Fprintln(opts.stderr, "kurlo run:", err)
		return 2
	}

	for _, result := range results {
		if result.failed() {
			return 1
		}
	}
	return 0
}

func runCLIRequest(sm *state.Manager, jars *cookieJarRegistry, cache *preflightCache, tokens *oauth2TokenCache, req cliSavedRequest, iteration int, dataRow map[string]string, opts cliOptions, secretValues []string) cliRunResult {
	result, _ := executeCLIRequest(context.Background(), sm, jars, cache, tokens, req, iteration, dataRow, opts, secretValues)
	return result
}

func executeCLIRequest(ctx context.Context, sm *state.Manager, jars *cookieJarRegistry, cache *preflightCache, tokens *oauth2TokenCache, req cliSavedRequest, iteration int, dataRow map[string]string, opts cliOptions, secretValues []string) (cliRunResult, model.HttpResponse) {
	label := req.Name
	if label == "" {
		label = req.URL
	}
	base := cliRunResult{RequestID: req.ID, Name: label, Method: strings.ToUpper(req.Method), URL: req.URL, Iteration: iteration}

	req = cliRequestCollectionScope(req, sm)
	values := cliRequestValues(req, sm, dataRow)

	httpReq := cliHTTPRequest(req, values, secretValues, iteration, dataRow, opts)
	if httpReq.AllowSendRequest {
		for _, called := range linkedCLIRequests(req, opts) {
			called = cliRequestCollectionScope(called, sm)
			child := cliHTTPRequest(called, cliRequestValues(called, sm, dataRow), secretValues, iteration, dataRow, opts)
			httpReq.LinkedRequests = append(httpReq.LinkedRequests, model.LinkedRequest{ID: called.ID, Collection: called.Collection, Path: savedRequestPath(called), Request: child})
		}
	}
	if len(httpReq.LinkedRequests) > 0 {
		ctx = context.WithValue(ctx, savedRunPrepareKey{}, savedRunPrepare(func(child *model.HttpRequest) error {
			resolved := resolveAuthTemplates(child.Auth, child.TemplateValues)
			if err := checkRequestDeviceSecrets(*child, resolved); err != nil {
				return err
			}
			if err := tokens.resolveOAuth2Token(&resolved); err != nil {
				return err
			}
			if err := auth.PrepareJWTBearer(&resolved); err != nil {
				return err
			}
			if issuesAuthToken(resolved) {
				child.Auth.Token = resolved.Token
			}
			child.SecretEnvironmentValues = append(child.SecretEnvironmentValues, requestAuthSecrets(resolved)...)
			return nil
		}))
	}
	base.Method = httpReq.Method
	base.URL = resolveTemplateValue(httpReq.URL, values)
	if message := unansweredPromptsError(unansweredPrompts(httpReq, values)); message != "" {
		base.Error = message
		return base, model.HttpResponse{}
	}

	resolvedAuth := resolveAuthTemplates(httpReq.Auth, values)
	base.secrets = append([]string(nil), httpReq.SecretEnvironmentValues...)
	base.secrets = append(base.secrets, requestAuthSecrets(resolvedAuth)...)
	if r := httpReq.SchemaRegistry; r != nil {
		base.secrets = append(base.secrets, registrySecrets(&model.SchemaRegistry{User: resolveTemplateValue(r.User, values), Password: resolveTemplateValue(r.Password, values)})...)
	}
	if err := checkRequestDeviceSecrets(httpReq, resolvedAuth); err != nil {
		base.Error = err.Error()
		redactCLIResult(&base)
		return base, model.HttpResponse{}
	}
	if err := tokens.resolveOAuth2Token(&resolvedAuth); err != nil {
		base.Error = err.Error()
		redactCLIResult(&base)
		return base, model.HttpResponse{}
	}
	if err := auth.PrepareJWTBearer(&resolvedAuth); err != nil {
		base.Error = err.Error()
		redactCLIResult(&base)
		return base, model.HttpResponse{}
	}
	if issuesAuthToken(resolvedAuth) {
		httpReq.Auth.Token = resolvedAuth.Token
	}
	authSecrets := requestAuthSecrets(resolvedAuth)
	base.secrets = append(base.secrets, authSecrets...)
	httpReq.SecretEnvironmentValues = append(httpReq.SecretEnvironmentValues, authSecrets...)

	resp := sendRequest(ctx, httpReq, sm, jars, cache)
	for _, sent := range resp.SentRequests {
		if strings.EqualFold(sent.Method, httpReq.Method) && headerLookup(sent.Headers, "Access-Control-Request-Method") == "" {
			base.URL = sent.URL
			break
		}
	}
	applyCLICollectionUpdates(sm, req.CollectionID, resp.CollectionVariableUpdates, resp.CollectionVariablesRemoved)
	for _, logs := range [][]string{resp.PreRequestResult.Logs, resp.TestResult.Logs} {
		base.Logs = append(base.Logs, logs...)
	}

	base.next = model.NextRequestAfter(resp.PreRequestResult, resp.TestResult)

	if resp.Skipped {
		base.Skipped = true
		base.SkipReason = resp.SkipReason
		redactCLIResult(&base)
		return base, resp
	}

	base.StatusCode = resp.StatusCode
	base.statusText = resp.Status
	base.checked = len(resp.TestResult.Tests) > 0
	base.DurationMs = resp.Duration
	base.Size = resp.Size
	base.ContentType = headerLookup(resp.Headers, "Content-Type")

	scriptErr := resp.PreRequestResult.Error
	if scriptErr == "" {
		scriptErr = resp.TestResult.Error
	}
	if resp.Error != "" {
		base.Error = resp.Error
	} else if scriptErr != "" {
		base.Error = scriptErr
	}

	for _, test := range append(append([]model.TestResult{}, resp.PreRequestResult.Tests...), resp.TestResult.Tests...) {
		base.Tests = append(base.Tests, cliTestResult{Name: test.Name, Passed: test.Passed, Error: test.Error})
		base.TestsTotal++
		if test.Passed {
			base.TestsPassed++
		}
	}
	redactCLIResult(&base)
	return base, resp
}

func cliHTTPRequest(req cliSavedRequest, values map[string]string, secretValues []string, iteration int, dataRow map[string]string, opts cliOptions) model.HttpRequest {
	httpReq := buildHTTPRequest(req, values, secretValues, opts.timeoutMs)
	if root, err := filepath.Abs(opts.workspace); err == nil && opts.workspace != "" {
		httpReq.FileRoot = root
	}
	httpReq.IterationData = dataRow
	httpReq.Name = req.Name
	httpReq.CollectionID = req.CollectionID
	httpReq.Iteration = iteration
	httpReq.IterationCount = opts.iterationCount
	httpReq.ScriptTimeoutMs = req.Settings.ScriptTimeoutMs
	if opts.scriptTimeoutMs > 0 {
		httpReq.ScriptTimeoutMs = opts.scriptTimeoutMs
	}
	httpReq.AllowSendRequest = opts.allowSendRequest || req.Settings.AllowSendRequest
	if opts.insecure {
		httpReq.EnableSSLVerification = false
	}
	return httpReq
}

func redactCLIResult(result *cliRunResult) {
	if len(result.secrets) == 0 {
		return
	}
	result.URL = redactSecrets(result.URL, result.secrets)
	result.Error = redactSecrets(result.Error, result.secrets)
	result.SkipReason = redactSecrets(result.SkipReason, result.secrets)
	for i := range result.Tests {
		result.Tests[i].Name = redactSecrets(result.Tests[i].Name, result.secrets)
		result.Tests[i].Error = redactSecrets(result.Tests[i].Error, result.secrets)
	}
	for i := range result.Logs {
		result.Logs[i] = redactSecrets(result.Logs[i], result.secrets)
	}
}

func headerLookup(headers []model.KeyValue, key string) string {
	for _, h := range headers {
		if strings.EqualFold(h.Key, key) {
			return h.Value
		}
	}
	return ""
}

func selectCLIRequests(requests []cliSavedRequest, opts cliOptions) []cliSavedRequest {
	return selectRequestsForRun(requests, opts, cliRunnable)
}

func selectRequestsForRun(requests []cliSavedRequest, opts cliOptions, runnable func(cliSavedRequest) bool) []cliSavedRequest {
	selected := make([]cliSavedRequest, 0, len(requests))
	for _, req := range requests {
		if !runnable(req) {
			continue
		}
		if opts.collection != "" && !strings.EqualFold(strings.TrimSpace(req.Collection), strings.TrimSpace(opts.collection)) {
			continue
		}
		if !folderPrefixMatches(req.FolderPath, opts.folder) {
			continue
		}
		selected = append(selected, req)
	}
	return selected
}

func folderPrefixMatches(path, prefix []string) bool {
	if len(prefix) == 0 {
		return true
	}
	if len(path) < len(prefix) {
		return false
	}
	for i, seg := range prefix {
		if !strings.EqualFold(strings.TrimSpace(path[i]), seg) {
			return false
		}
	}
	return true
}

func resolveCLIValues(opts cliOptions, collections []cliCollection, environments []cliEnvironment, globals map[string]string) (map[string]string, []string, error) {
	values := map[string]string{}
	for key, value := range globals {
		values[key] = value
	}
	for _, collection := range collections {
		for key, value := range enabledRowValues(collection.Defaults.Variables) {
			values[key] = value
		}
	}
	envValues, secretValues, err := resolveCLIValuesForWorkspace(opts, environments, "")
	if err != nil {
		return nil, nil, err
	}
	for key, value := range envValues {
		values[key] = value
	}
	return values, secretValues, nil
}

func resolveCLIValuesForWorkspace(opts cliOptions, environments []cliEnvironment, workspaceID string) (map[string]string, []string, error) {
	values := map[string]string{}
	var secretValues []string
	linked := map[string]secretmgr.Ref{}
	linkedWorkspace := workspaceID
	var imports []secretmgr.Import
	if opts.env != "" {
		env, err := findEnvironmentForWorkspace(environments, opts.env, workspaceID)
		if err != nil {
			return nil, nil, err
		}
		if env.WorkspaceID != "" {
			linkedWorkspace = env.WorkspaceID
		}
		imports, _ = secretmgr.ImportsFromAny(env.Sources)
		for _, row := range env.Values {
			if row.Enabled && strings.TrimSpace(row.Key) != "" {
				if ref, ok := secretmgr.RefFromMap(row.SecretRef); ok {
					linked[strings.TrimSpace(row.Key)] = ref
					delete(values, strings.TrimSpace(row.Key))
					continue
				}
				delete(linked, strings.TrimSpace(row.Key))
				values[strings.TrimSpace(row.Key)] = row.Value
				if row.Secret && row.Value != "" {
					secretValues = append(secretValues, row.Value)
				}
			}
		}
	}

	if opts.envFile != "" {
		fileValues, err := readEnvFile(opts.envFile)
		if err != nil {
			return nil, nil, err
		}
		for key, value := range fileValues {
			values[key] = value
			if value != "" && cliSecretName(key) {
				secretValues = append(secretValues, value)
			}
		}
	}
	for key, value := range opts.vars {
		values[key] = value
		if value != "" && cliSecretName(key) {
			secretValues = append(secretValues, value)
		}
	}
	imported, err := opts.linked.expandImports(linkedWorkspace, imports, values, linked)
	if err != nil {
		return nil, nil, err
	}
	for key, ref := range imported {
		linked[key] = ref
	}
	missing := map[string]secretmgr.Ref{}
	for key, ref := range linked {
		if _, overridden := values[key]; !overridden {
			missing[key] = ref
		}
	}
	if len(missing) > 0 {
		fetched, err := opts.linked.fetch(linkedWorkspace, missing, values)
		if err != nil {
			return nil, nil, err
		}
		for key, value := range fetched {
			values[key] = value
			secretValues = appendLinkedSecretVariants(secretValues, value)
		}
	}
	return values, secretValues, nil
}

func cliRowLinked(row cliKV) bool {
	_, linked := secretmgr.RefFromMap(row.SecretRef)
	return linked
}

func linkedVerb(count int) string {
	if count == 1 {
		return "is"
	}
	return "are"
}

var cliSecretNameParts = []string{"token", "secret", "password", "passwd", "apikey", "privatekey", "credential", "sessionid", "cookie", "authorization", "bearer", "jwt"}

func cliSecretName(key string) bool {
	normalized := strings.NewReplacer("-", "", "_", "", ".", "", " ", "").Replace(strings.ToLower(key))
	for _, part := range cliSecretNameParts {
		if strings.Contains(normalized, part) {
			return true
		}
	}
	return false
}

func resolveGlobals(opts cliOptions) (map[string]string, error) {
	globals := map[string]string{}
	if opts.globalsFile != "" {
		fileValues, err := readVariableFile(opts.globalsFile)
		if err != nil {
			return nil, fmt.Errorf("globals: %w", err)
		}
		for key, value := range fileValues {
			globals[key] = value
		}
	}
	for key, value := range opts.globalVars {
		globals[key] = value
	}
	return globals, nil
}

func findEnvironment(environments []cliEnvironment, name string) (cliEnvironment, bool) {
	for _, env := range environments {
		if env.ID != "" && env.ID == name {
			return env, true
		}
	}
	for _, env := range environments {
		if strings.EqualFold(strings.TrimSpace(env.Name), strings.TrimSpace(name)) {
			return env, true
		}
	}
	return cliEnvironment{}, false
}

func findEnvironmentForWorkspace(environments []cliEnvironment, name, workspaceID string) (cliEnvironment, error) {
	if workspaceID == "" {
		env, ok := findEnvironment(environments, name)
		if !ok {
			return cliEnvironment{}, fmt.Errorf("environment %q not found (available: %s)", name, environmentNames(environments))
		}
		return env, nil
	}
	var matches []cliEnvironment
	for _, env := range environments {
		if env.WorkspaceID != workspaceID {
			continue
		}
		if env.ID != "" && env.ID == name {
			return env, nil
		}
		if strings.EqualFold(strings.TrimSpace(env.Name), strings.TrimSpace(name)) {
			matches = append(matches, env)
		}
	}
	switch len(matches) {
	case 1:
		return matches[0], nil
	case 0:
		return cliEnvironment{}, fmt.Errorf("environment %q not found in workspace %q (available: %s)", name, workspaceID, environmentNamesForWorkspace(environments, workspaceID))
	default:
		return cliEnvironment{}, fmt.Errorf("environment %q is ambiguous in workspace %q", name, workspaceID)
	}
}

func environmentNamesForWorkspace(environments []cliEnvironment, workspaceID string) string {
	names := make([]string, 0, len(environments))
	for _, env := range environments {
		if env.WorkspaceID == workspaceID {
			names = append(names, env.Name)
		}
	}
	sort.Strings(names)
	if len(names) == 0 {
		return "none"
	}
	return strings.Join(names, ", ")
}

func environmentNames(environments []cliEnvironment) string {
	names := make([]string, 0, len(environments))
	for _, env := range environments {
		names = append(names, env.Name)
	}
	sort.Strings(names)
	if len(names) == 0 {
		return "none"
	}
	return strings.Join(names, ", ")
}

func readEnvFile(path string) (map[string]string, error) {
	values, err := readVariableFile(path)
	if err != nil {
		return nil, fmt.Errorf("env file: %w", err)
	}
	return values, nil
}

func readVariableFile(path string) (map[string]string, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	data = bytes.TrimPrefix(data, utf8BOM)
	trimmed := strings.TrimSpace(string(data))
	values := map[string]string{}
	if strings.HasPrefix(trimmed, "{") {
		var doc struct {
			Values []struct {
				Key     string `json:"key"`
				Value   string `json:"value"`
				Enabled *bool  `json:"enabled"`
			} `json:"values"`
			Extra map[string]any `json:"-"`
		}
		if err := json.Unmarshal([]byte(trimmed), &doc); err == nil && len(doc.Values) > 0 {
			for _, row := range doc.Values {
				if row.Enabled != nil && !*row.Enabled {
					continue
				}
				if key := strings.TrimSpace(row.Key); key != "" {
					values[key] = row.Value
				}
			}
			return values, nil
		}
		var flat map[string]any
		if err := json.Unmarshal([]byte(trimmed), &flat); err != nil {
			return nil, fmt.Errorf("not valid JSON")
		}
		for key, value := range flat {
			values[strings.TrimSpace(key)] = jsonCellToString(value)
		}
		return values, nil
	}
	for _, line := range strings.Split(string(data), "\n") {
		line = strings.TrimSpace(line)
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		key, value, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		values[strings.TrimSpace(key)] = strings.Trim(strings.TrimSpace(value), `"'`)
	}
	return values, nil
}

func loadCLIWorkspace(root string) ([]map[string]any, []cliCollection, []cliSavedRequest, []cliEnvironment, error) {
	return loadCLIWorkspaceWithSecrets(root, map[string]string{})
}

func loadCLIWorkspaceWithSecrets(root string, secrets map[string]string) ([]map[string]any, []cliCollection, []cliSavedRequest, []cliEnvironment, error) {
	return loadCLIWorkspaceWithTokens(root, secrets, nil)
}

func loadCLIWorkspaceWithTokens(root string, secrets map[string]string, tokens cliOAuth2Tokens) ([]map[string]any, []cliCollection, []cliSavedRequest, []cliEnvironment, error) {
	if !hasYAMLWorkspaceStore(root) {
		return nil, nil, nil, nil, fmt.Errorf("%q is not a Kurlo YAML workspace (no kurlo.yml found)", root)
	}
	workspaces, collectionMaps, requestMaps, environmentMaps, _, diagnostics, err := loadFilesystemWorkspaceStoreWithDiagnostics(root, secrets)
	if err != nil {
		return nil, nil, nil, nil, err
	}
	if len(diagnostics) > 0 {
		return nil, nil, nil, nil, workspaceDiagnosticsError(diagnostics)
	}
	collections, err := decodeMaps[cliCollection](collectionMaps)
	if err != nil {
		return nil, nil, nil, nil, err
	}
	requests, err := decodeMaps[cliSavedRequest](requestMaps)
	if err != nil {
		return nil, nil, nil, nil, err
	}
	environments, err := decodeMaps[cliEnvironment](environmentMaps)
	if err != nil {
		return nil, nil, nil, nil, err
	}
	attachWorkspaceSpecs(workspaces, collections, requests)
	if err := attachOAuth2Profiles(workspaces, collections, tokens); err != nil {
		return nil, nil, nil, nil, err
	}
	return workspaces, collections, requests, flattenCLIEnvironments(environments), nil
}

func exportScopes(opts cliOptions, sm *state.Manager) error {
	if opts.exportEnvironment != "" {
		if err := writeVariableExport(opts.exportEnvironment, opts.env, opts.linked.withoutFetched(sm.GetEnvironment())); err != nil {
			return fmt.Errorf("export environment: %w", err)
		}
	}
	if opts.exportGlobals != "" {
		if err := writeVariableExport(opts.exportGlobals, "Globals", opts.linked.masked(sm.GetVariables())); err != nil {
			return fmt.Errorf("export globals: %w", err)
		}
	}
	return nil
}

func writeVariableExport(path, name string, values map[string]string) error {
	type exportValue struct {
		Key     string `json:"key"`
		Value   string `json:"value"`
		Enabled bool   `json:"enabled"`
	}
	keys := make([]string, 0, len(values))
	for key := range values {
		keys = append(keys, key)
	}
	sort.Strings(keys)
	rows := make([]exportValue, 0, len(keys))
	for _, key := range keys {
		rows = append(rows, exportValue{Key: key, Value: values[key], Enabled: true})
	}
	doc := map[string]any{"name": name, "values": rows}
	data, err := json.MarshalIndent(doc, "", "  ")
	if err != nil {
		return err
	}
	return replaceFileAtomicMode(path, append(data, '\n'), 0o600)
}

func runReporters(opts cliOptions, results []cliRunResult, elapsed time.Duration) error {
	for _, name := range opts.reporters {
		switch name {
		case "cli", "pretty":
			reportPretty(opts.stdout, results, elapsed)
		case "json":
			if err := writeOrPrint(opts.stdout, opts.reporterJSONExport, func(w io.Writer) { reportJSON(w, results, elapsed) }); err != nil {
				return err
			}
		case "junit":
			if err := writeOrPrint(opts.stdout, opts.reporterJUnitExport, func(w io.Writer) { reportJUnit(w, results, elapsed) }); err != nil {
				return err
			}
		}
	}
	return nil
}

func writeOrPrint(stdout io.Writer, path string, render func(io.Writer)) error {
	if path == "" {
		render(stdout)
		return nil
	}
	file, err := os.Create(path)
	if err != nil {
		return err
	}
	defer file.Close()
	render(file)
	return nil
}

type cliSummary struct {
	requests    int
	passed      int
	failed      int
	assertions  int
	assertPass  int
	totalDataKB float64
	avgMs       float64
}

func summarize(results []cliRunResult) cliSummary {
	var s cliSummary
	var totalMs int64
	var counted int
	for _, r := range results {
		if r.Skipped {
			continue
		}
		s.requests++
		counted++
		totalMs += r.DurationMs
		s.assertions += r.TestsTotal
		s.assertPass += r.TestsPassed
		s.totalDataKB += float64(r.Size) / 1024
		if r.failed() {
			s.failed++
		} else {
			s.passed++
		}
	}
	if counted > 0 {
		s.avgMs = float64(totalMs) / float64(counted)
	}
	return s
}

func (r cliRunResult) title() string {
	switch r.Method {
	case "KAFKA", "NATS", "AMQP":
		return fmt.Sprintf("%s %s", map[string]string{"KAFKA": "Kafka", "NATS": "NATS", "AMQP": "RabbitMQ"}[r.Method], r.Name)
	}
	return fmt.Sprintf("%s %s", r.Method, r.URL)
}

func printVerbose(w io.Writer, r cliRunResult) {
	fmt.Fprintf(w, "→ %s\n", r.title())
	if r.Error != "" {
		fmt.Fprintf(w, "  ✗ %s\n", r.Error)
	}
	if r.Error == "" || r.StatusCode != 0 {
		ct := r.ContentType
		if ct == "" {
			ct = "—"
		}
		fmt.Fprintf(w, "  ← %d  %dms  %s  %s\n", r.StatusCode, r.DurationMs, humanSize(r.Size), ct)
	}
	for _, line := range r.Logs {
		fmt.Fprintf(w, "  log: %s\n", line)
	}
}

func reportPretty(w io.Writer, results []cliRunResult, elapsed time.Duration) {
	for _, r := range results {
		mark := "✓"
		if r.failed() {
			mark = "✗"
		}
		suffix := ""
		if r.TestsTotal > 0 {
			suffix = fmt.Sprintf("  [%d/%d tests]", r.TestsPassed, r.TestsTotal)
		}
		fmt.Fprintf(w, "%s %s → %d  %dms%s\n", mark, r.title(), r.StatusCode, r.DurationMs, suffix)
		if r.Error != "" {
			fmt.Fprintf(w, "    error: %s\n", r.Error)
		}
		for _, test := range r.Tests {
			if !test.Passed {
				fmt.Fprintf(w, "    ✗ %s%s\n", test.Name, testDetail(test.Error))
			}
		}
	}

	s := summarize(results)
	fmt.Fprintf(w, "\n%d requests, %d passed, %d failed · %d/%d assertions · avg %.0fms · %s received · %s\n",
		s.requests, s.passed, s.failed, s.assertPass, s.assertions,
		s.avgMs, humanSizeKB(s.totalDataKB), elapsed.Round(time.Millisecond))

	if s.failed > 0 {
		fmt.Fprintln(w, "\nFailures:")
		index := 1
		for _, r := range results {
			if !r.failed() {
				continue
			}
			reason := r.Error
			if reason == "" {
				var names []string
				for _, test := range r.Tests {
					if !test.Passed {
						names = append(names, test.Name+testDetail(test.Error))
					}
				}
				reason = strings.Join(names, "; ")
			}
			iter := ""
			if r.Iteration > 1 {
				iter = fmt.Sprintf(" (iteration %d)", r.Iteration)
			}
			fmt.Fprintf(w, "  %d. %s%s\n     %s\n", index, r.title(), iter, reason)
			index++
		}
	}
}

func testDetail(err string) string {
	if err == "" {
		return ""
	}
	return " — " + err
}

func humanSize(bytes int64) string {
	return humanSizeKB(float64(bytes) / 1024)
}

func humanSizeKB(kb float64) string {
	if kb >= 1024 {
		return fmt.Sprintf("%.1f MB", kb/1024)
	}
	if kb >= 1 {
		return fmt.Sprintf("%.1f KB", kb)
	}
	return fmt.Sprintf("%.0f B", kb*1024)
}

func reportJSON(w io.Writer, results []cliRunResult, elapsed time.Duration) {
	s := summarize(results)
	payload := map[string]any{
		"summary": map[string]any{
			"requests":       s.requests,
			"passed":         s.passed,
			"failed":         s.failed,
			"assertions":     s.assertions,
			"assertionsPass": s.assertPass,
			"avgResponseMs":  s.avgMs,
			"dataReceivedKB": s.totalDataKB,
			"durationMs":     elapsed.Milliseconds(),
			"ok":             s.failed == 0,
		},
		"results": results,
	}
	enc := json.NewEncoder(w)
	enc.SetIndent("", "  ")
	_ = enc.Encode(payload)
}

type junitTestCase struct {
	XMLName   xml.Name `xml:"testcase"`
	Name      string   `xml:"name,attr"`
	ClassName string   `xml:"classname,attr"`
	Time      string   `xml:"time,attr"`
	Failure   *struct {
		Message string `xml:"message,attr"`
		Text    string `xml:",chardata"`
	} `xml:"failure,omitempty"`
}

type junitSuite struct {
	XMLName   xml.Name        `xml:"testsuite"`
	Name      string          `xml:"name,attr"`
	Tests     int             `xml:"tests,attr"`
	Failures  int             `xml:"failures,attr"`
	Time      string          `xml:"time,attr"`
	TestCases []junitTestCase `xml:"testcase"`
}

func reportJUnit(w io.Writer, results []cliRunResult, elapsed time.Duration) {
	suite := junitSuite{Name: "kurlo", Time: fmt.Sprintf("%.3f", elapsed.Seconds())}
	for _, r := range results {
		if r.Skipped {
			continue
		}
		suite.Tests++
		tc := junitTestCase{
			Name:      r.title(),
			ClassName: r.Name,
			Time:      fmt.Sprintf("%.3f", float64(r.DurationMs)/1000),
		}
		if r.failed() {
			suite.Failures++
			message := r.Error
			if message == "" {
				var failedTests []string
				for _, test := range r.Tests {
					if !test.Passed {
						failedTests = append(failedTests, test.Name+testDetail(test.Error))
					}
				}
				message = strings.Join(failedTests, "; ")
			}
			tc.Failure = &struct {
				Message string `xml:"message,attr"`
				Text    string `xml:",chardata"`
			}{Message: message, Text: message}
		}
		suite.TestCases = append(suite.TestCases, tc)
	}
	fmt.Fprintln(w, xml.Header+`<testsuites>`)
	enc := xml.NewEncoder(w)
	enc.Indent("  ", "  ")
	_ = enc.Encode(suite)
	fmt.Fprint(w, "\n</testsuites>\n")
}
