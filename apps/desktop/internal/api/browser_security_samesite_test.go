package api

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func TestBrowserSameSiteClassification(t *testing.T) {
	t.Parallel()
	cases := []struct {
		name     string
		origin   string
		target   string
		sameSite bool
	}{
		{"same origin", "https://app.example.com", "https://app.example.com/api", true},
		{"sibling subdomains same scheme", "https://app.example.com", "https://api.example.com/v1", true},
		{"different ports localhost", "http://localhost:5173", "http://localhost:8080/api", true},
		{"different ports loopback ip", "http://127.0.0.1:5173", "http://127.0.0.1:8080/api", true},
		{"localhost vs loopback ip", "http://localhost:5173", "http://127.0.0.1:8080/api", false},
		{"scheme mismatch same host", "http://app.example.com", "https://app.example.com/api", false},
		{"scheme mismatch sibling subdomain", "https://app.example.com", "http://api.example.com/api", false},
		{"different registrable domains", "https://app.example.com", "https://api.other.com/api", false},
		{"public suffix sibling domains", "https://a.github.io", "https://b.github.io/api", false},
		{"https origin to wss same site", "https://app.example.com", "wss://ws.example.com/live", true},
		{"https origin to ws cross site", "https://app.example.com", "ws://ws.example.com/live", false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := browserSameSite(mustParseURL(t, tc.origin), mustParseURL(t, tc.target))
			if got != tc.sameSite {
				t.Fatalf("browserSameSite(%q, %q) = %v, want %v", tc.origin, tc.target, got, tc.sameSite)
			}
		})
	}
}

func TestCORSEmulationSameSiteFiltersOutgoingCookiesOnCrossSite(t *testing.T) {
	t.Parallel()
	var gotCookieHeader string
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotCookieHeader = r.Header.Get("Cookie")
		w.Header().Set("Access-Control-Allow-Origin", "https://app.example.com")
		w.Header().Set("Access-Control-Allow-Credentials", "true")
		w.WriteHeader(http.StatusOK)
	}))
	defer server.Close()

	target := mustParseURL(t, server.URL)
	app := NewApp()
	ws := "ws-samesite-out"
	jar := app.cookieJars.jar(ws)
	for _, c := range []model.Cookie{
		{Name: "strict_c", Value: "1", Domain: target.Hostname(), Path: "/", Session: true, HostOnly: true, Secure: true, SameSite: "strict"},
		{Name: "lax_c", Value: "2", Domain: target.Hostname(), Path: "/", Session: true, HostOnly: true, Secure: true, SameSite: "lax"},
		{Name: "default_c", Value: "3", Domain: target.Hostname(), Path: "/", Session: true, HostOnly: true, Secure: true, SameSite: ""},
		{Name: "none_insecure", Value: "4", Domain: target.Hostname(), Path: "/", Session: true, HostOnly: true, Secure: false, SameSite: "none"},
		{Name: "none_secure", Value: "5", Domain: target.Hostname(), Path: "/", Session: true, HostOnly: true, Secure: true, SameSite: "none"},
	} {
		if _, err := jar.UpsertCookie(c); err != nil {
			t.Fatalf("upsert %s: %v", c.Name, err)
		}
	}

	req := defaultBrowserReq(server.URL)
	req.WorkspaceID = ws
	req.EnableSSLVerification = false
	req.BrowserOrigin = "https://app.example.com"
	req.BrowserEnforceCORS = true
	req.BrowserWithCredentials = true

	resp := app.SendRequest(req)
	if resp.Error != "" {
		t.Fatalf("unexpected error: %q", resp.Error)
	}
	if gotCookieHeader != "none_secure=5" {
		t.Fatalf("expected only SameSite=None; Secure cookie cross-site, got Cookie=%q", gotCookieHeader)
	}
	warnings := strings.Join(resp.Warnings, "\n")
	for _, name := range []string{"strict_c", "lax_c", "default_c", "none_insecure"} {
		if !strings.Contains(warnings, name) {
			t.Fatalf("expected SameSite warning for %q, got warnings:\n%s", name, warnings)
		}
	}
	if strings.Contains(warnings, "none_secure") {
		t.Fatalf("did not expect warning for valid SameSite=None; Secure cookie, got:\n%s", warnings)
	}
}

func TestCORSEmulationSameSiteAllowsLaxStrictDefaultOnSameSiteCrossOrigin(t *testing.T) {
	t.Parallel()
	var gotCookieHeader string
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotCookieHeader = r.Header.Get("Cookie")
		w.Header().Set("Access-Control-Allow-Origin", "https://127.0.0.1:5173")
		w.Header().Set("Access-Control-Allow-Credentials", "true")
		w.WriteHeader(http.StatusOK)
	}))
	defer server.Close()

	target := mustParseURL(t, server.URL)
	app := NewApp()
	ws := "ws-samesite-same"
	jar := app.cookieJars.jar(ws)
	for _, c := range []model.Cookie{
		{Name: "strict_c", Value: "1", Domain: target.Hostname(), Path: "/", Session: true, HostOnly: true, Secure: true, SameSite: "strict"},
		{Name: "lax_c", Value: "2", Domain: target.Hostname(), Path: "/", Session: true, HostOnly: true, Secure: true, SameSite: "lax"},
		{Name: "default_c", Value: "3", Domain: target.Hostname(), Path: "/", Session: true, HostOnly: true, Secure: true, SameSite: ""},
		{Name: "none_insecure", Value: "4", Domain: target.Hostname(), Path: "/", Session: true, HostOnly: true, Secure: false, SameSite: "none"},
		{Name: "none_secure", Value: "5", Domain: target.Hostname(), Path: "/", Session: true, HostOnly: true, Secure: true, SameSite: "none"},
	} {
		if _, err := jar.UpsertCookie(c); err != nil {
			t.Fatalf("upsert %s: %v", c.Name, err)
		}
	}

	req := defaultBrowserReq(server.URL)
	req.WorkspaceID = ws
	req.EnableSSLVerification = false
	req.BrowserOrigin = "https://127.0.0.1:5173"
	req.BrowserEnforceCORS = true
	req.BrowserWithCredentials = true

	resp := app.SendRequest(req)
	if resp.Error != "" {
		t.Fatalf("unexpected error: %q", resp.Error)
	}
	for _, expected := range []string{"strict_c=1", "lax_c=2", "default_c=3", "none_secure=5"} {
		if !strings.Contains(gotCookieHeader, expected) {
			t.Fatalf("expected %q on same-site cross-origin request, got Cookie=%q", expected, gotCookieHeader)
		}
	}
	if strings.Contains(gotCookieHeader, "none_insecure") {
		t.Fatalf("SameSite=None without Secure must be blocked even same-site, got Cookie=%q", gotCookieHeader)
	}
	warnings := strings.Join(resp.Warnings, "\n")
	if !strings.Contains(warnings, "none_insecure") {
		t.Fatalf("expected SameSite=None without Secure warning, got:\n%s", warnings)
	}
}

func TestCORSEmulationSameSiteBlocksCrossSiteSetCookie(t *testing.T) {
	t.Parallel()
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", r.Header.Get("Origin"))
		w.Header().Set("Access-Control-Allow-Credentials", "true")
		http.SetCookie(w, &http.Cookie{Name: "strict_set", Value: "1", Path: "/", Secure: true, SameSite: http.SameSiteStrictMode})
		http.SetCookie(w, &http.Cookie{Name: "lax_set", Value: "2", Path: "/", Secure: true, SameSite: http.SameSiteLaxMode})
		http.SetCookie(w, &http.Cookie{Name: "default_set", Value: "3", Path: "/", Secure: true})
		http.SetCookie(w, &http.Cookie{Name: "none_insecure_set", Value: "4", Path: "/", Secure: false, SameSite: http.SameSiteNoneMode})
		http.SetCookie(w, &http.Cookie{Name: "none_secure_set", Value: "5", Path: "/", Secure: true, SameSite: http.SameSiteNoneMode})
		w.WriteHeader(http.StatusOK)
	}))
	defer server.Close()

	app := NewApp()
	ws := "ws-samesite-set"
	req := defaultBrowserReq(server.URL)
	req.WorkspaceID = ws
	req.EnableSSLVerification = false
	req.BrowserOrigin = "https://app.example.com"
	req.BrowserEnforceCORS = true
	req.BrowserWithCredentials = true

	resp := app.SendRequest(req)
	if resp.Error != "" {
		t.Fatalf("unexpected error: %q", resp.Error)
	}

	stored := app.cookieJars.jar(ws).ListCookies()
	if len(stored) != 1 || stored[0].Name != "none_secure_set" {
		t.Fatalf("expected only none_secure_set stored from cross-site response, got %+v", stored)
	}
	warnings := strings.Join(resp.Warnings, "\n")
	for _, name := range []string{"strict_set", "lax_set", "default_set", "none_insecure_set"} {
		if !strings.Contains(warnings, name) {
			t.Fatalf("expected Set-Cookie SameSite warning for %q, got:\n%s", name, warnings)
		}
	}

	sameSiteReq := req
	sameSiteReq.BrowserOrigin = "https://127.0.0.1:5173"
	resp2 := app.SendRequest(sameSiteReq)
	if resp2.Error != "" {
		t.Fatalf("unexpected same-site error: %q", resp2.Error)
	}
	storedAfter := app.cookieJars.jar(ws).ListCookies()
	names := make(map[string]bool)
	for _, c := range storedAfter {
		names[c.Name] = true
	}
	for _, expected := range []string{"strict_set", "lax_set", "default_set", "none_secure_set"} {
		if !names[expected] {
			t.Fatalf("expected %q stored on same-site response, got %+v", expected, storedAfter)
		}
	}
	if names["none_insecure_set"] {
		t.Fatalf("SameSite=None without Secure must not be stored even same-site, got %+v", storedAfter)
	}
}

func TestCORSEmulationSameSiteSchemeMismatchIsCrossSite(t *testing.T) {
	t.Parallel()
	var gotCookieHeader string
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotCookieHeader = r.Header.Get("Cookie")
		w.Header().Set("Access-Control-Allow-Origin", "http://127.0.0.1:5173")
		w.Header().Set("Access-Control-Allow-Credentials", "true")
		w.WriteHeader(http.StatusOK)
	}))
	defer server.Close()

	target := mustParseURL(t, server.URL)
	app := NewApp()
	ws := "ws-samesite-scheme"
	jar := app.cookieJars.jar(ws)
	_, _ = jar.UpsertCookie(model.Cookie{Name: "lax_c", Value: "1", Domain: target.Hostname(), Path: "/", Session: true, HostOnly: true, Secure: true, SameSite: "lax"})
	_, _ = jar.UpsertCookie(model.Cookie{Name: "none_secure", Value: "2", Domain: target.Hostname(), Path: "/", Session: true, HostOnly: true, Secure: true, SameSite: "none"})

	req := defaultBrowserReq(server.URL)
	req.WorkspaceID = ws
	req.EnableSSLVerification = false
	req.BrowserOrigin = "http://127.0.0.1:5173"
	req.BrowserEnforceCORS = true
	req.BrowserWithCredentials = true

	resp := app.SendRequest(req)
	if resp.Error != "" {
		t.Fatalf("unexpected error: %q", resp.Error)
	}
	if gotCookieHeader != "none_secure=2" {
		t.Fatalf("scheme mismatch (http -> https) is cross-site and must withhold Lax cookie, got Cookie=%q", gotCookieHeader)
	}
}

func TestCORSEmulationSameSitePlainHTTPBlocksNoneSecure(t *testing.T) {
	t.Parallel()
	var gotCookieHeader string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotCookieHeader = r.Header.Get("Cookie")
		w.Header().Set("Access-Control-Allow-Origin", "https://app.example.com")
		w.Header().Set("Access-Control-Allow-Credentials", "true")
		http.SetCookie(w, &http.Cookie{Name: "resp_none", Value: "v", Path: "/", Secure: true, SameSite: http.SameSiteNoneMode})
		w.WriteHeader(http.StatusOK)
	}))
	defer server.Close()

	target := mustParseURL(t, server.URL)
	app := NewApp()
	ws := "ws-samesite-http"
	jar := app.cookieJars.jar(ws)
	_, _ = jar.UpsertCookie(model.Cookie{Name: "req_none", Value: "1", Domain: target.Hostname(), Path: "/", Session: true, HostOnly: true, Secure: true, SameSite: "none"})

	req := defaultBrowserReq(server.URL)
	req.WorkspaceID = ws
	req.BrowserOrigin = "https://app.example.com"
	req.BrowserEnforceCORS = true
	req.BrowserWithCredentials = true

	resp := app.SendRequest(req)
	if resp.Error != "" {
		t.Fatalf("unexpected error: %q", resp.Error)
	}
	if gotCookieHeader != "" {
		t.Fatalf("SameSite=None; Secure must not be sent over plain HTTP, got %q", gotCookieHeader)
	}
	if len(jar.ListCookies()) != 1 || jar.ListCookies()[0].Name != "req_none" {
		t.Fatalf("SameSite=None; Secure Set-Cookie over plain HTTP must be ignored, got %+v", jar.ListCookies())
	}
	warnings := strings.Join(resp.Warnings, "\n")
	if !strings.Contains(warnings, "req_none") || !strings.Contains(warnings, "resp_none") {
		t.Fatalf("expected HTTPS requirement warnings for both cookies, got:\n%s", warnings)
	}
}

func TestCORSEmulationSameSiteCrossOriginRedirectTaintsCookies(t *testing.T) {
	t.Parallel()
	var finalCookies string
	b := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		finalCookies = r.Header.Get("Cookie")
		w.Header().Set("Access-Control-Allow-Origin", "null")
		w.Header().Set("Access-Control-Allow-Credentials", "true")
		w.WriteHeader(http.StatusOK)
	}))
	defer b.Close()

	a := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Access-Control-Allow-Origin", r.Header.Get("Origin"))
		w.Header().Set("Access-Control-Allow-Credentials", "true")
		http.Redirect(w, r, b.URL+"/final", http.StatusFound)
	}))
	defer a.Close()

	targetB := mustParseURL(t, b.URL)
	app := NewApp()
	ws := "ws-samesite-redir"
	jar := app.cookieJars.jar(ws)
	_, _ = jar.UpsertCookie(model.Cookie{Name: "lax_c", Value: "1", Domain: targetB.Hostname(), Path: "/", Session: true, HostOnly: true, Secure: true, SameSite: "lax"})
	_, _ = jar.UpsertCookie(model.Cookie{Name: "none_secure", Value: "2", Domain: targetB.Hostname(), Path: "/", Session: true, HostOnly: true, Secure: true, SameSite: "none"})

	originURL, _ := url.Parse(a.URL)
	req := defaultBrowserReq(a.URL + "/start")
	req.WorkspaceID = ws
	req.EnableSSLVerification = false
	req.BrowserOrigin = "https://" + originURL.Hostname() + ":5173"
	req.BrowserEnforceCORS = true
	req.BrowserWithCredentials = true

	resp := app.SendRequest(req)
	if resp.Error != "" {
		t.Fatalf("unexpected error: %q", resp.Error)
	}
	if finalCookies != "none_secure=2" {
		t.Fatalf("cross-origin redirect chain taints origin to null and must block Lax cookie, got Cookie=%q", finalCookies)
	}
}

func TestNonBrowserRequestIgnoresSameSite(t *testing.T) {
	t.Parallel()
	var gotCookieHeader string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		gotCookieHeader = r.Header.Get("Cookie")
		http.SetCookie(w, &http.Cookie{Name: "strict_resp", Value: "2", Path: "/", SameSite: http.SameSiteStrictMode})
		w.WriteHeader(http.StatusOK)
	}))
	defer server.Close()

	target := mustParseURL(t, server.URL)
	app := NewApp()
	ws := "ws-non-browser"
	jar := app.cookieJars.jar(ws)
	_, _ = jar.UpsertCookie(model.Cookie{Name: "strict_c", Value: "1", Domain: target.Hostname(), Path: "/", Session: true, HostOnly: true, SameSite: "strict"})

	req := defaultBrowserReq(server.URL)
	req.WorkspaceID = ws
	req.BrowserOrigin = ""
	req.BrowserEmulation = false
	req.BrowserEnforceCORS = false
	req.BrowserEnforceCSP = false

	resp := app.SendRequest(req)
	if resp.Error != "" {
		t.Fatalf("unexpected error: %q", resp.Error)
	}
	if gotCookieHeader != "strict_c=1" {
		t.Fatalf("normal request without browser emulation must send Strict cookies, got %q", gotCookieHeader)
	}
	if len(resp.Warnings) != 0 {
		t.Fatalf("did not expect warnings without browser emulation, got %v", resp.Warnings)
	}
}
