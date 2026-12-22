---
title: "gRPC"
description: "Discover or import services, send protobuf messages, and read responses."
---

A gRPC request calls a method on a gRPC server. You write the message as JSON, and Kurlo encodes it as protobuf using the service definition from server reflection or a `.proto` file.

## Call a method

1. Choose **gRPC** in the method menu and enter the target: `host:port`, or a `grpc://` or `grpcs://` style target.
2. Open **Service definition** and choose **Use server reflection** if the server supports it. Otherwise choose a [`.proto` spec of the workspace](/docs/guides/openapi-sync/proto-asyncapi/), or select a `.proto` file and use **Add import path** for the files it imports.
3. Select the service and method.
4. Write the message in **Message** as JSON in protobuf JSON shape. Once a method is selected, the empty editor shows its example; **Use example message** puts it in the editor. An empty message sends the method's default message.
5. Add metadata in **Metadata** if the server needs it. **Bulk edit** takes pasted `key:value` lines.
6. Press **Invoke**, or `Cmd/Ctrl Enter`.

The response panel shows the messages, the response metadata, the trailers, and script output and test results.

![gRPC request with selected method and response messages](../../../../../assets/screenshots/request-grpc.png)

gRPC requests support pre-request and test scripts, environment variables, collection defaults and runner reports.

## Interactive streaming

Client-streaming and bidirectional methods are interactive in the editor:

1. Select the method and press **Invoke**. Kurlo opens the stream and sends nothing yet.
2. Write a message in the **Message** tab and press **Send**, or the send shortcut while the editor has focus. `{{variables}}` are resolved when you send. Repeat for every message.
3. Press **End stream** when you are done. The server then sends its response or finishes its stream, and the trailers and test results appear.

Sent and received messages appear in **Messages** as they happen, so a bidirectional call shows each reply next to the message that caused it. **Cancel** ends the call without waiting for the server.

![Bidirectional gRPC stream with Send and End stream in the Message tab and replies in the message log](../../../../../assets/screenshots/request-grpc-stream.png)

The request timeout in **Settings** limits only connecting to the server. Once the stream is open, it stays open while you write the next message, until you press **End stream** or **Cancel**, or the server ends it.

## Saved messages

**Saved** keeps messages you send often with the request, as in [WebSocket requests](/docs/guides/request-types/websocket/#saved-messages). Load one, or send it straight away. On a unary or server-streaming method, sending a saved message invokes the method with it. On a client-streaming or bidirectional method, it opens the stream if none is open and sends the message on it.

## Long streams

**Messages** has the same header as the WebSocket [message log](/docs/guides/request-types/websocket/#the-message-log): filter **Received** or **Sent** messages, search them, or clear the list and **Restore** it.

## Mutual TLS

For servers that require mutual TLS, set a **Client certificate (mTLS)** in the gRPC **Settings** tab. It works the same way as for HTTP (see [Client certificate](/docs/guides/request-settings/client-certificates/#client-certificate-mutual-tls)) and is sent whenever the call uses TLS: **Use TLS** on, or a `grpcs://` target. Reflection uses the same connection, so it works against mTLS servers too.

## Move gRPC requests to and from Postman

To bring a native gRPC request from Postman, import its [Postman v3 folder or `*.request.yaml` file](/docs/guides/import-export/postman/#postman-v3-folders). To take one into Postman, [export its collection as a Postman v3 folder](/docs/guides/import-export/postman/#export-to-postman-v3). Add the service's `.proto` files in Postman if the server does not support reflection.

## Limits and details

- **Invalid messages.** Invalid JSON is not sent: the editor marks the error. In a stream, a message the method cannot accept, such as one with a field of the wrong type, is listed as an error and the stream stays open. Fields the method does not know are ignored.
- **Collection Runner.** The runner is not interactive: on a streaming method it sends every JSON object in the message, one after another, and then ends the stream.
- **Message list.** The list shows the newest 200 messages; **Show 200 older** adds the next ones, and they stay shown as new messages arrive. After a clear, only messages that arrive later are shown while the stream goes on.
- **Very long streams.** A long server stream keeps its latest 500 messages in the Messages list and the response body. Messages keep their numbers, so the list then starts at the first one still kept; the response size still counts every message received.
