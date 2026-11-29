---
title: "Server-Sent Events (SSE)"
description: "Subscribe to an event stream and see events as they arrive."
---

<span id="server-sent-events"></span>

Use SSE for an endpoint that keeps a response open and pushes events, such as live notifications or progress updates. An SSE request is an HTTP request that stays open instead of finishing.

## Subscribe to a stream

1. Create an HTTP request.
2. Set the method to `SSE`.
3. Enter the stream URL and any auth or headers.
4. Press **Connect**, or `Cmd/Ctrl Enter`.

Events appear as they arrive, in the same [message log](/docs/guides/request-types/websocket/#the-message-log) as WebSocket: filter events or connection events, search them, clear or restore them, and see the response headers in **Headers**. Press `Cmd/Ctrl Enter` again to disconnect.

![SSE request connected with incoming stream events](../../../../../assets/screenshots/request-sse.png)

Reconnection is configurable in [SSE-specific settings](/docs/guides/request-settings/streaming/#sse-specific-settings).

## Streams from a POST

The `SSE` method subscribes with a `GET` and no body. An endpoint that streams events back from a `POST`, as most LLM APIs do in streaming mode, is sent as an ordinary `POST`: Kurlo reads the stream until the server closes it and shows the raw events as the response body, within the request timeout. For language models, an [AI request](/docs/guides/request-types/ai/) shows the answer as a conversation instead.

## Limits and details

- **Headers.** Kurlo adds `Accept: text/event-stream`, `Cache-Control: no-cache` and `Connection: keep-alive` when building the request.
- **No scripts.** A subscription is opened rather than sent, so it has no Scripts tab and pre-request and test scripts do not run.
- **History.** The session is written to history once the stream connects or errors.
- **Event list size.** The list keeps a bounded number of the latest events so the interface stays responsive.
