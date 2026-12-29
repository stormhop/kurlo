package auth

import (
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"

	"github.com/stormhop/kurlo/apps/desktop/internal/netcfg"
)

func TestDigestAnswersAChallengeAmongSeveral(t *testing.T) {
	for name, values := range map[string][]string{
		"separate headers":  {`Basic realm="x"`, `Digest realm="x", nonce="n", qop="auth"`},
		"one header":        {`Basic realm="a, Digest b", Digest REALM="x", Nonce="n", qop="auth", NTLM`},
		"unknown algorithm": {`Digest realm="x", nonce="bad", algorithm=SHA-3`, `Digest realm="x", nonce="n", algorithm=MD5`},
		"joined algorithms": {`Digest realm="x", nonce="bad", algorithm=SHA-3, Digest realm="x", nonce="n", algorithm=MD5`},
	} {
		t.Run(name, func(t *testing.T) {
			var sent string
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if sent = r.Header.Get("Authorization"); sent == "" {
					w.Header()["Www-Authenticate"] = values
					w.WriteHeader(http.StatusUnauthorized)
				}
			}))
			defer server.Close()
			req, _ := http.NewRequest(http.MethodGet, server.URL, nil)
			resp, err := NewDigestTransport("user", "pass", http.DefaultTransport).RoundTrip(req)
			if err != nil {
				t.Fatal(err)
			}
			resp.Body.Close()
			if resp.StatusCode != http.StatusOK || !strings.Contains(sent, `realm="x"`) || !strings.Contains(sent, `nonce="n"`) {
				t.Fatalf("status %d, Authorization %q", resp.StatusCode, sent)
			}
		})
	}
}

func TestDigestKeepsEscapedQuotes(t *testing.T) {
	params := parseDigestChallenge(`realm="a \"b\" \\c", nonce="n"`)
	if params["realm"] != `a "b" \c` || params["nonce"] != "n" {
		t.Fatalf("params = %v", params)
	}
	header, err := computeDigestAuth("u", "p", "GET", "/", params, nil)
	if err != nil || !strings.Contains(header, `realm="a \"b\" \\c"`) {
		t.Fatalf("header = %q, %v", header, err)
	}
}

func TestS3SendsThePathItSigns(t *testing.T) {
	for raw, want := range map[string]string{
		"https://b.s3.amazonaws.com/2026-12-02T10:00:00/a(1)+b@c d":  "/2026-12-02T10%3A00%3A00/a%281%29%2Bb%40c%20d",
		"https://b.s3.amazonaws.com/a%2Fb//c%281%29":                 "/a%2Fb//c%281%29",
		"https://b.s3.amazonaws.com":                                 "/",
		"https://b.s3.amazonaws.com/%D0%BF%D1%80%D0%B8%D0%B2%D0%B5/": "/%D0%BF%D1%80%D0%B8%D0%B2%D0%B5/",
	} {
		req, err := http.NewRequest(http.MethodGet, strings.ReplaceAll(raw, " ", "%20"), nil)
		if err != nil {
			t.Fatal(err)
		}
		if err := Sign(req, model.AuthConfig{AWSRegion: "us-east-1", AWSService: "s3", AWSAccessKey: "a", AWSSecretKey: "b"}); err != nil {
			t.Fatal(err)
		}
		if got := req.URL.RequestURI(); got != want {
			t.Errorf("%s is sent as %q, want %q", raw, got, want)
		}
		if got := canonicalURIFor("s3", req.URL); got != want {
			t.Errorf("%s is signed as %q, want %q", raw, got, want)
		}
	}
	u, _ := url.Parse("https://api.example.test/items/a%2Fb")
	if got := canonicalURIFor("execute-api", u); got != "/items/a%252Fb" {
		t.Errorf("an encoded slash is signed as %q", got)
	}
}

func TestOAuth2ClientsUseTheAppProxy(t *testing.T) {
	for _, insecure := range []bool{false, true} {
		shared, ok := oauth2HTTPClient(model.AuthConfig{OAuth2InsecureSkipVerify: insecure}).Transport.(*netcfg.Transport)
		if !ok {
			t.Fatalf("insecure=%v: the token client does not use the app transport", insecure)
		}
		transport := shared.Current()
		if transport.Proxy == nil {
			t.Errorf("insecure=%v: the token client ignores the app proxy", insecure)
		}
		if transport.TLSClientConfig.InsecureSkipVerify != insecure {
			t.Errorf("insecure=%v: InsecureSkipVerify = %v", insecure, transport.TLSClientConfig.InsecureSkipVerify)
		}
	}
}

func TestOAuth2ClientsFollowGlobalSkipTLSVerification(t *testing.T) {
	t.Cleanup(netcfg.Reset)
	netcfg.SetSkipTLSVerification(true)
	shared := oauth2HTTPClient(model.AuthConfig{OAuth2InsecureSkipVerify: false}).Transport.(*netcfg.Transport)
	if !shared.Current().TLSClientConfig.InsecureSkipVerify {
		t.Fatal("expected OAuth2 token client to skip verification when disabled globally")
	}
}
