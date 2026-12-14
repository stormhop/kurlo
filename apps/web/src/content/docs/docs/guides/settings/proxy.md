---
title: "Proxy"
description: "Set the device-wide fallback proxy, bypass list, and credentials in Settings."
---

Open **Settings → Proxy** to configure the fallback proxy that requests on this device use whenever neither the request nor its collection sets a proxy of its own.

![Global proxy configured in Kurlo Settings](../../../../../assets/screenshots/settings-proxy.png)

## Modes and fields

- **Off** — sends requests directly and ignores OS proxy settings.
- **System** — follows the operating system's HTTP/HTTPS proxy settings and environment variables (`HTTP_PROXY`, `HTTPS_PROXY`, `NO_PROXY`).
- **On** — opens the **Server** group (protocol, host, port, and comma-separated bypass list) and the **Authentication** group (optional username and password).

Global proxy settings stay on this device and are not written to shared workspace YAML. The proxy password is stored in your encrypted local profile and is excluded from **Export all data** backups.

## See also

- [Proxy configuration](/docs/guides/proxy/) — precedence, bypass rules, and per-collection or per-request overrides
- [Capture proxy](/docs/guides/capture-proxy/) — inspect local browser and app traffic through Kurlo's own proxy
