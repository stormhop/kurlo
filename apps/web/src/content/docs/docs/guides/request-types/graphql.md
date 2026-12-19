---
title: "GraphQL"
description: "Send queries and mutations, run subscriptions over WebSocket, provide variables, and explore a schema."
---

A GraphQL request sends queries and mutations as a `POST` and runs subscriptions over a WebSocket. It stores the query, the variables and the operation name together, and can build an operation for you from the server's schema.

## Send a query

1. Create a **GraphQL Request** and enter the endpoint URL.
2. Write the operation in **Query**, and its variables as JSON in **Variables**.
3. Press **Query**, or `Cmd/Ctrl Enter`.

![GraphQL request with query editor and JSON response](../../../../../assets/screenshots/request-graphql.png)

Auth, headers, scripts, environments, cookies and the response viewer work as for HTTP. The **Settings** tab is the same as for HTTP requests too: timeout, HTTP version, TLS verification, client certificate, redirects, proxy and cookie jar apply to queries, mutations and schema introspection.

## Build an operation from a schema

1. Open **Query** and select **Use GraphQL introspection**. If the editor is compact, open **Explorer** first. Select **Query editor** to return to the query. Kurlo uses the request's auth and headers. You can also import a schema from a local SDL or introspection JSON file; the **Schema** tab holds it.
2. In **Query builder**, expand a type to browse its fields and check the fields you want in the response. You can select fields from more than one branch. For an interface or union, expand a concrete type to select fields inside an inline fragment.
3. Choose **Query** beside the URL to send the operation. The example below asks for a book's title, year and author's name.

![GraphQL query builder with checked book and author fields and the resulting operation](../../../../../assets/screenshots/graphql-query-builder.png)

### Arguments and variables

Selecting a field with a required argument creates a typed variable, binds it to the argument and adds an initial value in **Variables**. Click **Variables** beside the argument to set the value before sending. For example, `book(id: $id)` with `{"id": "1"}` reads book 1.

![GraphQL variables editor and the book returned for the selected ID](../../../../../assets/screenshots/graphql-builder-variables.png)

For an optional argument, enter a GraphQL literal such as `10` or `"paperback"`, or choose **Use variable**. Press **Enter** or leave the input to apply it. You can also enter an existing variable name such as `$limit`.

### Edit the text and the tree together

You can edit the same operation in **Query editor**. Each checkbox controls all direct selections of that field under the same path in the active operation; aliases and named fragment spreads stay in the text editor. Use the operation menu above the tree to select another named operation or add an operation the schema supports.

## Subscriptions

When the selected operation is a `subscription`, the button beside the URL reads **Subscribe** instead of **Query**, and Kurlo sends it over a WebSocket rather than as an HTTP `POST`.

1. Enter the GraphQL endpoint as the URL. Kurlo connects to the same address over WebSocket: `http://` becomes `ws://` and `https://` becomes `wss://`. If the server serves subscriptions on another path, use that path.
2. Write the subscription in **Query editor**, or add one from the operation menu of the query builder. When the document has several operations, select the subscription by name.
3. If the server reads credentials from the connection, open **Connection payload** next to **Variables** and enter a JSON object, such as `{"authorization": "Bearer {{token}}"}`. Kurlo sends it in `connection_init`. The tab appears for subscriptions, or when a payload is already saved.
4. Choose **Subscribe**. The response panel shows the WebSocket message log: the frames Kurlo sends, the server's `connection_ack` and one message for each event. Choose **Unsubscribe** to stop.

The handshake carries the request's auth, headers and cookies, and uses its proxy and certificate settings. For a subscription, the **Settings** tab shows only the settings of its WebSocket connection, and the timeout limits the handshake.

## Limits and details

- **Variable cleanup.** Removing a field or switching an argument to a literal removes variable definitions the operation no longer uses.
- **Resizing the tree.** When the tree and the editor are side by side, focus the divider and press the left or right arrow to resize the tree.
- **Subscription protocols.** Kurlo offers the `graphql-transport-ws` protocol of the [`graphql-ws`](https://the-guild.dev/graphql/ws) library and the older `graphql-ws` protocol of `subscriptions-transport-ws`, and uses the one the server picks. A `Sec-WebSocket-Protocol` header on the request replaces this choice.
- **Pings.** Kurlo answers protocol pings and keep-alive messages and marks them as system messages, so the **Connection events** filter shows them apart from **Received** and **Sent** events.
- **Ending a subscription.** It ends when the server sends `complete` or an error, and Kurlo then closes the connection. **Unsubscribe** sends `complete` (`stop` for the older protocol) before it closes. If the server does not acknowledge `connection_init` within 30 seconds, Kurlo reports it and disconnects.
- **Scripts and automation.** Pre-request and test scripts do not run for a subscription. The Collection Runner, `kurlo run` and MCP tools send GraphQL requests over HTTP only, so they skip subscriptions.
- **Not supported.** GraphQL over Server-Sent Events (`graphql-sse`).
- **Export.** Exports keep GraphQL where the target format supports it.

## See also

- [Streaming request settings](/docs/guides/request-settings/streaming/)
- [Test scripts](/docs/guides/scripting/tests/)
- [Import and export by protocol](/docs/guides/request-types/portability/)
