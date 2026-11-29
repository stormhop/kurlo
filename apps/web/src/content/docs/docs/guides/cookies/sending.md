---
title: "Sending and receiving cookies"
description: "Which cookies Kurlo attaches to a request, and how Set-Cookie responses update the jar."
---

Like a browser, Kurlo remembers the cookies a server sets and sends them back on later requests to the same site, so a session started by a login request carries over to the next call.

## How cookies are sent

For HTTP, GraphQL, SSE, WebSocket, and Socket.IO handshakes, Kurlo checks the cookie jar before sending:

- Domain and path must match the request URL.
- Secure cookies are only sent over secure schemes.
- Expired cookies are ignored.
- Host-only cookies stay scoped to their original host.
- Manual `Cookie` headers remain visible in the request preview and are not hidden by the jar.

gRPC does not use the browser-style cookie jar path.

## Reading cookies from responses

When a response includes `Set-Cookie`, Kurlo stores it in the active workspace jar. The jar is encrypted alongside the rest of the request store.

Cookies are refreshed after normal sends and after Collection Runner runs.

## See also

- [Manage the cookie jar](/docs/guides/cookies/manage/)
- [Cookies and URL encoding](/docs/guides/request-settings/cookies-and-encoding/)
- [Headers and timeline](/docs/guides/response-viewer/timeline/)
