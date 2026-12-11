---
title: "Test results"
description: "Read pre-request output, test results and script logs in the Scripts tab."
---

After a send, the **Scripts** tab of the response shows what the request's scripts did: whether each test passed, and what they logged.

## Scripts view (test results)

The *Scripts* tab is enabled whenever a request had a pre-request or test script attached. It groups results into blocks:

![Passing test result and script output after an HTTP request](../../../../../assets/screenshots/response-viewer-tests.png)

- **Pre-request** — outcome of the pre-request script and any logs emitted via `pm.log(...)`. If the pre-request script errored, the request was not sent.
- **Tests** — each `pm.test(name, assertion)` is rendered as a green tick or red cross with the assertion name. The header shows a summary like `4/5 passed`.
- **Logs** — anything emitted with `pm.log(...)` from inside the test script.

If a request had no scripts attached, this tab shows *"No scripts ran for this request."*

## Filter and copy the output

Type in **Filter** above the blocks to keep only the tests and log lines that contain the text, for example a test name or a value you logged. Letter case is ignored, and `Esc` clears the filter.

**Copy** puts the shown output on the clipboard as plain text: one line per test with `PASS` or `FAIL` and its error, then the logs. You can also select any test name, error or log line with the mouse and copy it.

For the full script API, see the [Scripting API reference](/docs/reference/scripting-api/).

## Common gotchas

- **"This endpoint returned an SSE stream."** Your request used a regular method but the server replied with `text/event-stream`. Switch the request to SSE mode and press *Connect*.
- **Binary download with the wrong Content-Type.** Some servers send `application/json` for what's actually a `.pdf` or `.zip`. Kurlo checks the bytes to detect the response type. Use **Save to file** to keep the binary body.
- **"Response body is empty"** with a non-2xx status. Some APIs return a status code but no body (e.g. 204 No Content). This is shown as an empty body view, not an error.
- **Slow rendering on huge JSON.** For a response of several megabytes of densely nested JSON, choose **Text** in the [format menu](/docs/guides/response-viewer/body/#choosing-a-format) to skip formatting.
