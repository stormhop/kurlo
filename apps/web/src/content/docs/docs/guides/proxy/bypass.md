---
title: "Bypass rules"
description: "List hosts that skip the proxy, and how bypass patterns match."
---

Some hosts, such as `localhost` or internal services, must not go through the proxy. List them under **Proxy Bypass** in **Settings → Proxy**, and Kurlo connects to them directly.

Separate bypass entries with commas, semicolons, spaces, or new lines:

```text
localhost, 127.0.0.1, .internal, *.example.test
```

Matching is case-insensitive:

- `example.test` matches that host and its subdomains.
- `.example.test` and `*.example.test` use the same suffix behavior.
- `*` bypasses the proxy for every host.

Enter hostnames only, without a scheme or port.

## See also

- [Global proxy settings](/docs/guides/proxy/global/)
- [Collection and request proxies](/docs/guides/proxy/request-proxy/)
- [Connectivity](/docs/troubleshooting/connectivity/)
