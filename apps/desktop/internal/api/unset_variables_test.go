package api

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/api/state"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func TestSendWarnsAboutVariablesWithoutValues(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { _, _ = w.Write([]byte(`{}`)) }))
	defer server.Close()
	base := func() model.HttpRequest {
		return model.HttpRequest{Method: "POST", URL: server.URL, ProxyMode: "off", ResolveTemplates: true, BodyType: "json", Body: `{"id":"1"}`, TemplateValues: map[string]string{"set": "ok", "blank": "", "nested": "{{blank}}"}}
	}
	for name, test := range map[string]struct {
		change func(*model.HttpRequest)
		want   []string
	}{
		"all set":         {func(r *model.HttpRequest) { r.Body = `{"id":"{{set}}","at":"{{$timestamp}}"}` }, nil},
		"missing in body": {func(r *model.HttpRequest) { r.Body = `{"id":"{{userId}}"}` }, []string{"{{userId}} has no value"}},
		"several": {func(r *model.HttpRequest) {
			r.Body = `{{userId}}`
			r.Headers = []model.KeyValue{{Key: "X-Team", Value: "{{team}}", Enabled: true}, {Key: "X-Off", Value: "{{off}}"}}
		}, []string{"{{team}} and {{userId}} have no value"}},
		"empty": {func(r *model.HttpRequest) { r.Auth = model.AuthConfig{Type: "bearer", Token: "x{{nested}}"} }, []string{"{{blank}} is empty"}},
		"set by the script": {func(r *model.HttpRequest) {
			r.Body = `{{late}}{{blank}}`
			r.PreRequestScript = `pm.environment.set("late", "1"); pm.environment.set("blank", "2")`
		}, nil},
		"unused body":         {func(r *model.HttpRequest) { r.BodyType = "none"; r.Body = "{{unused}}" }, nil},
		"not a variable name": {func(r *model.HttpRequest) { r.Body = `{{#each items}}{{/each}}` }, nil},
	} {
		t.Run(name, func(t *testing.T) {
			req := base()
			test.change(&req)
			resp := sendRequest(t.Context(), req, state.New(), newCookieJarRegistry(), newPreflightCache())
			if resp.StatusCode != 200 || len(resp.Warnings) != len(test.want) {
				t.Fatalf("status %d, error %q, warnings %q", resp.StatusCode, resp.Error, resp.Warnings)
			}
			for index, want := range test.want {
				if !strings.HasPrefix(resp.Warnings[index], want) {
					t.Errorf("warning = %q, want %q", resp.Warnings[index], want)
				}
			}
		})
	}
}
