---
title: "MCP requests"
description: "Discover a server and call its tools or read resources and prompts."
---

<span id="mcp"></span>

An MCP request calls a [Model Context Protocol](https://modelcontextprotocol.io) server, the kind of server AI agents talk to, without an agent in the loop. Use it to check what a server offers and to call its tools with exact arguments while you build or debug it. Each call is an ordinary saved request that can be replayed, diffed, scripted and committed.

## Call a tool

1. Choose **MCP** in the method menu and enter the server's HTTP endpoint in the URL bar. To run a command on this computer, see [Start a local server](#start-a-local-server) (unreleased).
2. Press **Discover**. The panel names the server, its version and what it holds: tools, resources and prompts.
3. Choose a method. For `tools/call`, `resources/read` or `prompts/get`, also choose the tool, resource or prompt.
4. Fill in **Arguments**. Picking a tool seeds the editor from the tool's own input schema.
5. Press **Send**, or `Cmd/Ctrl Enter`.

![MCP request with a discovered server, a chosen tool and its result](../../../../../assets/screenshots/request-mcp.png)

For servers reached over HTTP, Kurlo uses the usual HTTP settings for authentication, proxies, client certificates, redirects and response size.

## Start a local server

**Unreleased.** MCP requests over stdio will be available in a future Kurlo release.

Kurlo can start a local MCP server and exchange messages over its standard input and output. Check the command before running a request from a shared workspace. The program runs on your computer with your permissions.

1. Choose **MCP** in the method menu, then **stdio** in the selector next to it.
2. Enter the command in place of the URL, for example `npx -y @modelcontextprotocol/server-everything`. Quote arguments that contain spaces, as in `node "/path/to/my server.js"`.
3. Add any environment variables on the **Env** tab. For an API token, reference a secret variable such as `{{apiToken}}` so the value stays out of the request file.
4. Press **Discover** or **Send**.

![MCP request that starts a local server with npx, with the tool result and the Server log tab](../../../../../assets/screenshots/request-mcp-stdio.png)

Kurlo starts the server on the first call and keeps it running between calls. Requests in the same workspace share a server when their command, environment and protocol version match. After you change these settings, the next call uses the new configuration. The old process stops when no other request uses it.

If the server crashes, the next call starts it again. After rebuilding a server, press **Restart server** to stop the shared process. Kurlo starts it again on the next call.

## Read the result

The response panel shows the result and the raw exchange. Additional tabs appear when the server sends notifications or writes to its log.

- **Result** shows the content blocks, `structuredContent` and any `inputRequests` returned by the tool.
- **Raw exchange** shows the JSON-RPC response, including individual frames for streamed HTTP responses.
- **Notifications** lists progress and log messages received during the call.
- **Server log** shows what a [local server](#start-a-local-server) wrote to stderr during the call. The first call includes the startup log (unreleased).

## What Kurlo checks for you

- **A tool that contradicts its own output schema is called out.** If the server publishes an `outputSchema` and its `structuredContent` does not match, the mismatch is listed as a warning. The content is still shown, because the server is the one at fault.
- **A tool whose `x-mcp-header` annotations the specification forbids cannot be called.** Kurlo names the reason instead of quietly dropping the tool from the list, which is what a conforming agent client does.
- **Headers the protocol derives from the body are yours to read, not to set.** `Mcp-Method`, `Mcp-Name`, `MCP-Protocol-Version` and the `Mcp-Param-*` headers are built from the call. A header of the same name in the Headers tab is replaced and you are told so, because a server must reject a request whose headers and body disagree.
- **Arguments must be a JSON object.** Kurlo checks this before anything is sent.

## Protocol versions

Over HTTP, Kurlo starts with protocol revision **2026-07-28**. Each stateless call is a single HTTP `POST` to the server's endpoint.

Most servers in use today were built for the earlier revisions **2025-11-25**, **2025-06-18** and **2025-03-26**, which need a session. Kurlo detects this on its own: when a server does not answer the stateless call, Kurlo sends `initialize` and `notifications/initialized`, keeps the `Mcp-Session-Id` the server hands out, and sends that call and later ones in the session. The panel then shows the revision next to the server's name, for example *MCP 2025-06-18*. If the server forgets the session, Kurlo opens a new one and sends the call again.

To pin a revision, set `mcpProtocolVersion` on the request in its YAML file.

Local servers start with an `initialize` handshake offering **2025-11-25** by default. Pin **2026-07-28** to skip the handshake for a stateless stdio server (unreleased).

## Limits and details

- **Discovery.** **Discover** uses the server's declared capabilities to decide which of `tools/list`, `resources/list` and `prompts/list` to call.
- **HTTP session handshake.** Kurlo uses the request's URL, headers and auth. The scripts run once around the call itself.
- **Local commands** (unreleased). The program starts in your home folder, so use full paths for scripts. Kurlo passes arguments directly to the program. Shell operators and expressions such as pipes, `&&` and `$VAR` have no special meaning. On macOS and Linux, Kurlo also looks up programs in your login shell's `PATH`. The process inherits your environment plus the variables on the **Env** tab.
- **Timeouts and cancellation** (unreleased). A local server has 30 seconds to answer `initialize`. Later calls use the request timeout. **Stop** cancels the call and leaves the process running. Quitting Kurlo stops all local servers.
- **Local servers outside the app** (unreleased). `kurlo run` skips MCP requests, and the [MCP server](/docs/guides/mcp-server/) refuses to run one that starts a command, so an assistant cannot start programs through it.
- **Not supported yet:** the old HTTP+SSE transport of revision `2024-11-05`, and `subscriptions/listen`.
- **Sampling** is declined: Kurlo has no model of its own to answer with.

## See also

- [AI requests](/docs/guides/request-types/ai/)
- [MCP server (kurlo mcp)](/docs/guides/mcp-server/)
- [Client certificates (mTLS)](/docs/guides/request-settings/client-certificates/)
