---
title: "Agent mode and MCP"
description: "Fix missing Claude Code or Codex CLIs, protected environment blocks, wrong MCP workspaces, and stdio limits."
---

Fix setup, permission, and workspace issues in Agent mode and `kurlo mcp`.

## Claude Code or Codex is not detected

GUI apps on macOS and Windows sometimes start without the `PATH` entries added in your shell profile (such as `nvm`, `volta`, or a custom global npm prefix).

1. Confirm the CLI is installed (`claude --version` or `codex --version`).
2. In **Settings → AI**, click the **Claude Code** or **Codex** card, then **Choose executable** and select the full path to the `claude` or `codex` binary.
3. If the card shows **Signed out**, click **Sign in** to complete the CLI's official browser login, then click **Reconnect**.

## Agent refuses to run against an environment

Environments marked **Protected** are blocked from both Agent mode and `kurlo mcp` by design — for example, to keep agents away from production credentials. Switch the chat or MCP call to a non-protected environment (such as `Local` or `Staging`), or uncheck **Protected** in the environment menu only if you intend to allow agent access.

## Agent asks for approval on every request

By default, Kurlo lets read-only HTTP methods (`GET`, `HEAD`, `OPTIONS`) run automatically and asks before any other HTTP method, protocol mutation, or workspace file change.

- Add safe development hosts under **Trusted hosts** or mark a development environment as a **Sandbox** so requests to it run without prompting.
- Workspace file edits always show a diff card unless you switch the approval mode for that chat.

## `kurlo mcp` serves the wrong workspace or cannot see source files

- With no workspace path argument, `kurlo mcp` serves whichever workspace the desktop app last had open. Pass the folder containing `kurlo.yml` explicitly (`kurlo mcp ./api --env Staging`) when you want a fixed Git workspace.
- Project code tools (`list_files`, `read_file`, `search_code`) and local file imports require `--project-root <path>` (or `CLAUDE_PROJECT_DIR` when started by Claude Code).
- If `kurlo mcp` refuses to edit files, check whether `--read-only` was passed in your MCP client config.

## `run_request` rejects a local stdio MCP request

By design, `kurlo mcp` and Agent mode refuse to run saved MCP requests that use the `stdio` transport, so an assistant cannot start arbitrary local commands through a collection. Run local stdio MCP requests directly from the request editor instead.

## See also

- [Local agents](/docs/guides/agent/local-agents/)
- [Approvals and permissions](/docs/guides/agent/approvals/)
- [Connect an assistant](/docs/guides/mcp-server/connect/)
- [Read-only mode and protected environments](/docs/guides/mcp-server/permissions/)
