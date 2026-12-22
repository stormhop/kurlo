---
title: "Timers and async code"
description: "Use setTimeout, promises, async and await in scripts, and write tests that wait."
---

Scripts can wait. `async`, `await`, promises and timers work as in Postman, in the app, the Collection Runner, `kurlo run` and the MCP server.

```js
await new Promise(resolve => setTimeout(resolve, 1000))
pm.environment.set("startedAt", String(Date.now()))
```

`await` can be used at the top level of a script. Kurlo sends the request, or finishes the tests, only after all timers and promises are done.

| Function | Description |
|---|---|
| `setTimeout(callback, ms, ...args)` | Run `callback` once after `ms` milliseconds. Returns an ID for `clearTimeout`. |
| `setInterval(callback, ms, ...args)` | Run `callback` every `ms` milliseconds until `clearInterval`. |
| `setImmediate(callback, ...args)` | Run `callback` as soon as the current code ends. `clearImmediate` cancels it. |
| `queueMicrotask(callback)` | Run `callback` before the next timer. |

## Poll until something is ready

Turn on **Allow pm.sendRequest** in the request's **Settings** tab first.

```js
for (let attempt = 0; attempt < 10; attempt++) {
  const res = await pm.sendRequest(pm.environment.get("statusUrl"))
  if (res.json().status === "ready") break
  await new Promise(resolve => setTimeout(resolve, 500))
}
```

## Tests that wait

Pass an `async` function to `pm.test`, or take the `done` argument and call it. `done(error)` fails the test.

```js
pm.test("the order is visible", async () => {
  const res = await pm.sendRequest(pm.environment.get("orderUrl"))
  pm.expect(res.code).to.equal(200)
})

pm.test("runs later", done => {
  setTimeout(() => done(), 100)
})
```

A test whose promise never settles, or that never calls `done`, fails.

## Collection and folder scripts

Collection, folder and request scripts run in that order. Each one waits for the timers and promises of the one before it, so a token that a collection script fetches with `await` is ready in the request script.

## Limits

- Waiting for timers does not count toward the [script timeout](/docs/reference/scripting-api/send-request/#script-timeout). Running code and `pm.sendRequest` calls do.
- A script can run for up to 60 seconds in total, waits included. Clear an interval when you no longer need it, or the script stops with an error.
- An error in a timer, or a rejected promise that nothing handles, fails the script.
- Canceling the request stops the wait.

## See also

- [pm.sendRequest](/docs/reference/scripting-api/send-request/)
- [Assertions](/docs/reference/scripting-api/assertions/)
