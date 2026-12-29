package api

import (
	"bytes"
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

type redirectArrival struct {
	method      string
	contentType string
	encoding    string
	auth        string
	body        string
}

func redirectBodyServer(t *testing.T) (*httptest.Server, *redirectArrival) {
	t.Helper()
	arrival := &redirectArrival{}
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		hops := strings.Split(strings.Trim(r.URL.Path, "/"), "/")
		if status, err := strconv.Atoi(hops[0]); err == nil {
			http.Redirect(w, r, "/"+strings.Join(append(hops[1:], "end"), "/"), status)
			return
		}
		body, _ := io.ReadAll(r.Body)
		*arrival = redirectArrival{r.Method, r.Header.Get("Content-Type"), r.Header.Get("Content-Encoding"), r.Header.Get("Authorization"), string(body)}
	}))
	t.Cleanup(server.Close)
	return server, arrival
}

func redirectBodyRequest(url string) model.HttpRequest {
	return model.HttpRequest{Method: http.MethodPost, URL: url, BodyType: "json", Body: `{"a":1}`, FollowRedirects: true, FollowOriginalMethod: true, MaxRedirects: 10, TimeoutMs: 5000}
}

func TestFollowOriginalMethodKeepsBodyHeaders(t *testing.T) {
	t.Parallel()
	for _, path := range []string{"/301", "/302", "/303", "/307", "/308", "/301/302", "/301/307", "/308/301"} {
		t.Run(path, func(t *testing.T) {
			server, arrival := redirectBodyServer(t)
			resp := NewApp().SendRequest(redirectBodyRequest(server.URL + path))
			if resp.Error != "" {
				t.Fatal(resp.Error)
			}
			if arrival.method != http.MethodPost || arrival.contentType != "application/json" || arrival.body != `{"a":1}` {
				t.Fatalf("redirect changed the request: %+v", *arrival)
			}
		})
	}
}

func TestFollowOriginalMethodKeepsContentEncodingOfCompressedBody(t *testing.T) {
	t.Parallel()
	server, arrival := redirectBodyServer(t)
	request := redirectBodyRequest(server.URL + "/301")
	request.CompressRequestBody = true
	if resp := NewApp().SendRequest(request); resp.Error != "" {
		t.Fatal(resp.Error)
	}
	if arrival.encoding != "gzip" {
		t.Fatalf("a compressed body arrived with Content-Encoding %q", arrival.encoding)
	}
	reader, err := gzip.NewReader(bytes.NewReader([]byte(arrival.body)))
	if err != nil {
		t.Fatal(err)
	}
	if body, _ := io.ReadAll(reader); string(body) != `{"a":1}` {
		t.Fatalf("unexpected body %q", body)
	}
}

func TestRedirectToGetStillDropsBodyHeaders(t *testing.T) {
	t.Parallel()
	for _, status := range []string{"301", "302", "303"} {
		server, arrival := redirectBodyServer(t)
		request := redirectBodyRequest(server.URL + "/" + status)
		request.FollowOriginalMethod = false
		if resp := NewApp().SendRequest(request); resp.Error != "" {
			t.Fatal(resp.Error)
		}
		if arrival.method != http.MethodGet || arrival.contentType != "" || arrival.body != "" {
			t.Fatalf("%s must switch to a plain GET, got %+v", status, *arrival)
		}
	}
}

func TestBrowserRedirectKeepsBodyHeadersOfPut(t *testing.T) {
	t.Parallel()
	server, arrival := redirectBodyServer(t)
	request := redirectBodyRequest(server.URL + "/301")
	request.Method = http.MethodPut
	request.FollowOriginalMethod = false
	request.BrowserEmulation = true
	if resp := NewApp().SendRequest(request); resp.Error != "" {
		t.Fatal(resp.Error)
	}
	if arrival.method != http.MethodPut || arrival.contentType != "application/json" || arrival.body != `{"a":1}` {
		t.Fatalf("redirect changed the PUT: %+v", *arrival)
	}
}

func TestFollowOriginalMethodStillDropsAuthorizationForAnotherHost(t *testing.T) {
	t.Parallel()
	target, arrival := redirectBodyServer(t)
	source := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Redirect(w, r, strings.Replace(target.URL, "127.0.0.1", "localhost", 1)+"/end", http.StatusMovedPermanently)
	}))
	defer source.Close()
	request := redirectBodyRequest(source.URL)
	request.Auth = model.AuthConfig{Type: "bearer", Token: "secret"}
	if resp := NewApp().SendRequest(request); resp.Error != "" {
		t.Fatal(resp.Error)
	}
	if arrival.auth != "" || arrival.contentType != "application/json" {
		t.Fatalf("unexpected headers after a cross-host redirect: %+v", *arrival)
	}
}
