---
title: Capture proxy and diagnostics
description: Record HTTP/HTTPS traffic to HAR with kurlo proxy, inspect the local CA, and print environment details with kurlo diagnostics.
---

Use `kurlo proxy` to capture traffic from a terminal without opening the desktop window, and `kurlo diagnostics` to print runtime, Git, credential-store, and log paths for bug reports.

## Capture traffic with kurlo proxy

Start a proxy on localhost and press `Ctrl+C` when you are done to write the session as a HAR file:

```bash
kurlo proxy --port 9090 --include api.dev.test --out session.har
```

To route system traffic automatically until the command exits, add `--system-proxy`. To decrypt HTTPS for specific hosts with the local Kurlo CA, pass `--ssl-host` (repeatable or comma-separated).

| Flag | Meaning |
|---|---|
| `--port <n>` | Listening port (`1`–`65535`, default `9090`). |
| `--listen <ip>` | Loopback or private LAN IPv4 address (default `127.0.0.1`). |
| `--client-ip <ip>` | Client IPv4 address allowed when listening on a LAN interface. |
| `--include <host>` | Record only requests to this exact hostname. |
| `--system-proxy` | Set this proxy as the system automatic proxy (PAC) while running and restore it on exit. |
| `--ssl-host <host>` | Decrypt HTTPS for this host using the Kurlo CA (repeatable or comma-separated). |
| `--service <host:port>` | Decrypt one HTTPS development service with its own certificate (`--cert`, `--key`). |
| `--cert <file>`, `--key <file>` | PEM certificate and private key for `--service`. |
| `--rules <file>` | Apply Map local and Rewrite rules from a JSON file in the `capture-rules.json` format. |
| `--process` | Identify local macOS client processes when available. |
| `--out <file>` | Write captured HTTP exchanges as HAR on exit (owner-only `0600`). |

Run `kurlo proxy ca` to inspect the local Capture CA path, SHA-256 fingerprint, and trust status. Pass `--pem` to print the PEM certificate so you can import it into a browser or tool:

```bash
kurlo proxy ca
kurlo proxy ca --pem > kurlo-ca.pem
```

Exit codes: `0` normal stop, `1` startup/system-proxy/write error, `2` invalid flags or arguments.

## Print diagnostics with kurlo diagnostics

When filing a bug report or debugging CLI/storage issues, print a redacted environment summary with:

```bash
kurlo diagnostics
```

The report prints the Kurlo version, OS and architecture, Go runtime, build type (`release` or `development`), detected `git` version, active workspace storage mode, OS credential store status, and the path and size of the log file.

## See also

- [Capture proxy](/docs/guides/capture-proxy/)
- [Reuse traffic, HAR, and CLI](/docs/guides/capture-proxy/reuse-and-cli/)
- [Asking for help](/docs/troubleshooting/support/)
