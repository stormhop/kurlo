---
title: "Timing and iterations"
description: "Set iterations and delays, run requests in parallel, or choose the next request from a script."
---

Control the pace of a run: how many times it repeats, how long it waits between requests, and whether requests run one at a time or in parallel.

## Timing and parallelism

The header sums up the run before you start it: selected requests, iterations, the total number of calls and the order. Use **Delay between requests** when a server rate-limits or when order matters. Sequential runs wait between each request. Parallel runs execute one iteration at a time and wait between iterations.

Choose **In parallel** under **Order & pacing** only for independent requests. If a test mutates shared environment values, keep the run sequential so each request sees the latest values from the previous request.

**Max concurrent requests** caps how many run at the same time (default 8, maximum 64). Raise it for fast, independent read-only endpoints; lower it when the server rate-limits or when a large collection would otherwise open more sockets than the machine is happy with. Kurlo keeps up to 64 idle connections per host between requests, so parallel requests reuse their TCP and TLS connections instead of reconnecting.

## Iterations

In the request list, clear or select the checkbox of a folder to skip or run all its requests, subfolders included. A dash means that only some of them are selected.

Set **Iterations** to repeat the selected set. Each execution gets its own result row.

Iterations are ignored when a data file is loaded; the number of rows in the file becomes the iteration count.

## Choose the next request

A pre-request script or test script can repeat a request or jump ahead in a sequential run. For example, put this in the **Tests** tab of **Poll job** to repeat it until the job finishes, then run **Report**.

```js
const status = pm.response.json().status
pm.execution.setNextRequest(status === "done" ? "Report" : "Poll job")
```

- Pass the name or ID of a request in the run. Kurlo looks for an exact ID first, then the first matching name in run order.
- Type `setNextRequest("` in a script to pick a request of the collection from a list. When several requests share a name, the list shows their folders and inserts the ID of the one you pick.
- `pm.execution.setNextRequest(null)` ends the current iteration. The next iteration starts from the first request again.
- The last call wins. Tests run after pre-request scripts, so they can override the next request. A pre-request script can also choose the next request when it calls `pm.execution.skipRequest()`.
- Imported scripts can use the equivalent `postman.setNextRequest(...)`.

The runner, `kurlo run` and the MCP server's `run_collection` follow the same rules.

### Limits and details

- Only requests selected for the run can be reached. Running a folder limits the jumps to that folder.
- If the target is missing, the current request fails and the iteration ends.
- The loop limit is 10,000 requests per iteration, or the number of selected runnable requests if that is larger. The MCP server also limits the entire `run_collection` call to 10,000 requests.
- With **In parallel** selected, each request runs once per iteration. The runner reports that it ignored `setNextRequest`.
- A request sent with **Send** outside the runner ignores it.

## See also

- [Data-driven runs](/docs/guides/collection-runner/data/)
- [Rules and reports](/docs/guides/collection-runner/reports/)
- [Load testing with k6](/docs/guides/load-testing/)
