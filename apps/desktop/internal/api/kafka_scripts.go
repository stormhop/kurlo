package api

import (
	"context"

	"github.com/stormhop/kurlo/apps/desktop/internal/api/state"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func runKafkaRequest(ctx context.Context, req model.HttpRequest, sm *state.Manager, before model.ScriptResult, delta *environmentDelta) (model.HttpResponse, model.ScriptResult) {
	req, err := withKafkaSpecFiles(ctx, req)
	if err != nil {
		return model.HttpResponse{Error: err.Error()}, model.ScriptResult{}
	}
	if req.Kafka.Mode != "consume" || req.Kafka.OnMessage == "" {
		return executeKafka(ctx, req, nil), model.ScriptResult{}
	}
	hook := newMessageHook(ctx, req, req.Kafka.OnMessage, sm, before)
	resp := executeKafka(ctx, req, func(record kafkaRecord) { hook.run(record) })
	delta.merge(hook.scope.commit(sm))
	return resp, hook.result
}
