---
title: "AI connections"
description: "Connect Codex, Claude Code and model providers, and add MCP servers for the agent."
---

Connect the models and coding agents that power Kurlo's agent and AI requests.

## AI

The page opens with three cards under **Agents**: **Kurlo agent**, **Claude Code** and **Codex**. Each card shows whether the agent is ready, its model and its account, and **In use** marks the agent the Agent tab runs on. Click a card to open its page; **AI** in the breadcrumb at the top goes back.

![AI settings with three agent cards: Kurlo agent in use, Claude Code ready to connect and Codex not installed](../../../../../assets/screenshots/settings-ai.png)

**Claude Code** and **Codex** pages handle sign-in, the model, plan limits and the path to the CLI. See [Local agents](/docs/guides/agent/local-agents/) for setup.

The **Kurlo agent** page lists the model connections under **Models** and the [MCP servers](/docs/guides/agent/integrations/#mcp-servers-for-the-agent) that give the agent extra tools. An [AI request](/docs/guides/request-types/ai/#ai) can use one of these connections or its own provider URL and credentials.

![Kurlo agent settings with model choices for OpenAI-compatible, OpenRouter, RouterAI, Anthropic and OpenAI connections](../../../../../assets/screenshots/settings-ai-models.png)

Choose a connection under **Models**. If you already have one, click **Add** to see all four options.

- **OpenRouter.** Click **Connect OpenRouter**, or choose **OpenRouter** under **Add**. Kurlo opens openrouter.ai in your browser, where Kurlo asks for a key labelled `Kurlo`. After you approve, the browser passes through kurlo.dev back to the Kurlo app on a one-time local address, and the key is saved. You pay OpenRouter directly and can use Claude, GPT, Gemini and other models with one account. Click **Reopen browser** if you closed the tab, or **Cancel** to stop. The sign-in expires after five minutes.
- **RouterAI.** Click **Connect RouterAI** or choose **RouterAI** under **Add**. In the browser, sign in at routerai.ru, choose an account and review the spending limit before you approve. The browser returns directly to Kurlo on this computer. Choose a model in the RouterAI row. The list includes models that can reply with text. For the agent, avoid models marked **No tools**. RouterAI bills your account in rubles. Signing in again updates the saved key and keeps your model selection.
- **API key.** Click **Add key**, or choose **API key** under **Add**, choose Anthropic, OpenAI or OpenAI-compatible (enter its base URL, such as `https://llm.example.com/v1`), and paste the key. **Test** checks the key and loads the provider's models; choose one and click **Save**.
- **Local model.** Click **Find local models**, or choose **Local model** under **Add**. Kurlo looks for Ollama on port 11434 and LM Studio on port 1234 on this machine and lists their models. For another OpenAI-compatible server, enter its URL and click **Check**. Nothing leaves your computer.

Kurlo loads each connection's models when the page opens, so the list is usually ready when you open it. Model lists open with a search field: type part of a name, use the arrow keys and press `Enter`. If a provider can't list its models, the list says why and offers **Try again**. **Recommended** marks models that handle tool calls well, and **No tools** marks models whose provider reports no tool support.

Kurlo keeps up to ten connections. The first one becomes the default. The model next to a connection opens its model list, and the **⋯** menu beside it has **Make default**, **Reload models** and **Remove…**, which asks once more before it deletes the connection and its key. An AI request whose provider is **Kurlo connection** uses the default connection, and the [agent](/docs/guides/agent/) starts new chats with it.

Keys are encrypted with the same key as the local profile, which Kurlo keeps in the system keychain, and are stored in `preferences.json`. They are never written to workspace YAML or shown in the interface: a connection shows only a hint such as `sk-ant-…XYZ`, and when a provider repeats the key in an error, Kurlo shows `[your key]` instead. Checking a key, listing models and agent replies use the proxy set in [Settings → Proxy](/docs/guides/settings/proxy/) (with the proxy **Off**, the proxy environment variables), and trust the certificates added in [Settings → Certificates](/docs/guides/settings/certificates/).
