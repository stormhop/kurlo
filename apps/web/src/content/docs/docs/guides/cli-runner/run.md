---
title: "Run a collection with kurlo run"
description: "Run a workspace's collections from the terminal and read the summary kurlo run prints."
---

`kurlo run` sends the requests of a workspace from the terminal, runs their scripts and assertions, and exits with an error code when anything fails. It reads the same files as the app, so what passes in the app passes in CI.

## Quick start

```bash
kurlo run ./my-workspace --env Staging
```

```
✓ GET https://api.example.com/health → 200  42ms  [2/2 tests]
✓ POST https://api.example.com/login → 200  88ms  [1/1 tests]

2 requests, 2 passed, 0 failed · 3/3 assertions · 131ms
```

The first argument is the workspace directory (the folder that contains `kurlo.yml`); it defaults to the current directory, so inside a workspace you can just run `kurlo run --env Staging`.

## What it runs

- **HTTP, GraphQL, [Kafka](/docs/guides/request-types/kafka/), [NATS](/docs/guides/request-types/nats/) and [RabbitMQ requests](/docs/guides/request-types/rabbitmq/)**, in workspace order by default.
- A script can [choose the next request](/docs/guides/collection-runner/execution/#choose-the-next-request) or end the current iteration with `pm.execution.setNextRequest(null)`.
- **Pre-request and test scripts** — the same sandboxed JavaScript `pm.*` API as the app. Assertions become the pass/fail signal.
- **Collection defaults** — a collection's auth, headers, scripts, and settings are applied exactly as they are in the app, so a request set to **Inherit auth** authenticates in CI too.
- **Variable chaining**: a value a test writes with `pm.environment.set(...)` is visible to later requests in the same run, so a login step can hand a token to the requests after it.
- **Browser checks**: a request with [browser emulation](/docs/guides/browser-security/) turned on, by itself or through its collection, is sent the way the browser would send it, and a CORS or CSP refusal fails the run. Keep it on for the requests your frontend makes, and CI catches a CORS change before the frontend ships.

`kurlo run` runs the JavaScript pre-request and test scripts saved on the request and inherited from its folder and collection.

`kurlo run` skips SSE, WebSocket, Socket.IO, gRPC, MCP, and AI requests. Use the [desktop Collection Runner](/docs/guides/collection-runner/) for gRPC. A request whose pre-request script calls `pm.execution.skipRequest()` is reported as skipped and does not fail the run.

### Error statuses

A 4xx or 5xx status does not fail a request by itself: only transport errors, script errors, and failed tests or assertions do. The [desktop Collection Runner](/docs/guides/collection-runner/reports/#pass-and-fail-rules) is stricter and also fails such a response when the request has no tests.

To catch error statuses in CI, add this to the **Tests** of the collection. It runs for every request in it. For a request that expects an error, check `pm.info.requestName` first, as in `if (pm.info.requestName !== "Missing order")`:

```js
pm.test("no error status", () => pm.expect(pm.response.code).to.be.below(400))
```

Scripts get the same sandbox as the app, including [`pm.crypto` and `CryptoJS`](/docs/reference/scripting-api/crypto/) for request signing. Two capabilities are opt-in because they change what a run can do:

- `pm.sendRequest` needs `--allow-send-request`. Without it, a script that calls it fails, which keeps a CI run from making unannounced HTTP calls.
- Scripts are capped at 2000 ms; raise it with `--script-timeout` when a heavy assertion suite or signing step needs longer.
