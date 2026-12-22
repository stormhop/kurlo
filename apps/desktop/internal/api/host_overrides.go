package api

import (
	"context"
	"fmt"
	"net"
	"net/http"
	"strconv"
	"strings"

	"github.com/stormhop/kurlo/apps/desktop/internal/model"
)

type hostOverride struct {
	host, port, targetHost, targetPort string
}

type dialContextFunc = func(ctx context.Context, network, addr string) (net.Conn, error)

func splitOverrideAddress(value string) (host, port string, ok bool) {
	value = strings.TrimSpace(value)
	if ip := net.ParseIP(strings.Trim(value, "[]")); ip != nil {
		return strings.Trim(value, "[]"), "", true
	}
	host = value
	if strings.Contains(value, ":") {
		var err error
		if host, port, err = net.SplitHostPort(value); err != nil {
			return "", "", false
		}
		if number, err := strconv.Atoi(port); err != nil || number < 1 || number > 65535 {
			return "", "", false
		}
	}
	return host, port, host != "" && !strings.ContainsAny(host, "/ {}")
}

func parseHostOverrides(value string) ([]hostOverride, error) {
	var overrides []hostOverride
	for _, entry := range strings.FieldsFunc(value, func(r rune) bool { return r == ',' || r == ';' || r == '\n' }) {
		if entry = strings.TrimSpace(entry); entry == "" {
			continue
		}
		from, to, found := strings.Cut(entry, "=")
		host, port, okFrom := splitOverrideAddress(from)
		targetHost, targetPort, okTo := splitOverrideAddress(to)
		if !found || !okFrom || !okTo {
			return nil, fmt.Errorf("host override %q is not valid. Use host=address, for example api.example.com=10.0.0.5 or api.example.com:443=127.0.0.1:8443", entry)
		}
		overrides = append(overrides, hostOverride{host: host, port: port, targetHost: targetHost, targetPort: targetPort})
	}
	return overrides, nil
}

func hostOverrideDialer(req model.HttpRequest, base dialContextFunc) dialContextFunc {
	overrides, err := parseHostOverrides(req.HostOverrides)
	if err != nil {
		return func(context.Context, string, string) (net.Conn, error) { return nil, err }
	}
	if len(overrides) == 0 {
		return nil
	}
	if base == nil {
		base = (&net.Dialer{}).DialContext
	}
	return func(ctx context.Context, network, addr string) (net.Conn, error) {
		host, port, err := net.SplitHostPort(addr)
		if err != nil {
			return base(ctx, network, addr)
		}
		for _, override := range overrides {
			if !strings.EqualFold(override.host, host) || override.port != "" && override.port != port {
				continue
			}
			if override.targetPort != "" {
				port = override.targetPort
			}
			return base(ctx, network, net.JoinHostPort(override.targetHost, port))
		}
		return base(ctx, network, addr)
	}
}

func hostOverrideProxyNotice(overrides []hostOverride, req model.HttpRequest, httpReq *http.Request) string {
	for _, override := range overrides {
		if strings.EqualFold(override.host, httpReq.URL.Hostname()) && requestUsesProxy(req, httpReq) {
			return fmt.Sprintf("Host override for %s was not used: the request goes through a proxy, which looks up the address itself.", override.host)
		}
	}
	return ""
}
