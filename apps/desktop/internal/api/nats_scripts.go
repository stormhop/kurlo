package api

import (
	"context"
	"encoding/json"

	"github.com/stormhop/kurlo/apps/desktop/internal/api/state"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
	"github.com/stormhop/kurlo/apps/desktop/internal/script"
)

func runNatsRequest(ctx context.Context, req model.HttpRequest, sm *state.Manager, before model.ScriptResult, delta *environmentDelta) (model.HttpResponse, model.ScriptResult) {
	req, err := withNatsSpecFiles(ctx, req)
	if err != nil {
		return model.HttpResponse{Error: err.Error()}, model.ScriptResult{}
	}
	if req.Nats.Mode != "subscribe" || req.Nats.OnMessage == "" {
		return executeNats(ctx, req, nil), model.ScriptResult{}
	}
	hook := newMessageHook(ctx, req, req.Nats.OnMessage, sm, before)
	resp := executeNats(ctx, req, func(message natsMessage) { hook.run(message) })
	delta.merge(hook.scope.commit(sm))
	return resp, hook.result
}

type messageHook struct {
	source string
	req    model.HttpRequest
	scope  *scriptStateScope
	result model.ScriptResult
}

func newMessageHook(ctx context.Context, req model.HttpRequest, source string, sm *state.Manager, before model.ScriptResult) *messageHook {
	scope := beginScriptScope(sm, collectionVariablesAfter(req.CollectionVariables, before), req.RequestVariables)
	populateScriptRequestContext(scope.ctx, req)
	scope.ctx.Cancelled = ctx.Done()
	scope.ctx.Send = newScriptSender(ctx, req.AllowSendRequest, req)
	return &messageHook{source: source, req: req, scope: scope}
}

func (h *messageHook) run(message any) {
	h.scope.ctx.Tests, h.scope.ctx.Logs = nil, nil
	encoded, _ := json.Marshal(message)
	h.scope.ctx.BrokerMessage = string(encoded)
	result := redactRequestScriptResult(script.RunTests(h.source, h.scope.ctx), h.req.Auth, h.req.SecretEnvironmentValues)
	h.result.Tests = append(h.result.Tests, result.Tests...)
	h.result.Logs = append(h.result.Logs, result.Logs...)
	if result.Error != "" && h.result.Error == "" {
		h.result.Error = result.Error
	}
	h.result.CollectionVariables, h.result.CollectionVariablesRemoved = mergeCollectionVariableResults(h.result, result)
}
