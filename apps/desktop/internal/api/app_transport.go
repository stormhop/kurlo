package api

import (
	"crypto/tls"
	"net/http"

	"github.com/stormhop/kurlo/apps/desktop/internal/netcfg"
)

var (
	appHTTPTransport         = netcfg.NewTransport(netcfg.TransportOptions{})
	appInsecureHTTPTransport = netcfg.NewTransport(netcfg.TransportOptions{Configure: func(t *http.Transport) {
		t.TLSClientConfig = &tls.Config{InsecureSkipVerify: true, MinVersion: tls.VersionTLS12}
	}})
)
