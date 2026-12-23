package api

import (
	"context"
	"errors"
	"testing"
	"time"
)

func TestBrokerReaderPanicEndsTheRequest(t *testing.T) {
	t.Parallel()
	ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	incoming := make(chan int, 1)
	incoming <- 1
	items := make(chan brokerItem[int])
	go bufferItems(ctx, incoming, items, func(int) (brokerItem[int], int) { panic("broken message") }, errAmqpSlow, errAmqpStopped)
	_, err := collectMessages(ctx, items, brokerStop{limit: 1, reason: "records"}, &brokerCollector[int]{})
	if !errors.Is(err, errBrokerReader) {
		t.Fatalf("error = %v, want %v", err, errBrokerReader)
	}
}
