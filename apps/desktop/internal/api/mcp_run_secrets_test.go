package api

import (
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/api/state"
)

func TestMCPRunCollectionKeepsSecretListBounded(t *testing.T) {
	const rowCount = 50
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = io.WriteString(w, "{}")
	}))
	defer server.Close()
	root := writeYAMLWorkspace(t, server.URL)
	if err := os.WriteFile(filepath.Join(root, "rows.csv"), []byte("apiVersion\n"+strings.Repeat("v1\n", rowCount)), 0600); err != nil {
		t.Fatal(err)
	}
	s := newMCPServer(mcpServerOptions{workspace: root, env: "Local"}, io.Discard)
	report := callExecutionTool(t, s, t.Context(), "run_collection", map[string]any{"collection": "Smoke", "dataFile": "rows.csv"})
	if results := report["results"].([]any); len(results) < rowCount {
		t.Fatalf("ran %d requests, want at least %d", len(results), rowCount)
	}
}

func TestMCPRunSecretsAreNotRepeated(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(http.ResponseWriter, *http.Request) {}))
	defer server.Close()
	s := newMCPServer(mcpServerOptions{workspace: writeYAMLWorkspace(t, server.URL), env: "Local"}, io.Discard)
	run := &mcpRunContext{sm: state.New()}
	for i := range 12 {
		req := cliSavedRequest{ID: "r", Name: "r", Method: "GET", URL: server.URL, Auth: cliAuth{Type: "bearer", BearerToken: fmt.Sprintf("token-%d", i%3)}}
		if result, _ := s.execute(t.Context(), run, req); result.Error != "" {
			t.Fatal(result.Error)
		}
	}
	counts := map[string]int{}
	for _, value := range run.secrets {
		counts[value]++
		if value == "" || counts[value] > 1 {
			t.Fatalf("secret list holds an empty or repeated value: %q", run.secrets)
		}
	}
	for i := range 3 {
		if counts[fmt.Sprintf("token-%d", i)] != 1 {
			t.Errorf("token-%d is not masked: %q", i, run.secrets)
		}
	}
}
