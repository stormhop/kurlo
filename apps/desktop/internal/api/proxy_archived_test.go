package api

import (
	"bytes"
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/andybalholm/brotli"
	"github.com/klauspost/compress/zstd"
	"github.com/stormhop/kurlo/apps/desktop/internal/proxycapture"
)

func TestArchivedCompressedResponsesStayReadable(t *testing.T) {
	useTempConfigDir(t, t.TempDir())
	var rows []map[string]string
	seed := uint64(1)
	for i := range 3000 {
		seed = seed*6364136223846793005 + 1442695040888963407
		rows = append(rows, map[string]string{"id": fmt.Sprint(i), "token": fmt.Sprintf("%016x", seed), "name": "customer"})
	}
	rows[5]["name"] = "needle-in-the-body"
	body, err := json.Marshal(rows)
	if err != nil {
		t.Fatal(err)
	}
	for _, coding := range []string{"zstd", "br"} {
		t.Run(coding, func(t *testing.T) {
			var packed bytes.Buffer
			if coding == "zstd" {
				writer, err := zstd.NewWriter(&packed)
				if err != nil {
					t.Fatal(err)
				}
				writer.Write(body)
				writer.Close()
			} else {
				writer := brotli.NewWriter(&packed)
				writer.Write(body)
				writer.Close()
			}
			if packed.Len() < 32<<10 {
				t.Fatalf("the fixture compresses to %d bytes", packed.Len())
			}
			target := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				w.Header().Set("Content-Type", "application/json")
				w.Header().Set("Content-Encoding", coding)
				w.Write(packed.Bytes())
			}))
			defer target.Close()
			app := NewApp()
			status, err := app.capture.Start(proxycapture.Config{}, nil)
			if err != nil {
				t.Fatal(err)
			}
			defer app.capture.Close()
			proxy, _ := url.Parse("http://" + status.Address)
			client := &http.Client{Transport: &http.Transport{Proxy: http.ProxyURL(proxy), DisableCompression: true}}
			resp, err := client.Get(target.URL + "/customers")
			if err != nil {
				t.Fatal(err)
			}
			new(bytes.Buffer).ReadFrom(resp.Body)
			resp.Body.Close()
			client.CloseIdleConnections()
			app.capture.Stop()
			entries := app.ProxyCaptureEntries()
			if len(entries) != 1 {
				t.Fatalf("entries = %+v", entries)
			}
			x, err := app.ProxyCaptureEntry(entries[0].ID)
			if err != nil || x.Response.Binary || !x.Response.Archived || !strings.HasPrefix(x.Response.Body, string(body[:1000])) {
				t.Fatalf("binary=%v archived=%v body=%d err=%v", x.Response.Binary, x.Response.Archived, len(x.Response.Body), err)
			}
			if hits := app.SearchProxyCapture("needle-in-the-body"); len(hits) != 1 || hits[0].Where[0] != "response body" {
				t.Fatalf("hits = %+v", hits)
			}
			raw, err := app.capture.Get(entries[0].ID)
			if err != nil {
				t.Fatal(err)
			}
			if message := capturedMessage(raw.Response, nil, 4096); message["bodyOmitted"] != nil || !strings.Contains(fmt.Sprint(message["body"]), "needle-in-the-body") {
				t.Fatalf("the agent sees %v", message)
			}
		})
	}
}
