package api

import (
	"net/http"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func TestMockServerRefusesAForeignHostName(t *testing.T) {
	_, base, _ := startTestMock(t, model.MockServerConfig{Routes: []model.MockRoute{mockRoute("GET", "/pets", 200, "list")}})
	for host, want := range map[string]int{
		"rebind.evil.com:3100": 403, "evil.com": 403, "evil.com.": 403,
		"localhost:3100": 200, "app.localhost": 200, "127.0.0.1:3100": 200, "[::1]:3100": 200, "host.docker.internal:3100": 200, "api.test": 200, "mock": 200,
	} {
		req, _ := http.NewRequest(http.MethodGet, base+"/pets", nil)
		req.Host = host
		resp, err := http.DefaultClient.Do(req)
		if err != nil {
			t.Fatal(err)
		}
		resp.Body.Close()
		if resp.StatusCode != want {
			t.Errorf("Host %s = %d, want %d", host, resp.StatusCode, want)
		}
	}
}
