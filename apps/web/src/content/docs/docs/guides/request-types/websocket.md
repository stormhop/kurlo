---
title: "WebSocket"
description: "Connect to a WebSocket endpoint and send or save frames."
---

A WebSocket request opens a connection to a `ws://` or `wss://` URL and keeps it open, so you can send messages and watch replies arrive.

## Connect and send messages

1. Choose **WebSocket** in the method menu and enter the URL, for example `wss://echo.example.com/socket`.
2. Add headers, and auth in **Authorization**, if the server checks them during the handshake. Bearer, Basic, Digest and API-key auth go out with the upgrade request as they would on an ordinary send, and so do cookies from the jar.
3. Press **Connect**, or `Cmd/Ctrl Enter`.
4. Type a text or binary payload in **Message** and press **Send**, or `Cmd/Ctrl Enter` in the editor.
5. Press **Disconnect** when you are done.

The response panel records the handshake with its request and response headers, every frame in both directions, and text, binary, ping, pong, close, reconnect and error events. Reconnecting and the maximum message size are set in [streaming settings](/docs/guides/request-settings/streaming/).

![WebSocket request with sent payload and echoed frame](../../../../../assets/screenshots/request-websocket.png)

## The message log

WebSocket, Socket.IO, SSE, MQTT, gRPC and Kafka share one message log. Its header shows the status, the number of messages and their size, then **Messages** with its count and a second tab with the connection's details: **Headers**, gRPC **Metadata** and **Trailers**, MQTT **Connection**, or Kafka **Scripts**.

On **Messages**:

- The filter shows all messages, only **Received** or **Sent** ones, or **Connection events**. Kafka filters by topic instead.
- The search button finds text in the messages. **Clear filter** brings back the full list when nothing matches.
- The trash button clears the log, and **Restore** brings the cleared messages back.

The newest message is at the top. WebSocket, Socket.IO and SSE keep the latest 3,000 messages of a connection; the header still counts every message that arrived, and when older ones were dropped, hovering the count and the line at the end of the log say how many are kept. Click a message to open it in full: long lines wrap to the width of the panel, and once you scroll to the end of an opened message the wheel moves on through the log. Before the first connection, the panel shows only what to do next and the shortcut that does it.

## Saved messages

**Saved** in the Message tab keeps messages you send again and again: a subscribe frame, a ping in your own format, a test payload.

1. Type the message, open **Saved**, name it and press **Save current**.
2. Click a saved message to put it back in the editor, or use its send button to send it straight away while connected.

Saved messages are stored with the request as `savedMessages` in its YAML file, so they are shared through Git with the rest of the collection. Socket.IO requests have the same menu next to the event name; a saved Socket.IO message keeps the event name, every argument and the **Ack** setting.

![Saved WebSocket messages in the Message tab](../../../../../assets/screenshots/websocket-saved-messages.png)

## Limits and details

- **No scripts.** There is no Scripts tab: the handshake does not run pre-request or test scripts.
- **Closing.** Sending a close frame ends the session even when the server never answers it: Kurlo waits one second for the server's reply, then closes the connection.
- **Long logs.** The log shows 200 messages at a time, with **Show 200 older** below them.
- **Saved message limits.** A request keeps up to 100 saved messages of up to 256 KB each; at the limit **Save current** is turned off until you delete one. From nine messages on, a search field above the list finds messages by name, content, event or argument. A request file that already holds more than 100 shows the first 100 and finds the rest by search; nothing is removed.
