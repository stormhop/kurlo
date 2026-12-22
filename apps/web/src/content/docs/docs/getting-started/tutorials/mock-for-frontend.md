---
title: "Mock an API for your frontend"
description: "Save real responses as examples and serve them from a local mock server while the backend is down or unfinished."
---

When the backend is not ready, is down, or is hard to put into the state you need, your frontend can talk to a mock instead. In this tutorial you record a few responses, serve them from a local mock server, and point a browser app at it. It takes about ten minutes.

The examples use an orders API with `GET /orders` and `GET /orders/:id`. Replace them with your own endpoints.

## 1. Collect responses as examples

Every response the mock serves is a saved [example](/docs/guides/examples/). Get them in whichever way suits you:

- **From a working server.** Send `GET {{baseUrl}}/orders`, then choose **Save as example** in the response's **•••** menu. Name it after the case, such as `Two orders`.
- **From a spec.** [Import an OpenAPI spec](/docs/guides/import-export/openapi/): the responses it declares become examples straight away.
- **From history.** Open a row's **•••** menu in [request history](/docs/guides/history/) and choose **Save as example**. This is the way to keep a response you can no longer reproduce.

Do the same for `GET {{baseUrl}}/orders/8123`. Kurlo saves it with the path template `/orders/:id`, so it answers for any order ID.

## 2. Add the cases your UI needs

A frontend needs more than the happy path. Add one example per state you want to show:

- **An empty list.** Send `GET /orders?status=archived` and save the response as `No archived orders`. An example with query parameters answers only requests that carry them, so plain `/orders` still gets `Two orders`.
- **An error.** Send `GET /orders/0`, save the response as `Server error`, then open the request's **Examples** tab and set its status to `500` and its body by hand.

See [Match requests to examples](/docs/guides/mock-server/matching/) for how the mock picks between examples.

## 3. Start the mock server

1. Click the server icon in the activity rail to open the **Mock** tab.
2. Pick the collection.
3. Press **Start server**.

The status bar shows the base URL, such as `http://127.0.0.1:3100`. Click it to copy it.

![The mock server panel: running on port 3100, one route from a saved example, and a request log with one matched and one unmatched call](../../../../../assets/screenshots/mock-server.png)

## 4. Point the frontend at it

Replace the API's base URL in your frontend's configuration with the mock's, for example in a Vite project's `.env.local`:

```text
VITE_API_URL=http://127.0.0.1:3100
```

Restart the dev server and load the page. The mock answers CORS requests from any page served on `localhost`, `127.0.0.1` or `::1`, so a frontend on another port works without extra setup.

## 5. Fix what the mock cannot answer

Watch the request log in the **Mock** tab while you click through the app. Each row shows the method, the path, the status and the example that answered.

An **unmatched** row means no example covers that call. Either the frontend asks for the wrong path, or you have not recorded it yet. The 404 the frontend gets lists the routes that do exist. Save an example for the missing call, and the running mock picks it up without a restart.

To try a different response, edit the example's body or status in the request's **Examples** tab. The mock reloads it at once, keeping its port and its log.

## Good to know

- The mock listens only on `127.0.0.1`, so it is not reachable from other machines.
- It serves recorded responses as they are: no templating, no HTTPS, no matching on the request body, and no fall-through to the real API.
- It stops when Kurlo quits.

See [Mock server scope and limits](/docs/guides/mock-server/limits/) for the details.

## Next steps

- [Compare live responses against an example](/docs/guides/examples/use/) to notice when the real API stops matching your mock.
- [Reproduce recorded response times](/docs/guides/mock-server/debug/#reproducing-recorded-response-times) to test loading states.
- [Share the examples through Git](/docs/getting-started/tutorials/share-with-git/), so the whole team mocks the same API.
