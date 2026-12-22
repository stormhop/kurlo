package api

import (
	"compress/gzip"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func TestHostOverridesParse(t *testing.T) {
	got, err := parseHostOverrides("api.test=10.0.0.5, api.test:443=127.0.0.1:8443\nv6.test=::1;other.test=[::1]:81")
	if err != nil {
		t.Fatal(err)
	}
	want := []hostOverride{{"api.test", "", "10.0.0.5", ""}, {"api.test", "443", "127.0.0.1", "8443"}, {"v6.test", "", "::1", ""}, {"other.test", "", "::1", "81"}}
	if len(got) != len(want) {
		t.Fatalf("got %+v", got)
	}
	for i := range want {
		if got[i] != want[i] {
			t.Errorf("entry %d = %+v, want %+v", i, got[i], want[i])
		}
	}
	for _, bad := range []string{"api.test", "=10.0.0.1", "api.test=", "api.test=10.0.0.1:99999", "https://api.test=1.1.1.1", "{{host}}=1.1.1.1"} {
		if _, err := parseHostOverrides(bad); err == nil {
			t.Errorf("%q was accepted", bad)
		}
	}
}

func TestRequestConnectsToTheOverriddenAddressAndKeepsTheHost(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) { _, _ = io.WriteString(w, r.Host) }))
	defer server.Close()
	address := strings.TrimPrefix(server.URL, "http://")
	req := model.HttpRequest{Method: "GET", URL: "http://api.nowhere.invalid/x", ProxyMode: "off", HostOverrides: "api.nowhere.invalid=" + address}
	resp := doRequestWithBodySink(t.Context(), req, nil, nil, nil)
	if resp.Error != "" || resp.Body != "api.nowhere.invalid" {
		t.Fatalf("resp = %q, %q", resp.Body, resp.Error)
	}
	proxied := req
	proxied.ProxyMode, proxied.ProxyURL = "on", server.URL
	if resp := doRequestWithBodySink(t.Context(), proxied, nil, nil, nil); len(resp.Warnings) != 1 || !strings.Contains(resp.Warnings[0], "proxy") {
		t.Fatalf("warnings = %v", resp.Warnings)
	}
	req.HostOverrides = ""
	if resp := doRequestWithBodySink(t.Context(), req, nil, nil, nil); resp.Error == "" {
		t.Fatal("the override outlived its request")
	}
	req.HostOverrides = "broken"
	if resp := doRequestWithBodySink(t.Context(), req, nil, nil, nil); !strings.Contains(resp.Error, "host override") {
		t.Fatalf("error = %q", resp.Error)
	}
}

func TestCompressedRequestBodies(t *testing.T) {
	var encoding, contentType, body string
	var length int64
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		encoding, contentType, length = r.Header.Get("Content-Encoding"), r.Header.Get("Content-Type"), r.ContentLength
		raw := io.Reader(r.Body)
		if encoding == "gzip" {
			reader, err := gzip.NewReader(r.Body)
			if err != nil {
				t.Error(err)
				return
			}
			raw = reader
		}
		data, _ := io.ReadAll(raw)
		body = string(data)
	}))
	defer server.Close()
	file := filepath.Join(t.TempDir(), "payload.txt")
	if err := os.WriteFile(file, []byte(strings.Repeat("file ", 500)), 0o600); err != nil {
		t.Fatal(err)
	}
	temp := t.TempDir()
	t.Setenv("TMPDIR", temp)
	t.Setenv("TMP", temp)
	t.Setenv("TEMP", temp)

	base := model.HttpRequest{Method: "POST", URL: server.URL, ProxyMode: "off", CompressRequestBody: true}
	tests := []struct {
		name string
		edit func(*model.HttpRequest)
		want string
		gzip bool
	}{
		{"json", func(r *model.HttpRequest) { r.BodyType, r.Body = "json", `{"a":1}` }, `{"a":1}`, true},
		{"file", func(r *model.HttpRequest) { r.BodyType, r.BodyFilePath = "binary", file }, strings.Repeat("file ", 500), true},
		{"form", func(r *model.HttpRequest) {
			r.BodyType, r.FormData = "form", []model.KeyValue{{Key: "doc", Value: file, IsFile: true, Enabled: true}}
		}, "file file", true},
		{"own encoding", func(r *model.HttpRequest) {
			r.BodyType, r.Body, r.Headers = "text", "plain", []model.KeyValue{{Key: "content-encoding", Value: "identity", Enabled: true}}
		}, "plain", false},
		{"no body", func(r *model.HttpRequest) { r.Method = "GET" }, "", false},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
			req := base
			tc.edit(&req)
			resp := doRequestWithBodySink(t.Context(), req, nil, nil, nil)
			if resp.Error != "" || !strings.Contains(body, tc.want) {
				t.Fatalf("body = %.80q, error = %q", body, resp.Error)
			}
			if (encoding == "gzip") != tc.gzip {
				t.Fatalf("Content-Encoding = %q", encoding)
			}
			if tc.gzip && (length <= 0 || contentType == "") {
				t.Fatalf("length = %d, type = %q", length, contentType)
			}
		})
	}
	if left, _ := os.ReadDir(temp); len(left) != 0 {
		t.Fatalf("temporary files left: %v", left)
	}
}
