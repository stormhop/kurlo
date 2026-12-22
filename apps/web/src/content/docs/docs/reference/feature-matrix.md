---
title: Feature matrix
description: Compare what works across the desktop app, Collection Runner, kurlo run, Agent mode, and kurlo mcp.
---

Kurlo shares one workspace format across the desktop editor, the Collection Runner, the `kurlo` CLI, Agent mode, and `kurlo mcp`, but each mode has different execution constraints. Use this matrix to check where a protocol, script feature, or tool is supported.

## Request types by execution mode

| Request type | Desktop Send | Collection Runner | `kurlo run` (CLI) | `kurlo mcp` | Agent mode |
|---|---|---|---|---|---|
| HTTP / REST / SOAP | Yes | Yes | Yes | Yes | Yes |
| GraphQL (query & mutation) | Yes | Yes | Yes | Yes | Yes |
| GraphQL subscriptions | Yes | Skipped | Skipped | No | No |
| Server-Sent Events (SSE) | Yes | Skipped | Skipped | No | Live session |
| WebSocket | Yes | Skipped | Skipped | No | Live session |
| Socket.IO | Yes | Skipped | Skipped | No | Live session |
| gRPC unary | Yes | Yes | Skipped | Yes | Yes |
| gRPC streaming (server / client / bidi) | Yes (interactive) | Batched, then ends stream | Skipped | No | Live session |
| Kafka (produce & consume) | Yes | Yes (with stop condition) | Yes (with stop condition) | Yes (with stop condition) | Yes |
| NATS (request, publish & subscribe) | Yes | Yes (with stop condition) | Yes (with stop condition) | Yes (with stop condition) | Yes |
| RabbitMQ (publish, request & consume) | Yes | Yes (with stop condition) | Yes (with stop condition) | Yes (with stop condition) | Yes |
| MQTT | Yes | Skipped | Skipped | No | No |
| MCP (HTTP) | Yes | Skipped | Skipped | Yes | Yes |
| MCP (local stdio) | Yes | Skipped | Skipped | Blocked for safety | Blocked for safety |
| AI requests | Yes | Skipped | Skipped | Yes | Yes |

## Scripting, assertions, and automation

| Capability | Desktop Send | Collection Runner | `kurlo run` (CLI) | `kurlo mcp` |
|---|---|---|---|---|
| Pre-request and test scripts (`pm.*`) | Yes | Yes | Yes | Yes |
| Code-free assertions | Yes | Yes | Yes | Yes |
| Request Vars (`Pre Request` & `Post Response`) | Yes | Yes | Yes | Yes |
| `pm.sendRequest()` | Opt-in per request | Opt-in per request | Requires `--allow-send-request` | Requires `--allow-send-request` |
| `pm.execution.runRequest()` | Opt-in per request | Opt-in per request | Requires `--allow-send-request` | Requires `--allow-send-request` |
| Values asked on send (`{{?Name}}`) | Yes | Asked once per run | `--var` | `variables` |
| `pm.execution.skipRequest()` | Yes | Yes (reported skipped) | Yes (reported skipped) | Yes (reported skipped) |
| `pm.execution.setNextRequest()` | Ignored | Sequential runs only | Yes | `run_collection` |
| CSV / JSON data files | — | Yes | Yes (`--data`) | Yes (relative workspace path) |
| Parallel execution | — | Yes (ignores `setNextRequest`) | Sequential | Sequential |
| Browser CORS / CSP emulation | Yes | Yes | Yes | Yes |
| Reports | Response viewer | Summary + HTML export | `cli`, `json`, `junit` (no HTML) | Structured JSON tool result |

## Authentication, secrets, and safety

| Capability | Desktop app | `kurlo run` (CLI) | `kurlo mcp` / Agent mode |
|---|---|---|---|
| Bearer, Basic, Digest, NTLM, API Key, JWT, OAuth 1.0a, AWS SigV4 | Yes | Yes | Yes |
| OAuth 2.0 Client Credentials & Password | Yes | Yes | Yes |
| OAuth 2.0 Auth Code + PKCE & Device Code | Interactive browser sign-in | Reuses saved refresh token | `authorize_oauth2` (interactive) or refresh token |
| Client certificates (mTLS, PEM & PFX/P12) | Yes (HTTP, SSE, MCP, gRPC) | Yes | Yes |
| Extra CA certificates (`Settings → Certificates` / policy) | Yes | System trust store | App agent inherits desktop; CLI uses OS store |
| Secret managers (Vault, 1Password, AWS, GCP, Azure, etc.) | Yes (trust prompt per provider) | Yes (`--allow-secret-commands` for `command`) | Yes; values masked as `[secret]` |
| Vault OIDC sign-in | Yes (browser) | Not supported | Desktop agent only (if already signed in) |
| Protected environments | Editable & sendable | Allowed (explicit `--env`) | Blocked completely |

## Workspace tools

| Tool | Desktop app | CLI command | `kurlo mcp` / Agent mode |
|---|---|---|---|
| Collection Runner | Built-in | `kurlo run` | `run_collection` |
| k6 load testing | Builder, export, local run | `kurlo load list\|export\|run` | `start_load_test`, `compare_load_runs`, … |
| Mock server (from examples) | Built-in | — | `start_mock_server`, `mock_server_log`, `stop_mock_server` |
| Capture proxy | Built-in (**Capture**) | `kurlo proxy` | Live capture (Agent mode) or `--capture-har` (`kurlo mcp`) |
| OpenAPI sync & drift check | Built-in review & 3-way merge | `kurlo openapi check` | `check_openapi_sync` |
| Static HTML collection docs | **Build documentation** | `kurlo docs build` | `get_docs`, `save_docs` (Markdown docs) |
| Git operations (status, diff, branch, commit, push, PR) | Built-in **Git** panel | Use `git` | Git tools (with approvals in Agent mode) |

## See also

- [Choose a request type](/docs/guides/request-types/choose/)
- [Import and export by protocol](/docs/guides/request-types/portability/)
- [CLI (kurlo)](/docs/guides/cli-runner/)
- [MCP tools](/docs/guides/mcp-server/tools/)
