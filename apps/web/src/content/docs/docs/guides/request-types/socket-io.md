---
title: "Socket.IO"
description: "Work with namespaces, events, arguments, and acknowledgements."
---

Use a Socket.IO request for a server built on Socket.IO. It speaks the Socket.IO protocol, with namespaces, named events and acknowledgements, rather than raw WebSocket frames.

## Connect and emit an event

1. Choose **Socket.IO** in the method menu and enter the server URL.
2. Pick the client version, **v2** or **v3**, and check the path (usually `/socket.io`) and the namespace (usually `/`).
3. In **Events**, tick the events to listen to. The tab counts the ticked events.
4. Press **Connect**, or `Cmd/Ctrl Enter`.
5. Enter an event name and its arguments, turn on **Ack** if the server answers with an acknowledgement, and press **Send**.

Events appear in the same [message log](/docs/guides/request-types/websocket/#the-message-log) as WebSocket, with their namespace, direction, arguments, and system and error rows. **Headers** shows the handshake headers.

![Socket.IO request with event payload and acknowledgement](../../../../../assets/screenshots/request-socketio.png)

Events you emit often can be kept in [**Saved**](/docs/guides/request-types/websocket/#saved-messages) next to the event name, with every argument and the **Ack** setting.

## Limits and details

- **Arguments.** Empty arguments are not sent. To send an empty string, write `""` in JSON.
- **Handshake.** Cookies, headers and the Authorization tab are applied to the Engine.IO handshake, unless the request turns off the cookie jar.
- **Reconnecting.** Set the number of reconnect attempts and the interval between them in the request settings.
- **No scripts.** As with WebSocket, there is no Scripts tab.
