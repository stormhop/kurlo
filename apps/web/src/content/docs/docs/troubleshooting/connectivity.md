---
title: "Connectivity"
description: "Fix timeouts, TLS certificate errors, corporate proxies and DNS failures."
---

Diagnose and fix common network issues when requests time out, fail TLS verification, or behave differently behind a corporate proxy.

## "The request timed out" on every request

Check, in order:

1. Can you `curl` the same URL from a terminal on the same machine?
2. Is your VPN / corporate proxy blocking it? See [Proxy setup](/docs/troubleshooting/connectivity/#requests-go-through-a-corporate-proxy).
3. Open *Per-request settings* and bump the timeout to `60000` (60 s). Some upstream services are slow to respond on the first request.

## "TLS handshake failure" / "certificate signed by unknown authority"

Most often a corporate root CA isn't trusted by your OS. Either:

- Add the corporate root CA file (PEM or DER) in **[Settings → Certificates](/docs/guides/settings/certificates/)** — it applies to requests, AI connections, secret managers, spec URLs, and update checks without restarting Kurlo (unreleased). Administrators can also push CAs with `caCertificates` in `policy.json` or `KURLO_EXTRA_CA_CERTS` (unreleased).
- Install the CA into your operating system trust store and restart Kurlo.

If you can't add the CA yet, you can disable verification just for the offending request in *Per-request settings → Enable SSL certificate verification* (a confirmation dialog explains the risk). Don't ship a request with this off to a server you don't control.

## Requests go through a corporate proxy

Open **Settings -> Proxy** and choose **System** to use standard environment proxy behavior:

- `HTTP_PROXY` / `HTTPS_PROXY` - proxy URL, optionally with credentials.
- `NO_PROXY` - comma-separated hosts that connect directly.

Alternatively, choose **On** and configure an HTTP, HTTPS, or SOCKS5 proxy directly in Kurlo. A non-empty request or collection proxy URL overrides the global mode.

See [Proxy configuration](/docs/guides/proxy/) for precedence, bypass matching, password persistence, and direct connections.

## DNS resolution fails inside Kurlo but works in browser

Check whether the browser and Kurlo are taking different proxy paths. In System mode, add the hostname to `NO_PROXY`. In custom On mode, add it to **Proxy Bypass**. Use a hostname only, without protocol or port.

## See also

- [Certificates](/docs/guides/settings/certificates/)
- [Proxy configuration](/docs/guides/proxy/)
- [Air-gapped & restricted networks](/docs/getting-started/installation/air-gapped/)
