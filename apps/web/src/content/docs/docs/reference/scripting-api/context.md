---
title: "Run context and cookies"
description: "pm.info, pm.cookies and pm.execution for reading the current run, skipping a request and choosing the next one."
---

Inspect run metadata with `pm.info`, read jar cookies with `pm.cookies`, and control execution flow with `pm.execution`.

## `pm.info`

Read-only facts about the current run.

| Property | Description |
|----------|-------------|
| `pm.info.requestName` | The request's name |
| `pm.info.eventName` | `"prerequest"` or `"test"` |
| `pm.info.iteration` | Current iteration (1-based) |
| `pm.info.iterationCount` | Total iterations in this run |

In a collection or folder script, type `pm.info.requestName === "` to pick a saved request from the current collection.

![Request name suggestions in a test script](../../../../../assets/screenshots/script-completion-requests.png)

## `pm.cookies`

Read-only access to the cookies the request's jar would send for this URL. Domain, path, and `Secure` matching is already applied.

| Method | Description |
|--------|-------------|
| `pm.cookies.get(name)` | Cookie value, or `undefined` |
| `pm.cookies.has(name)` | Whether the cookie is present |
| `pm.cookies.names()` | Array of cookie names |

## `pm.execution.skipRequest()`

Called from a **pre-request** script, skips the send entirely. The request is reported as skipped rather than failed, so a conditional request does not fail a collection run or a `kurlo run` exit code. Calling it from a test script does nothing — the response already exists.

```js
// Only hit the billing API when the environment opts in.
if (pm.environment.get("mode") !== "live") pm.execution.skipRequest()
```

## `pm.execution.setNextRequest(nameOrId)`

**Unreleased.** `setNextRequest` will be available in a future Kurlo release.

In a collection run, chooses the request that runs after this one. Pass a request's name or ID; `null` ends the current iteration. The last call wins, and a call in the test script wins over one in the pre-request script. `postman.setNextRequest` is the same function.

```js
if (pm.response.json().status !== "ready") pm.execution.setNextRequest(pm.info.requestName)
```

See [Choose the next request](/docs/guides/collection-runner/execution/#choose-the-next-request) for how the runner, `kurlo run` and `run_collection` follow it.

## See also

- [Variable scopes](/docs/reference/scripting-api/variables/)
- [Sending and receiving cookies](/docs/guides/cookies/sending/)
- [Data-driven runs](/docs/guides/collection-runner/data/)
