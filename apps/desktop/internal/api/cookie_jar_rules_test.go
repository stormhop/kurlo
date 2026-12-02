package api

import (
	"net/http"
	"net/url"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

func TestCookieJarFollowsReplacementAndExpiryRules(t *testing.T) {
	u, _ := url.Parse("https://example.com/account/login")
	receive := func(jar *trackedCookieJar, headers ...string) {
		for _, header := range headers {
			jar.SetCookies(u, (&http.Response{Header: http.Header{"Set-Cookie": {header}}}).Cookies())
		}
	}
	rebuilt := func(jar *trackedCookieJar) []*http.Cookie {
		jar.mu.Lock()
		jar.rebuildLocked()
		jar.mu.Unlock()
		return jar.Cookies(u)
	}

	jar := newTrackedCookieJar()
	receive(jar, "sid=old; Path=/", "sid=new; Path=/; Domain=example.com")
	if cookies := jar.ListCookies(); len(cookies) != 1 || cookies[0].Value != "new" || cookies[0].HostOnly {
		t.Fatalf("cookies = %+v", cookies)
	}
	receive(jar, "sid=; Path=/; Domain=example.com; Max-Age=0")
	if cookies := rebuilt(jar); len(cookies) != 0 {
		t.Fatalf("a deleted cookie came back: %v", cookies)
	}

	jar = newTrackedCookieJar()
	receive(jar, "a=1; Path=/; Expires=Thu, 01 Jan 2015 00:00:00 GMT; Max-Age=3600", "b=1; Path=relative")
	if cookies := rebuilt(jar); len(cookies) != 2 {
		t.Fatalf("cookies = %v, tracked %+v", cookies, jar.ListCookies())
	}
}

func TestSyncedRemovalKeepsACookieOfAnotherScope(t *testing.T) {
	jar := newTrackedCookieJar()
	domains := []string{"example.com"}
	cookie := model.Cookie{Name: "sid", Value: "1", Domain: "example.com", Path: "/", Session: true}
	if !jar.ApplySyncedCookie(domains, cookie, false) {
		t.Fatal("the cookie was not accepted")
	}
	hostOnly := cookie
	hostOnly.HostOnly = true
	if jar.ApplySyncedCookie(domains, hostOnly, true) || len(jar.ListCookies()) != 1 {
		t.Fatal("removing the host-only cookie removed the domain cookie")
	}
}
