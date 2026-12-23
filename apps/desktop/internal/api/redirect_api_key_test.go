package api

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/api/state"
	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func credentialsAfterRedirect(t *testing.T, auth model.AuthConfig, crossHost, tlsSource, follow bool) (http.Header, string) {
	t.Helper()
	var headers http.Header
	target := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		headers = r.Header.Clone()
	}))
	defer target.Close()
	targetURL := target.URL
	if crossHost {
		targetURL = strings.Replace(targetURL, "127.0.0.1", "localhost", 1)
	}
	source := redirectingServer(tlsSource)(targetURL)
	defer source.Close()
	req := traceTestRequest(source.URL + "/start?plain=1")
	req.EnableSSLVerification = false
	req.Auth = auth
	req.FollowAuthorizationHeader = follow
	if resp := sendRequest(t.Context(), req, state.New(), newCookieJarRegistry(), newPreflightCache()); resp.Error != "" {
		t.Fatal(resp.Error)
	}
	if headers == nil {
		t.Fatal("the redirect was not followed")
	}
	return headers, headers.Get("Referer")
}

func TestRedirectAPIKeyHeaderFollowsAuthorizationPolicy(t *testing.T) {
	t.Parallel()
	auth := model.AuthConfig{Type: "apikey", KeyName: "X-API-Key", KeyValue: "SECRET", KeyIn: "header"}
	for _, tc := range []struct {
		name                   string
		crossHost, tls, follow bool
		want                   string
	}{
		{name: "same host", want: "SECRET"},
		{name: "another host", crossHost: true},
		{name: "another host allowed", crossHost: true, follow: true, want: "SECRET"},
		{name: "TLS downgrade", tls: true},
		{name: "TLS downgrade with forwarding", tls: true, follow: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			headers, _ := credentialsAfterRedirect(t, auth, tc.crossHost, tc.tls, tc.follow)
			if got := headers.Get("X-API-Key"); got != tc.want {
				t.Fatalf("X-API-Key = %q, want %q", got, tc.want)
			}
		})
	}
}

func TestRedirectDoesNotRestoreAPIKeyAfterAnotherHost(t *testing.T) {
	t.Parallel()
	var hops []string
	var server *httptest.Server
	server = httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hops = append(hops, r.Header.Get("X-API-Key"))
		foreign := strings.Replace(server.URL, "127.0.0.1", "localhost", 1)
		if len(hops) < 3 {
			http.Redirect(w, r, foreign+"/next", http.StatusFound)
		}
	}))
	defer server.Close()
	req := traceTestRequest(server.URL)
	req.Auth = model.AuthConfig{Type: "apikey", KeyName: "X-API-Key", KeyValue: "SECRET", KeyIn: "header"}
	if resp := sendRequest(t.Context(), req, state.New(), newCookieJarRegistry(), newPreflightCache()); resp.Error != "" {
		t.Fatal(resp.Error)
	}
	if got := strings.Join(hops, ","); got != "SECRET,," {
		t.Fatalf("keys per hop = %q", got)
	}
}

func TestRedirectKeepsQueryAPIKeyOutOfForeignReferer(t *testing.T) {
	t.Parallel()
	auth := model.AuthConfig{Type: "apikey", KeyName: "api_key", KeyValue: "SECRET", KeyIn: "query"}
	if _, referer := credentialsAfterRedirect(t, auth, true, false, false); strings.Contains(referer, "SECRET") || !strings.HasSuffix(referer, "/start") {
		t.Fatalf("Referer on another host = %q", referer)
	}
	if _, referer := credentialsAfterRedirect(t, auth, false, false, false); !strings.Contains(referer, "api_key=SECRET") {
		t.Fatalf("Referer on the same host = %q", referer)
	}
}

func TestRedirectDropsAWSSessionTokenOnAnotherHost(t *testing.T) {
	t.Parallel()
	auth := model.AuthConfig{Type: "aws", AWSAccessKey: "AKID", AWSSecretKey: "key", AWSSessionToken: "SECRET", AWSRegion: "eu-west-1", AWSService: "execute-api"}
	headers, _ := credentialsAfterRedirect(t, auth, true, false, false)
	if headers.Get("X-Amz-Security-Token") != "" || headers.Get("Authorization") != "" {
		t.Fatalf("AWS credentials reached another host: %v", headers)
	}
}
