---
title: "CLI flags and protocol"
description: "Every kurlo mcp flag, the docs it serves to agents, and the protocol it speaks."
---

The command-line flags of `kurlo mcp`, and what it implements of the Model Context Protocol.

## Flags

| Flag | Meaning |
|------|---------|
| `--env NAME` | Environment used when a call does not name one. |
| `--timeout MS` | Per-request timeout, overriding request settings. |
| `--insecure`, `-k` | Turn off TLS certificate verification for every request. |
| `--allow-send-request` | Let scripts call `pm.sendRequest`. Off by default, as in `kurlo run`. |
| `--project-root <path>` | Connect a read-only source folder for project tools and file imports. |
| `--capture-har <path>` | Share captured URLs, headers, bodies, and stream messages from a local HAR file. |
| `--read-only` | Offer only the tools that read and run. |

## Docs for agents

The Kurlo documentation is available in plain Markdown for language models: [llms.txt](https://kurlo.dev/llms.txt) indexes every page with links to its standalone `.md` file (replace any doc URL's trailing `/` with `.md`, for example `https://kurlo.dev/docs/guides/mcp-server/tools.md`), and [llms-full.txt](https://kurlo.dev/llms-full.txt) combines all pages in one file.

## Protocol

The server speaks MCP over stdio with newline-delimited JSON-RPC. It supports the `initialize` handshake of the 2024-11-05 through 2025-11-25 revisions, and the stateless 2026-07-28 revision's `server/discover`. It offers tools and prompts, and no resources. Tool results carry the JSON as text and as `structuredContent`. A call can be cancelled with `notifications/cancelled`.

To try the server by hand, pipe JSON-RPC into it:

```bash
printf '%s\n' '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_requests","arguments":{}}}' | kurlo mcp
```

## See also

- [Connect an assistant](/docs/guides/mcp-server/connect/)
- [MCP tools](/docs/guides/mcp-server/tools/)
- [Flags and exit codes](/docs/guides/cli-runner/options/)
