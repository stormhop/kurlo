---
title: Map local and rewrite rules
description: Answer captured requests locally, simulate slow or failing networks, or rewrite URLs and headers while recording.
---

Use **Rules** in Capture proxy to return mock responses, simulate latency or errors, or reroute requests to another server while you record.

## Change traffic with rules

Click **Rules** in the header to open the rule list. Rules are saved on this computer and apply whenever Kurlo records. Turn a rule off with its switch to keep it for later.

- **Map local** answers matching requests with your own status, content type and body. Nothing is sent to the server. Load the body from a text file or a saved response example. Under **Network conditions**, add a delay, limit the speed in KiB/s, return HTTP 503 at a chosen rate, or pause before sending. Paused responses appear above the traffic list. Open one, edit it, and click **Release response** within 60 seconds. Optional JavaScript functions `onRequest(request, response)` and `onResponse(request, response)` can read `request.method` and `request.path` and set `response.status` or `response.body`.
- **Rewrite** changes matching requests before Kurlo sends them. **Send to** moves them to another server, such as `http://localhost:3000`. **Replace in path** swaps the first occurrence of a path part, such as `/v1/` for `/v2/`. Add, replace or remove request headers and response headers.

To start from a recorded request, select it and click **Map local** or **Rewrite**. The rule takes its method and URL. Map local also copies the response status and the full text body up to 1 MiB. If the full response is unavailable, binary or too large, the editor explains why the body field is empty.

![Rules panel with a Map local rule and a Rewrite rule](../../../../../assets/screenshots/capture-proxy-rules.png)

**URL patterns** use `*` for any characters. They match the scheme, host, port and path. Host names ignore letter case, paths do not.

| Pattern | Matches |
|---|---|
| `https://api.example.com/orders/*` | Every path under `/orders/` on that host, with any query |
| `https://api.example.com` | Every path on that host |
| `*://api.example.com/*` | HTTP and HTTPS |
| `https://*.example.com/*` | Every subdomain of `example.com` |
| `http://localhost:*/api/*` | Any local port |
| `https://api.example.com/search?q=*` | Only requests with that query |

While you type a pattern, the editor shows how many recorded requests it matches. Leave **Method** at **Any method** to match every method.

Kurlo checks rules from top to bottom. The first matching Map local rule answers the request, and then no Rewrite rule applies. Otherwise every matching Rewrite rule applies in order. Use the arrows to change the order. Rows show **Map local** or **Rewrite** when a rule changed them, and the details name the rule and the new address. Each rule counts how often it was used since Kurlo started.

HTTPS requests need [decryption](/docs/guides/capture-proxy/https/#decrypt-https-for-selected-hosts) for rules to see them.

## See also

- [Decrypt HTTPS traffic](/docs/guides/capture-proxy/https/)
- [Mock server](/docs/guides/mock-server/)
- [Reuse traffic, HAR, and CLI](/docs/guides/capture-proxy/reuse-and-cli/)
