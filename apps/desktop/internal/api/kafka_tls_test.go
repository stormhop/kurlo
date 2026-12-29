package api

import (
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync/atomic"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
	"github.com/stormhop/kurlo/apps/desktop/internal/netcfg"
	"github.com/twmb/franz-go/pkg/kgo"
)

func TestKafkaBrokerConnectionsFollowGlobalTLSVerification(t *testing.T) {
	resetNetworkForTest(t)
	server := httptest.NewTLSServer(http.NotFoundHandler())
	defer server.Close()
	dial := kafkaTLSDialer(true, nil)
	address := server.Listener.Addr().String()

	netcfg.SetSkipTLSVerification(true)
	conn, err := dial(t.Context(), "tcp", address)
	if err != nil {
		t.Fatalf("expected the broker connection to skip verification: %v", err)
	}
	_ = conn.Close()

	netcfg.SetSkipTLSVerification(false)
	if conn, err := dial(t.Context(), "tcp", address); err == nil || !strings.Contains(err.Error(), "certificate") {
		if err == nil {
			_ = conn.Close()
		}
		t.Fatalf("expected a certificate error on the next broker connection, got %v", err)
	}
}

func TestRunningKafkaConsumeFollowsGlobalTLSVerificationInTheRegistry(t *testing.T) {
	resetNetworkForTest(t)
	var requests atomic.Int32
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		requests.Add(1)
		if !strings.HasPrefix(r.URL.Path, "/schemas/ids/") || strings.HasSuffix(r.URL.Path, "/versions") {
			http.NotFound(w, r)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = fmt.Fprint(w, `{"schema":"\"string\""}`)
	}))
	defer server.Close()

	netcfg.SetSkipTLSVerification(true)
	decoder, err := newKafkaDecoder(model.HttpRequest{
		EnableSSLVerification: true,
		SchemaRegistry:        &model.SchemaRegistry{URL: server.URL, Auth: "basic", User: "reader", Password: "registry-password"},
	})
	if err != nil {
		t.Fatal(err)
	}
	decode := func(id int) error {
		_, _, err := decoder.part(t.Context(), &kgo.Record{Topic: "orders", Value: framed(t, id, 4, 'h', 'i')}, false)
		return err
	}
	if err := decode(1); err != nil {
		t.Fatalf("expected the registry to skip verification: %v", err)
	}
	started := decoder.registry

	netcfg.SetSkipTLSVerification(false)
	before := requests.Load()
	for _, id := range []int{1, 2} {
		if err := decode(id); err == nil || !strings.Contains(err.Error(), "certificate") {
			t.Fatalf("schema %d: expected a certificate error after verification is back on, got %v", id, err)
		}
	}
	if _, err := started.Subjects(t.Context()); err == nil || !strings.Contains(err.Error(), "certificate") {
		t.Fatalf("expected a registry call already in progress to verify again, got %v", err)
	}
	if requests.Load() != before {
		t.Fatal("the registry received a request without certificate verification")
	}

	netcfg.SetSkipTLSVerification(true)
	if err := decode(2); err != nil {
		t.Fatalf("expected the registry to skip verification again without a wait: %v", err)
	}
}
