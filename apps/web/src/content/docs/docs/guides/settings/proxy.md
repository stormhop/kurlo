---
title: "Proxy"
description: "Set the device-wide fallback proxy, bypass list, and credentials in Settings."
---

Open **Settings → Proxy** to configure the fallback proxy that requests on this device use whenever neither the request nor its collection sets a proxy of its own. In **On** and **System** modes the same proxy carries Kurlo's own connections: AI connections and the Kurlo agent, secret managers, API specs fetched from a URL, MCP sign-in, OAuth 2.0 token calls and update checks (unreleased).

![Global proxy configured in Kurlo Settings](../../../../../assets/screenshots/settings-proxy.png)

## Modes and fields

- **Off** — sends requests directly and ignores OS proxy settings. Kurlo's own connections, such as AI and update checks, still follow the proxy environment variables when they are set.
- **System** — follows the operating system's HTTP/HTTPS proxy settings and environment variables (`HTTP_PROXY`, `HTTPS_PROXY`, `NO_PROXY`).
- **On** — opens the **Server** group (protocol, host, port, and comma-separated bypass list) and the **Authentication** group (optional username and password).

Global proxy settings stay on this device and are not written to shared workspace YAML. The global proxy password is kept in memory only for the current session: Kurlo omits it from persisted preferences and **Export all data** backups, so re-enter it after restarting Kurlo or restoring a backup.

## See also

- [Proxy configuration](/docs/guides/proxy/) — precedence, bypass rules, and per-collection or per-request overrides
- [Capture proxy](/docs/guides/capture-proxy/) — inspect local browser and app traffic through Kurlo's own proxy
- [Certificates](/docs/guides/settings/certificates/) — trust a corporate CA for internal servers
