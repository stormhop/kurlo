---
title: Privacy & security
description: Kurlo is local-first. What stays on your machine, what leaves it, and how your data is protected.
---

Kurlo is a local-first desktop application. There is no Kurlo backend, account system, cloud sync, usage analytics, crash reporting, or telemetry. Network access occurs only for product features that require it, such as requests, Git operations, OAuth flows, schema introspection, and update checks.

This page explains what the Kurlo app stores, when it connects to the network, and how kurlo.dev measures visits.

None of it has to be taken on trust: Kurlo is open source under the MIT license, so every claim below can be checked against the code at [stormhop/kurlo](https://github.com/stormhop/kurlo), and the binaries can be reproduced from that source.

![Settings → About showing the app version and runtime info](../../assets/screenshots/settings-about.png)

## What Kurlo stores on your machine

Workspace state, requests, environments, request history, cookies, secrets, and preferences are written to local disk. Request history records what was sent and what came back, including the response body, which is stored in its own file under `history/` and encrypted with the same key as the rest of the local profile. A response over 2 MB keeps only its head, and a binary response keeps no body at all. Kurlo is a single-tenant, file-based application:

| Platform | Location |
|----------|----------|
| macOS    | `~/Library/Application Support/Kurlo/` |
| Windows  | `%AppData%\Kurlo\` |
| Linux    | `~/.config/Kurlo/` or `$XDG_CONFIG_HOME/Kurlo/` |

Inside that directory you may find:

- `requests.json` — an AES-256-GCM encrypted JSON envelope containing local profile state, history, workspace cookies, Git-local secret values, and storage metadata.
- `secret-providers.json` — which [secret providers](/docs/guides/environments/secret-managers/) you trust on this device and the tokens or keys you saved for them, encrypted with the same key as `requests.json`. Values fetched from providers are never written to disk.
- `request-store.key` — a base64-encoded recovery copy of the encryption key, written with owner-only `0600` permissions.
- `request-store.key.dpapi` — an additional Windows DPAPI-protected key copy.
- `preferences.json` — the configured default workspace location, cookie sync settings, and [AI connections](/docs/guides/settings/ai/#ai) with their keys encrypted by the request-store key. Other UI preferences are stored by the desktop WebView.
- `agent-chats/` — [agent](/docs/guides/agent/) chats and copies of sent attachments, encrypted on disk. Kurlo keeps up to 200 unarchived chats across the local profile for up to 90 days of inactivity. Archived chats and their attachments are kept until you delete them. Markdown exports are unencrypted files saved at a location you choose.
- `agent-activity/` — the encrypted log of tool calls made by the agent and by assistants connected through `kurlo mcp`, with the files they changed, kept for 30 days.
- `workspaces/` — the default folder-backed YAML workspace location.
- `api-specs/` — partial Git clones cached when you add [API specs from Git](/docs/guides/openapi-sync/api-specs/).
- `app-icon.ico` (Windows) or `app-icon.png` (Linux) — the built-in app icon image written when you choose a custom [app icon](/docs/guides/settings/appearance/#app-icon).

For [Capture proxy](/docs/guides/capture-proxy/), Kurlo keeps a bounded session in memory and writes larger bodies in plaintext to owner-only temporary files, removing them when you start a new session or close Kurlo normally. HAR exports and saved requests persist. While **Use as system proxy while recording** is on, Kurlo updates your system's automatic proxy setting and restores it afterwards. To decrypt HTTPS for hosts you list, Kurlo creates a local certificate authority whose private key stays in Kurlo's configuration folder and is never uploaded. Capture rules, including any response bodies and header values you enter, are saved in plain text in `capture-rules.json`, and paths of recently opened and exported HAR files stay in local storage on this device. Kurlo omits common credential headers and sensitive query keys from captures. The agent in Kurlo, and an MCP client started with `--capture-har`, can read captured headers and bodies; they go to the model provider you connected, with secrets saved in Kurlo replaced by `[secret]`. Bodies, paths, and custom fields can still contain secrets, so review them before sharing.

If you select another workspace folder or Git repository, its shared YAML files live at that selected path. Those files are intentionally human-readable and are not encrypted as a unit.

You can move, back up, or delete this directory at any time. Deleting it returns Kurlo to a clean state on next launch.

## Encryption at rest

The request store is encrypted with **AES-256-GCM**:

- A fresh 256-bit key is generated locally the first time Kurlo starts.
- The key is additionally stored in the OS credential store wherever possible:
  - **macOS** — Keychain (the same store used by Safari / login items)
  - **Windows** — DPAPI (current user; non-exportable to another user account)
  - **Linux** — libsecret via `secret-tool` (GNOME Keyring, KWallet, etc.)
- Kurlo also keeps `request-store.key` as a recovery copy even when the credential-store write succeeds. This avoids losing encrypted data if the credential-store entry disappears.
- The recovery file is owner-readable only, but it is not protected by another secret. Anyone who can read both `requests.json` and `request-store.key` can decrypt the local profile.
- Every encrypted payload uses a unique random nonce. There is no nonce reuse across writes.

For folder/Git workspaces, Kurlo replaces sensitive YAML values with `{{kurloSecret:...}}` placeholders and stores the real values inside the encrypted local profile.

## What leaves your machine

A few bounded categories of network calls happen on your behalf:

1. **Requests you send.** This is the whole point — when you press Send, Kurlo opens a connection to the host you typed in the URL bar. The request is built on your machine and sent directly unless you configured a system, global, or per-request proxy.
2. **Auto-update checks.** By default, after launch and when you press *Check for updates*, Kurlo fetches `latest.json` from the public release repository (`github.com/stormhop/kurlo`) over HTTPS. Release builds verify the downloaded binary by SHA-256 and minisign signature. Choose **Manual** under **Settings → About → Update mode** to skip the request on launch, disable update checks centrally with `KURLO_DISABLE_UPDATES=1` or `policy.json`, or have Kurlo fetch `latest.json` and the release files from an internal mirror instead of GitHub (see [Air-gapped & restricted networks](/docs/getting-started/installation/air-gapped/)) (unreleased). No usage data is included in the request.
3. **OAuth 2.0 authorization and token calls.** Kurlo can open the provider's authorization page and call the authorization/token endpoints you configured.
4. **GraphQL schema introspection.** When you load a GraphQL schema URL in the Schema tab, Kurlo sends a standard introspection query to that URL.
5. **Git remotes.** Clone, fetch, pull, push, remote tests, and remote branch actions contact the Git server you configured.
6. **OpenAPI, Swagger, and WSDL URLs.** Importing an OpenAPI, Swagger, or WSDL document from a URL fetches the link through Kurlo's request sender, so it honours your proxy settings and response cap without attaching cookies. [OpenAPI sync](/docs/guides/openapi-sync/) re-fetches a linked URL when you check for changes or on its periodic schedule. [API specs from Git](/docs/guides/openapi-sync/api-specs/) fetch configured Git repositories on demand and every 30 minutes while the app is open.

7. **AI connections.** When you test an AI connection or load its models, Kurlo calls that provider's model list (and, for OpenRouter, its key check) with your key. Connecting OpenRouter opens openrouter.ai in your browser; after you approve, OpenRouter sends the browser to `kurlo.dev/connect/openrouter/`, a static page that forwards it to Kurlo on `127.0.0.1`, and Kurlo exchanges the code for a key at `openrouter.ai/api/v1/auth/keys`. The code passes through that page's URL but cannot be exchanged without a secret that never leaves Kurlo, and it expires after ten minutes. If kurlo.dev cannot be reached, OpenRouter returns to `localhost` directly. *Find local models* only contacts `127.0.0.1` ports 11434 and 1234. These calls use the proxy set in **Settings → Proxy**; with the proxy **Off**, they follow the proxy environment variables (unreleased).

8. **Secret managers.** When a request uses a [linked variable](/docs/guides/environments/secret-managers/), or you test or browse a provider, Kurlo calls the address in the provider settings: Vault, AWS, Google Cloud (and Google's token endpoint), Azure Key Vault (and Microsoft's sign-in endpoint), Doppler or Infisical. It runs the `op`, `aws`, `gcloud`, `az`, `bws` or `doppler` CLI, connects locally to KeePassXC over its browser-integration socket, or runs the program of a `command` provider on your computer. Vault OIDC sign-in opens your browser and listens on the redirect address on `localhost`. All of this happens only for providers you trust on this device. Calls Kurlo makes itself use the proxy set in **Settings → Proxy** (with the proxy **Off**, the proxy environment variables) (unreleased); the CLIs use their own proxy settings.

Proxy settings can route these requests through your selected system or custom proxy. There is no separate telemetry channel or first-launch ping.

[Collection documentation](/docs/guides/cli-runner/docs/) is generated locally as a standalone HTML file. It hides marked secrets, recognized credential values and values from protected environments. The file can still contain ordinary variable values, request bodies, prompts and saved responses. Review the HTML before sharing it.

## Ports Kurlo opens on your machine

Five features bind a local listener. Four are loopback-only (`127.0.0.1`, and `::1` for the OpenRouter sign-in), so nothing on your network can reach them. [Capture proxy](/docs/guides/capture-proxy/) also binds `127.0.0.1` by default and accepts LAN connections only when you explicitly turn on LAN access. None of them is open unless you start it.

| Listener | When it exists | What it serves |
|----------|----------------|----------------|
| OAuth 2.0 redirect | Only while an Authorization Code sign-in is in flight, on an ephemeral port | The single `/callback` that receives the authorization code, then closes |
| OpenRouter sign-in | Only while *Connect OpenRouter* is waiting (at most five minutes), on an ephemeral port | The single `/callback` that receives OpenRouter's code, then closes |
| [Cookie sync](/docs/guides/cookies/sync/#sync-cookies-from-your-browser) bridge | While cookie sync is on (ports 3199-3203) | Pairing and the WebSocket a paired browser pushes cookies over. Extension origins only; a web page probing the port gets a `403` |
| [Mock server](/docs/guides/mock-server/) | While you have it running, on the port you choose | The saved examples of the collection you pointed it at — status, headers and body as recorded. Any program on your machine that can reach the port can read them, so treat a mock made from real responses accordingly. In a browser, only a page served from this machine is answered; a site on another host gets a `403` |
| [Capture proxy](/docs/guides/capture-proxy/) | While recording in **Capture** or running `kurlo proxy`, on the port you choose | An HTTP/HTTPS proxy that records traffic and applies local rules. Binds `127.0.0.1` by default; listens on LAN interfaces only if you opt in |

## Scripting safety

Pre-request and test scripts run in a sandboxed JavaScript VM.

- The sandbox blocks module imports, processes, filesystem access, and direct network sockets. `require` resolves only [bundled libraries](/docs/reference/scripting-api/compatibility/#require).
- The default limit is **2 seconds** per script. You can set a timeout of up to 60 seconds per request.
- Scripts can make HTTP calls through [`pm.sendRequest`](/docs/reference/scripting-api/send-request/) when the request opts in. These calls use Kurlo's request engine.

## Cookies

By default Kurlo maintains a cookie jar across requests, just like a browser. Cookies are stored in encrypted `requests.json`. You can:

- Inspect and edit cookies per domain in the **Cookies** section of the sidebar.
- Clear cookies for a domain or for the whole workspace from that section.
- Disable the cookie jar for an individual request in *Per-request settings*.

Cookies are never transmitted anywhere except in the request to the domain that set them, following standard browser rules.

**Cookie sync** (**Cookies → Browser sync** in the sidebar) is off unless you turn it on. When on, Kurlo opens a listener bound to `127.0.0.1` that a browser extension can find and ask to connect to; you approve the request in Kurlo by matching a six-digit code, and only then does Kurlo hand over a token. The extension then holds a WebSocket to that port and pushes cookies for the domains you allowlist there, and only those. The token and the allowlist are stored in `preferences.json`. Cookies travel browser -> Kurlo over loopback only, and a snapshot replaces what the jar held for those domains. *Disconnect* mints a new token and drops the browser immediately.

## Data export and deletion

- **Export** - *Settings -> General -> Data -> Export all data* writes workspace data, history, cookies, secrets, and selected preferences to a plaintext JSON file you choose. External Git repositories, the global proxy password, and some local UI preferences are not bundled. See [Backup & recovery](/docs/guides/backup-recovery/).
- **Import** — replaces the current profile with a previous export. This is destructive; Kurlo shows a confirmation dialog before running.
- **Delete** — quit Kurlo and remove the directory listed under [What Kurlo stores on your machine](#what-kurlo-stores-on-your-machine).

## Documentation feedback

When you rate a documentation page, kurlo.dev sends the page path, your vote, and any reason you select to its GoatCounter instance. The feedback form has no free-text field and sends no account details.

## Reporting a security issue

If you find a vulnerability, please follow the process in our [security policy](https://github.com/stormhop/kurlo/blob/main/SECURITY.md). Please do not file public GitHub issues for security problems.

## Local coding agents

Connecting Codex starts the installed CLI on this computer. The CLI owns authentication and sends conversation content and tool results to its configured provider. ChatGPT sign-in uses the official Codex flow; Kurlo does not collect subscription access or refresh tokens. Kurlo saves the executable path and default model in its preferences and associates each local chat with a native Codex session ID.

Kurlo's chat copy is encrypted in its profile. Codex separately stores native sessions and credentials according to its own settings. Deleting a Kurlo chat or removing the connection does not delete the native Codex copy or sign you out. Workspace changes still pass through Kurlo's approval controls.

Claude Code runs through the installed CLI. Its configured provider receives prompts and tool results. Kurlo associates its encrypted chat with the native Claude Code session ID. The CLI manages its credentials and native transcript separately from Kurlo.
