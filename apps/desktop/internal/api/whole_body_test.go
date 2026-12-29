package api

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func TestSendRequestReturnsWholeBodyWhenAsked(t *testing.T) {
	t.Parallel()
	body := strings.Repeat("schema: ы\n", pagedResponseThreshold/10)
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/yaml")
		_, _ = w.Write([]byte(body))
	}))
	defer server.Close()

	app := NewApp()
	request := model.HttpRequest{RequestID: "spec", Method: http.MethodGet, URL: server.URL, TimeoutMs: 10000, WholeBody: true}
	whole := app.SendRequest(request)
	if whole.Error != "" || whole.BodyPaged || whole.Body != body {
		t.Fatalf("expected the whole body, got %d of %d bytes, paged=%v, error=%q", len(whole.Body), len(body), whole.BodyPaged, whole.Error)
	}
	if _, cached := app.pagedTextBodies.get("spec"); cached {
		t.Fatal("a whole body must not take a slot from responses open in tabs")
	}

	request.WholeBody = false
	paged := app.SendRequest(request)
	if !paged.BodyPaged || len(paged.Body) >= len(body) || paged.BodyTotalBytes != int64(len(body)) {
		t.Fatalf("expected a paged body for a regular request, got %d bytes, paged=%v, total=%d", len(paged.Body), paged.BodyPaged, paged.BodyTotalBytes)
	}
}
