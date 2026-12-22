package api

import (
	"context"

	"github.com/stormhop/kurlo/apps/desktop/internal/api/state"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func runAmqpRequest(ctx context.Context, req model.HttpRequest, sm *state.Manager, before model.ScriptResult, delta *environmentDelta) (model.HttpResponse, model.ScriptResult) {
	if req.Amqp.Mode != "consume" || req.Amqp.OnMessage == "" {
		return executeAmqp(ctx, req, nil), model.ScriptResult{}
	}
	hook := newMessageHook(ctx, req, req.Amqp.OnMessage, sm, before)
	resp := executeAmqp(ctx, req, func(message amqpMessage) { hook.run(message) })
	delta.merge(hook.scope.commit(sm))
	return resp, hook.result
}
