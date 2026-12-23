---
title: "HTTP transport"
description: "Configure HTTP version, redirects, body compression, host overrides, and server certificate verification."
---

These settings control how an HTTP request travels: which protocol version it uses, whether it follows redirects, whether the body is compressed, which address it connects to, and whether it checks the server's certificate. The defaults suit most APIs; change them when you debug a proxy, a redirect chain or a staging server with its own certificate.

## HTTP version

Choose how Kurlo negotiates the protocol:

| Value | Behaviour |
|-------|-----------|
| `Auto` *(default)* | ALPN negotiates HTTP/2 if both ends support it, otherwise HTTP/1.1. |
| `1.1` | Force HTTP/1.1. Useful when an upstream proxy mishandles HTTP/2. |
| `2` | Require HTTP/2 over TLS. Connect fails if the server doesn't speak it. |

HTTP/3 is not supported yet.

## Redirect policy

By default Kurlo follows up to **10 redirects**. You can change this and decide what to do with them:

- **Follow redirects** — toggle. Off means a 3xx returns the redirect response itself, with the `Location` header visible in the Headers tab.
- **Max redirects** — integer cap. Set to `0` to behave like *Follow off*.
- **Preserve original method** — when on, a 301/302 redirect from `POST` stays `POST` instead of becoming `GET`. RFC 7231 allows the agent to switch the method; this toggle forces the safer "preserve" behaviour.
- **Follow Authorization header** — by default, redirecting to a different host **drops** the `Authorization` header, the API key header set in **Auth** and the AWS session token to avoid leaking credentials. An API key sent in the query is also left out of the `Referer` header. Turn this on if you're following redirects within a trusted multi-host system. Same-host redirects keep them, and a redirect from `https://` to `http://` always drops them. Secrets you type into the **Headers** tab yourself, other than `Authorization`, are sent to every host.
- **Remove Referer when downgrading** — drop the `Referer` header when redirecting from `https://` to `http://`. Matches browser behaviour.

## Compress the request body

Turn on **Compress request body** to send the body gzipped with a `Content-Encoding: gzip` header. It applies to every body type, including files and form data. Use it for large payloads or to test that a server accepts compressed requests; a server that does not usually answers `400` or `415`.

Kurlo leaves the body alone when the request already has a `Content-Encoding` header, and for a URL-encoded body signed with OAuth 1.0a.

## Connect to another address

**Host overrides** sends a request to an address you choose while the URL, the `Host` header and the certificate check keep the original name. It is the same idea as `curl --resolve` or a line in the hosts file, without changing the system. Use it to test one server behind a load balancer or a new server before switching DNS.

| Value | Effect |
|-------|--------|
| `api.example.com=10.0.0.5` | Connect to `10.0.0.5` on the port from the URL |
| `api.example.com:443=127.0.0.1:8443` | Only for port 443, and connect to port 8443 |
| `api.example.com=10.0.0.5, cdn.example.com=10.0.0.6` | Several hosts |

Values can use `{{variables}}`. Set it in the collection's settings to cover all its requests. It works for HTTP, GraphQL, SSE, WebSocket and Socket.IO, and for `pm.sendRequest`. When the request goes through a proxy, the proxy looks up the address itself, so the override is not used and HTTP responses say so in a warning.

## TLS / SSL verification

The toggle **Enable SSL certificate verification** is on by default. Turning it off makes Kurlo accept any certificate the server presents, including self-signed and expired ones.

When you disable it, Kurlo shows a one-time confirmation dialog explaining the risk. Re-enabling is one click in the same place.

:::caution
Disabling SSL verification opens you to MITM attacks on that request. Only use it against a server you control or a known-good staging endpoint.
:::

For corporate root CAs, the cleaner fix is to install the CA into your system trust store — Kurlo uses the OS trust roots, so once the CA is trusted system-wide it works in Kurlo too.

## See also

- [Client certificates (mTLS)](/docs/guides/request-settings/client-certificates/)
- [Timeouts and scripts](/docs/guides/request-settings/timeouts-and-scripts/)
- [Connectivity](/docs/troubleshooting/connectivity/)
