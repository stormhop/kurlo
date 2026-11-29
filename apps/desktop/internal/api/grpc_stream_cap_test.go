package api

import (
	"testing"
	"time"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func TestLongGrpcStreamKeepsOnlyTheLatestMessages(t *testing.T) {
	resp := model.GrpcResponse{}
	handler := &grpcInvokeHandler{requestID: "req", startedAt: time.Now(), response: &resp}
	total := 5*grpcKeptMessages + 7
	for range total {
		handler.appendMessage(model.GrpcMessage{Direction: "incoming", Body: "{}", Size: 2}, true)
		if len(resp.Messages) >= 2*grpcKeptMessages {
			t.Fatalf("kept %d messages while streaming", len(resp.Messages))
		}
	}
	kept := keepLatestGrpcMessages(resp.Messages, grpcKeptMessages)
	if len(kept) != grpcKeptMessages || kept[len(kept)-1].Index != total || kept[0].Index != total-grpcKeptMessages+1 {
		t.Fatalf("kept %d messages, first #%d, last #%d", len(kept), kept[0].Index, kept[len(kept)-1].Index)
	}
	if resp.Size != int64(2*total) {
		t.Fatalf("size = %d, want every received byte counted", resp.Size)
	}
}

func TestGrpcMessagesReachTheUIInBatchesBeforeTrailers(t *testing.T) {
	resp := model.GrpcResponse{}
	var names []string
	var indexes []int
	handler := &grpcInvokeHandler{requestID: "req", startedAt: time.Now(), response: &resp, emit: func(name string, payload any) {
		names = append(names, name)
		switch event := payload.(type) {
		case model.GrpcMessageEvent:
			indexes = append(indexes, event.Message.Index)
		case model.GrpcMessagesEvent:
			for _, message := range event.Messages {
				indexes = append(indexes, message.Index)
			}
		}
	}}
	total := 2*grpcMessageBatchSize + 50
	for range total {
		handler.emitMessage(handler.appendMessage(model.GrpcMessage{Direction: "incoming", Body: "{}", Size: 2}, true))
	}
	handler.emitEvent("grpc:trailers", model.GrpcTrailersEvent{RequestID: "req"})
	if len(indexes) != total {
		t.Fatalf("delivered %d messages, want %d", len(indexes), total)
	}
	for i, index := range indexes {
		if index != i+1 {
			t.Fatalf("message %d arrived as #%d", i+1, index)
		}
	}
	if len(names) != 4 || names[len(names)-1] != "grpc:trailers" {
		t.Fatalf("events = %v, want three batches and then the trailers", names)
	}
}
