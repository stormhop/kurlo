---
title: "Run context and cookies"
description: "pm.info, pm.cookies and pm.execution for reading the current run, skipping a request, choosing the next one and running a saved one."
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

In a collection run, chooses the request that runs after this one. Pass a request's name or ID; `null` ends the current iteration. The last call wins, and a call in the test script wins over one in the pre-request script. `postman.setNextRequest` is the same function.

```js
if (pm.response.json().status !== "ready") pm.execution.setNextRequest(pm.info.requestName)
```

See [Choose the next request](/docs/guides/collection-runner/execution/#choose-the-next-request) for how the runner, `kurlo run` and `run_collection` follow it.

## `pm.execution.runRequest(nameOrId, options?)`

Runs a saved request and returns its response, so a login or a setup call lives in one place. The request runs with its own auth, headers, variables and scripts. What its scripts set, such as a token, is available to the calling script and to the request that is about to be sent.

```js
const login = pm.execution.runRequest("Auth/Login", { variables: { user: "demo" } })
pm.test("signed in", () => pm.expect(login.code).to.equal(200))
```

- Turn on **Allow pm.sendRequest** in the **Settings** tab of the calling request, or pass `--allow-send-request` to `kurlo run` and `kurlo mcp`.
- Pass a name, a path such as `Auth/Login`, or an ID. Kurlo looks in the same collection first, then in the rest of the workspace. Type `runRequest("` to pick a request from a list.
- `options.variables` sets values for this call only.
- The response has the same fields as the one from [`pm.sendRequest`](/docs/reference/scripting-api/send-request/). `await` works too. The result is `null` when the called request skips itself.
- Failed tests of the called request appear in the script output and do not fail the calling request.
- HTTP and GraphQL requests can be called, up to five levels deep. gRPC scripts cannot call requests.
- The time counts toward the [script timeout](/docs/guides/request-settings/timeouts-and-scripts/), which is 2 seconds unless you raise it.
- Collection variables that the called request sets are kept when both requests are in the same collection.

A collection or folder script also runs for the request it calls. Leave that request out, or it calls itself and stops with an error:

```js
if (pm.info.requestName !== "Login") pm.execution.runRequest("Login")
```

## See also

- [Variable scopes](/docs/reference/scripting-api/variables/)
- [Sending and receiving cookies](/docs/guides/cookies/sending/)
- [Data-driven runs](/docs/guides/collection-runner/data/)
