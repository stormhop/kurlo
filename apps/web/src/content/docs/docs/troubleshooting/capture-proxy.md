---
title: "Capture proxy"
description: "Fix missing captured traffic, HTTPS decryption errors, certificate pinning, and stuck system proxy settings."
---

Diagnose problems when recording local HTTP/HTTPS traffic with Capture proxy or `kurlo proxy`.

## No traffic appears while recording

1. Confirm **Use as system proxy while recording** is turned on in Capture **Settings**, or point your client explicitly at the displayed proxy address and port (for example `HTTP_PROXY` / `HTTPS_PROXY`).
2. On Linux, Kurlo cannot toggle the desktop environment's system proxy automatically — configure your browser or client to use the proxy port manually.
3. Some CLI tools (such as `curl` or Node.js scripts) ignore the OS system proxy unless `HTTP_PROXY` and `HTTPS_PROXY` are set in the shell.

## HTTPS traffic only shows CONNECT tunnels

By default, Capture proxy leaves HTTPS connections encrypted and records only tunnel metadata. Add the target host (for example `api.example.com` or `*.example.com`) under **Settings → HTTPS decryption**, or select a **TLS** row and click **Decrypt**, then trust Kurlo's local CA.

## Browser or app rejects Kurlo's certificate

- **macOS / Windows:** Click **Trust Kurlo certificate…** in Capture **Settings** and confirm the OS prompt.
- **Linux:** Click **Export certificate…** and import the PEM file into both your OS trust store and your browser.
- **Firefox:** Firefox uses its own certificate store unless `security.enterprise_roots.enabled` is turned on in `about:config`. Either enable that setting or import the exported Kurlo CA in Firefox's certificate manager.
- **Certificate pinning:** Native apps and mobile clients that pin their server certificate refuse any local CA, and Kurlo records a **TLS** row marked **Failed**. Remove that host from the decryption list so it passes through as a tunnel.

## "Upstream connection failed" on a decrypted host

Kurlo verifies the real server's certificate against your system trust store before forwarding a decrypted request. If the upstream service uses a self-signed or internal development certificate, either trust its CA or use **Inspect a service with its own certificate** with the service's PEM certificate and key instead.

## System proxy stayed enabled after a crash

When Kurlo quits normally, it restores your previous system proxy settings. If Kurlo crashed or was force-killed while recording, reopen Kurlo — it detects and restores the leftover PAC setting on next launch. You can also turn off automatic proxy configuration in your OS network settings manually.

## See also

- [Record and inspect traffic](/docs/guides/capture-proxy/record/)
- [Decrypt HTTPS traffic](/docs/guides/capture-proxy/https/)
- [Capture proxy and diagnostics (CLI)](/docs/guides/cli-runner/proxy/)
