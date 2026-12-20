---
title: "Cover an endpoint with Agent mode or MCP"
description: "Connect an AI model inside Kurlo or wire Claude Code and Cursor through kurlo mcp to create requests, run them, and add tests."
---

By the end of this tutorial, an AI assistant reads your API definition and workspace, adds a request with tests for an endpoint, runs it against a safe environment, and leaves clean YAML ready to commit. It takes about ten minutes.

You will need a Kurlo workspace with a running local or staging API, plus either an AI connection (OpenRouter, RouterAI, API key, Ollama, LM Studio, Claude Code, or Codex) or an external MCP client.

## 1. Protect production and mark a sandbox

Before letting any assistant run requests, set your safety boundaries in **Environments**:

1. Mark production environments **Protected** so neither Agent mode nor `kurlo mcp` can read or run against them.
2. Mark your local or disposable test environment **Sandbox** if you want Agent mode to send non-`GET` requests there without prompting on every call.

Secrets always reach your API while staying masked as `[secret]` in everything the model sees. See [Secret variables and environment safety](/docs/guides/environments/secrets/).

## 2. Option A: Work inside Kurlo with Agent mode

1. Open **Agent** in the activity bar and connect a model in **Settings → AI**, or select your installed **Claude Code** or **Codex** CLI. See [Open the agent](/docs/guides/agent/start/) and [Local agents](/docs/guides/agent/local-agents/).
2. Drop your OpenAPI file into the message box or use [Attach file](/docs/guides/agent/context/).
3. Pick your collection and sandbox environment in the message box. Ask the agent to cover an endpoint from your file.

```text
Find POST /orders in the attached OpenAPI file, add a saved request to the Shop collection, run it, and add status and JSON schema tests.
```

4. Review each approval card: Agent mode shows the exact YAML diff before writing and waits for your approval on writes and non-`GET` calls outside a sandbox.
5. Open **Activity** if you want to inspect every tool call or revert a change.

## 3. Option B: Drive Kurlo from Claude Code, Codex, or Cursor over MCP

1. Install Kurlo's MCP server into the AI clients on your machine in one command:

```bash
npx -y @kurlo/cli mcp install --env Local
```

Add `--project` to write shared `.mcp.json` and `.cursor/mcp.json` files for your whole team. See [Connect an assistant](/docs/guides/mcp-server/connect/).

2. In your coding agent, ask it to use the `cover_endpoint` or `sync_collection` prompt (or simply say: *"Add a Kurlo request with tests for `POST /orders` and run it"*).
3. The assistant writes the same YAML files the desktop app uses, and Kurlo reloads the updated collection live.

## 4. Diagnose a failing call without copy-pasting

If a request you just sent in the desktop app fails, ask your assistant *"why did my last request fail?"*. Through `diagnose_last_failure` and `get_history_entry`, it inspects the status, headers, body, and test errors from Kurlo's history directly.

## Next steps

- Review all guardrails in [Approvals and permissions](/docs/guides/agent/approvals/) and [MCP permissions](/docs/guides/mcp-server/permissions/).
- Add workspace instructions for the team in [Team notes](/docs/guides/agent/team-notes/).
- Browse the full list of [MCP tools](/docs/guides/mcp-server/tools/).
