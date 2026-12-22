package api

import (
	"context"
	"errors"
	"fmt"
	"maps"
	"regexp"
	"slices"
	"strings"

	"github.com/stormhop/kurlo/apps/desktop/internal/api/state"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
	"github.com/stormhop/kurlo/apps/desktop/internal/script"
	"github.com/stormhop/kurlo/apps/desktop/internal/util"
)

const maxSavedRequestDepth = 5

type savedRunStateKey struct{}

type savedRunState struct {
	running     []string
	variables   map[string]string
	environment map[string]string
}

type savedRunPrepareKey struct{}

type savedRunPrepare func(*model.HttpRequest) error

func withSavedRunState(ctx context.Context, sm *state.Manager) context.Context {
	if _, ok := ctx.Value(savedRunStateKey{}).(savedRunState); ok {
		return ctx
	}
	variables, environment := sm.Snapshot()
	return context.WithValue(ctx, savedRunStateKey{}, savedRunState{variables: util.CloneMap(variables), environment: util.CloneMap(environment)})
}

func findLinkedRequest(linked []model.LinkedRequest, ref, collectionID string) (model.LinkedRequest, bool) {
	ref = strings.TrimSpace(ref)
	for _, item := range linked {
		if item.ID == ref {
			return item, true
		}
	}
	for _, sameCollection := range []bool{true, false} {
		for _, key := range []func(model.LinkedRequest) string{
			func(item model.LinkedRequest) string { return item.Path },
			func(item model.LinkedRequest) string { return item.Collection + "/" + item.Path },
			func(item model.LinkedRequest) string { return item.Request.Name },
		} {
			for _, item := range linked {
				if (item.Request.CollectionID == collectionID) == sameCollection && strings.EqualFold(key(item), ref) {
					return item, true
				}
			}
		}
	}
	return model.LinkedRequest{}, false
}

func changedVariableKeys(pairs ...[2]map[string]string) []string {
	var keys []string
	for _, pair := range pairs {
		before, after := pair[0], pair[1]
		for key, value := range after {
			if previous, ok := before[key]; !ok || previous != value {
				keys = append(keys, key)
			}
		}
		for key := range before {
			if _, ok := after[key]; !ok {
				keys = append(keys, key)
			}
		}
	}
	return keys
}

func replaceMapContents(target, source map[string]string) {
	clear(target)
	maps.Copy(target, source)
}

func newSavedRequestRunner(parent context.Context, req model.HttpRequest, sc *script.Context, jars *cookieJarRegistry, cache *preflightCache) script.RunSavedFunc {
	if !req.AllowSendRequest {
		return nil
	}
	return func(call script.SavedRun) script.SendResponse {
		run, _ := parent.Value(savedRunStateKey{}).(savedRunState)
		if len(run.running) >= maxSavedRequestDepth {
			return script.SendResponse{Error: fmt.Sprintf("saved requests call each other more than %d levels deep", maxSavedRequestDepth)}
		}
		linked, ok := findLinkedRequest(req.LinkedRequests, call.Name, req.CollectionID)
		if !ok {
			return script.SendResponse{Error: fmt.Sprintf("there is no saved HTTP or GraphQL request called %q in this workspace", call.Name)}
		}
		if slices.Contains(run.running, linked.ID) {
			return script.SendResponse{Error: fmt.Sprintf("%[1]q is already running and its own scripts call it again. If the call is in a collection or folder script, wrap it in if (pm.info.requestName !== %[1]q) { … }", linked.Request.Name)}
		}
		child := linked.Request
		child.LinkedRequests = req.LinkedRequests
		child.ScriptVariables, child.ScriptEnvironment = nil, nil
		child.ResolveTemplates = true
		child.SecretEnvironmentValues = append(append([]string(nil), child.SecretEnvironmentValues...), req.SecretEnvironmentValues...)
		sameCollection := child.CollectionID != "" && child.CollectionID == req.CollectionID
		pairs := [][2]map[string]string{{run.variables, sc.Variables}, {run.environment, sc.Environment}}
		if sameCollection {
			pairs = append(pairs, [2]map[string]string{child.CollectionVariables, sc.CollectionVariables})
			child.CollectionVariables = util.CloneMap(sc.CollectionVariables)
		}
		view := &script.Context{Variables: sc.Variables, Environment: sc.Environment, CollectionVariables: child.CollectionVariables, RequestVariables: child.RequestVariables, IterationData: child.IterationData}
		child.TemplateValues = overlayScriptVariables(child.TemplateValues, view, changedVariableKeys(pairs...))
		if len(call.Variables) > 0 {
			own := make(map[string]string, len(child.RequestVariables)+len(call.Variables))
			maps.Copy(own, child.RequestVariables)
			maps.Copy(own, call.Variables)
			child.RequestVariables = own
			maps.Copy(child.TemplateValues, call.Variables)
		}
		if prepare, ok := parent.Value(savedRunPrepareKey{}).(savedRunPrepare); ok {
			if err := prepare(&child); err != nil {
				return script.SendResponse{Error: err.Error()}
			}
		}

		run.running = append(slices.Clone(run.running), linked.ID)
		ctx := context.WithValue(parent, savedRunStateKey{}, run)
		if !call.Deadline.IsZero() {
			var cancel context.CancelFunc
			ctx, cancel = context.WithDeadline(ctx, call.Deadline)
			defer cancel()
		}
		sm := state.New()
		sm.SetVariables(sc.Variables)
		sm.SetEnvironment(sc.Environment)
		resp := runRequestWithBodySink(ctx, child, sm, jars, cache, nil)
		replaceMapContents(sc.Variables, sm.GetVariables())
		replaceMapContents(sc.Environment, sm.GetEnvironment())
		if sameCollection {
			replaceMapContents(sc.CollectionVariables, collectionVariablesAfter(child.CollectionVariables, model.ScriptResult{CollectionVariables: resp.CollectionVariableUpdates, CollectionVariablesRemoved: resp.CollectionVariablesRemoved}))
		}
		if errors.Is(ctx.Err(), context.DeadlineExceeded) {
			return script.SendResponse{Error: scriptSendTimeoutMessage(call.ScriptTimeout)}
		}
		if resp.Error != "" && resp.StatusCode == 0 {
			return script.SendResponse{Error: resp.Error}
		}
		out := script.SendResponse{StatusCode: resp.StatusCode, Status: resp.Status, Body: resp.Body, DurationMs: resp.Duration, Size: resp.Size, Skipped: resp.Skipped, Headers: make(map[string]string, len(resp.Headers))}
		for _, header := range resp.Headers {
			if _, seen := out.Headers[header.Key]; !seen {
				out.Headers[header.Key] = header.Value
			}
		}
		if len(out.Body) > scriptSendMaxBodyBytes {
			out.Body = out.Body[:scriptSendMaxBodyBytes] + fmt.Sprintf("\n... [response truncated at %d MB]", scriptSendMaxBodyBytes/(1024*1024))
		}
		for _, result := range []model.ScriptResult{resp.PreRequestResult, resp.TestResult} {
			if result.Error != "" {
				out.Notes = append(out.Notes, result.Error)
			}
			for _, test := range result.Tests {
				if !test.Passed {
					out.Notes = append(out.Notes, "test failed: "+test.Name)
				}
			}
		}
		return out
	}
}

var (
	savedRunCall    = regexp.MustCompile(`\brunRequest\s*\(`)
	savedRunLiteral = regexp.MustCompile("^\\s*(?:'((?:[^'\\\\]|\\\\.)*)'|\"((?:[^\"\\\\]|\\\\.)*)\"|`([^`$]*)`)\\s*[,)]")
	savedRunEscape  = regexp.MustCompile(`\\(.)`)
)

func savedRunTargets(source string) (names []string, dynamic bool) {
	for _, at := range savedRunCall.FindAllStringIndex(source, -1) {
		match := savedRunLiteral.FindStringSubmatch(source[at[1]:])
		if match == nil {
			dynamic = true
			continue
		}
		names = append(names, savedRunEscape.ReplaceAllString(match[1]+match[2]+match[3], "$1"))
	}
	return names, dynamic
}

type savedRequestSource struct {
	requests     []cliSavedRequest
	withDefaults func(cliSavedRequest) cliSavedRequest
}

func linkedCLIRequests(req cliSavedRequest, opts cliOptions) []cliSavedRequest {
	names, dynamic := savedRunTargets(req.PreRequestScriptJs + "\n" + req.TestScriptJs)
	if len(names) == 0 && !dynamic || opts.saved == nil {
		return nil
	}
	source := opts.saved()
	candidates := make([]model.LinkedRequest, 0, len(source.requests))
	byID := make(map[string]cliSavedRequest, len(source.requests))
	for _, saved := range source.requests {
		if !cliRunnable(saved) || !callableSavedRequest(saved) {
			continue
		}
		if saved = source.withDefaults(saved); saved.WorkspaceID != req.WorkspaceID {
			continue
		}
		byID[saved.ID] = saved
		candidates = append(candidates, model.LinkedRequest{ID: saved.ID, Collection: saved.Collection, Path: savedRequestPath(saved), Request: model.HttpRequest{Name: saved.Name, CollectionID: saved.CollectionID}})
	}
	var out []cliSavedRequest
	added := map[string]bool{}
	var visit func(caller cliSavedRequest)
	add := func(id string) {
		if added[id] {
			return
		}
		added[id] = true
		child := byID[id]
		out = append(out, child)
		visit(child)
	}
	visit = func(caller cliSavedRequest) {
		names, dynamic := savedRunTargets(caller.PreRequestScriptJs + "\n" + caller.TestScriptJs)
		for _, name := range names {
			if found, ok := findLinkedRequest(candidates, name, caller.CollectionID); ok {
				add(found.ID)
			}
		}
		if dynamic {
			for _, candidate := range candidates {
				if candidate.Request.CollectionID == caller.CollectionID {
					add(candidate.ID)
				}
			}
		}
	}
	visit(req)
	return out
}

func callableSavedRequest(req cliSavedRequest) bool {
	switch strings.ToLower(strings.TrimSpace(req.RequestType)) {
	case "", "http", "graphql":
		return true
	}
	return false
}

func savedRequestPath(req cliSavedRequest) string {
	return strings.Join(append(append([]string(nil), req.FolderPath...), req.Name), "/")
}
