package api

import (
	"net/http"
	"net/url"
	"strings"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
	"github.com/stormhop/kurlo/apps/desktop/internal/netcfg"
	"github.com/stormhop/kurlo/apps/desktop/internal/proxycapture"
)

func init() {
	netcfg.SetSystemProxy(systemProxyForRequest)
}

func requestUsesProxy(req model.HttpRequest, httpReq *http.Request) bool {
	proxy := proxyForRequest(req)
	if proxy == nil || httpReq == nil {
		return false
	}
	proxyURL, err := proxy(httpReq)
	return err == nil && proxyURL != nil
}

func proxyForRequest(req model.HttpRequest) func(*http.Request) (*url.URL, error) {
	switch strings.ToLower(strings.TrimSpace(req.ProxyMode)) {
	case "off":
		return nil
	case "system":
		return systemProxyForRequest
	case "on":

	default:
		if strings.TrimSpace(req.ProxyURL) == "" {
			return netcfg.ProxyFunc
		}
	}

	parsed, err := netcfg.ParseProxyURL(req.ProxyURL)
	if err != nil {
		return func(*http.Request) (*url.URL, error) { return nil, err }
	}

	bypass := parseProxyBypass(req.ProxyBypass)
	if len(bypass) == 0 {
		return http.ProxyURL(parsed)
	}
	return func(r *http.Request) (*url.URL, error) {
		if r != nil && r.URL != nil && hostMatchesProxyBypass(r.URL.Hostname(), bypass) {
			return nil, nil
		}
		return parsed, nil
	}
}

func systemProxyForRequest(req *http.Request) (*url.URL, error) {
	u, err := http.ProxyFromEnvironment(req)
	if err == nil && proxycapture.IsActiveAddress(u) {
		return nil, nil
	}
	return u, err
}

func redactProxyURL(raw string) string {
	return netcfg.RedactProxyURL(raw)
}

func parseProxyBypass(raw string) []string {
	return netcfg.ParseBypass(raw)
}

func hostMatchesProxyBypass(host string, bypass []string) bool {
	return netcfg.HostMatchesBypass(host, bypass)
}
