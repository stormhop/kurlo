---
title: "MCP requests"
description: "Discover a server and call its tools or read resources and prompts."
---

<span id="mcp"></span>

An MCP request calls a [Model Context Protocol](https://modelcontextprotocol.io) server, the kind of server AI agents talk to, without an agent in the loop. Use it to check what a server offers and to call its tools with exact arguments while you build or debug it. Each call is an ordinary saved request that can be replayed, diffed, scripted and committed.

## Call a tool

1. Choose **MCP** in the method menu and put the server's endpoint in the URL bar.
2. Press **Discover**. The panel names the server, its version and what it holds: tools, resources and prompts.
3. Choose a method. For `tools/call`, `resources/read` or `prompts/get`, also choose the tool, resource or prompt.
4. Fill in **Arguments**. Picking a tool seeds the editor from the tool's own input schema.
5. Press **Send**, or `Cmd/Ctrl Enter`.

![MCP request with a discovered server, a chosen tool and its result](../../../../../assets/screenshots/request-mcp.png)

Auth, proxy, client certificates, redirects and the response cap are the ordinary HTTP ones: an MCP call is an HTTP request and carries the same settings.

## Read the result

The response panel has three views:

- **Result**: the content blocks the server returned, its `structuredContent`, and, when a tool asked for more input, the `inputRequests` it sent back.
- **Raw exchange**: the JSON-RPC envelope exactly as it arrived, including the individual frames when the server answered with a stream. This is the view that makes a failing tool call diagnosable.
- **Notifications**: the progress and log notifications a streamed answer carried before its result.

## What Kurlo checks for you

- **A tool that contradicts its own output schema is called out.** If the server publishes an `outputSchema` and its `structuredContent` does not match, the mismatch is listed as a warning. The content is still shown, because the server is the one at fault.
- **A tool whose `x-mcp-header` annotations the specification forbids cannot be called.** Kurlo names the reason instead of quietly dropping the tool from the list, which is what a conforming agent client does.
- **Headers the protocol derives from the body are yours to read, not to set.** `Mcp-Method`, `Mcp-Name`, `MCP-Protocol-Version` and the `Mcp-Param-*` headers are built from the call. A header of the same name in the Headers tab is replaced and you are told so, because a server must reject a request whose headers and body disagree.
- **Arguments must be a JSON object.** Kurlo checks this before anything is sent.

## Protocol versions

Kurlo speaks protocol revision **2026-07-28**, which is stateless: every call is a single HTTP `POST` to the server's endpoint.

Most servers in use today were built for the earlier revisions **2025-11-25**, **2025-06-18** and **2025-03-26**, which need a session. Kurlo detects this on its own: when a server does not answer the stateless call, Kurlo sends `initialize` and `notifications/initialized`, keeps the `Mcp-Session-Id` the server hands out, and sends that call and later ones in the session. The panel then shows the revision next to the server's name, for example *MCP 2025-06-18*. If the server forgets the session, Kurlo opens a new one and sends the call again.

To pin a revision, set `mcpProtocolVersion` on the request in its YAML file.

## Limits and details

- **Discovery.** **Discover** calls `server/discover`, then `tools/list`, `resources/list` and `prompts/list` only for the capabilities the server declares, so a server with no prompts is never asked for any.
- **Session handshake.** It carries the request's URL, headers and auth, but not its scripts, which run once around the call itself.
- **Not supported yet:** the **stdio** transport, so servers launched as a local command (`npx some-server`) cannot be reached; the old HTTP+SSE transport of revision `2024-11-05`; and `subscriptions/listen`.
- **Sampling** is declined: Kurlo has no model of its own to answer with.

## See also

- [AI requests](/docs/guides/request-types/ai/)
- [MCP server (kurlo mcp)](/docs/guides/mcp-server/)
- [Client certificates (mTLS)](/docs/guides/request-settings/client-certificates/)
