package api

import (
	"net"
	"strings"
	"testing"
	"time"

	"github.com/stormhop/kurlo/apps/desktop/internal/api/state"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func TestGrpcReportsARefusedConnectionAtOnce(t *testing.T) {
	listener, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatal(err)
	}
	target := listener.Addr().String()
	_ = listener.Close()

	for _, useTLS := range []bool{false, true} {
		start := time.Now()
		resp := sendGrpcRequest(t.Context(), model.GrpcRequest{
			Target: target, FullMethod: "grpc.testing.TestService/EmptyCall", Message: "{}", UseReflection: true, UseTLS: useTLS, TimeoutMs: 20000,
		}, state.New(), nil)
		if elapsed := time.Since(start); elapsed > 5*time.Second {
			t.Fatalf("tls=%v: waited %s for a closed port", useTLS, elapsed)
		}
		if resp.GrpcCode != "Unavailable" || !strings.Contains(resp.Error, "failed to connect to "+target) {
			t.Fatalf("tls=%v: code=%q error=%q", useTLS, resp.GrpcCode, resp.Error)
		}
	}
}
