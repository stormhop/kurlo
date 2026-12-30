<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset=".github/assets/profile-logo-dark.png">
  <img src=".github/assets/profile-logo-light.png" alt="Kurlo" width="104" height="104">
</picture>

# Kurlo

**The fast, free, open-source API client.**<br>
HTTP, GraphQL, gRPC, Kafka, NATS, RabbitMQ, MQTT and SOAP, saved as YAML in your repo.<br>
Built-in AI agent, optional. Use your own model, Claude Code or Codex.<br>
No account, no paid plan, no telemetry.

[![Latest release](https://img.shields.io/github/v/release/stormhop/kurlo)](https://github.com/stormhop/kurlo/releases/latest)
[![CI](https://github.com/stormhop/kurlo/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/stormhop/kurlo/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**[Download](https://kurlo.dev/download/)** · [Website](https://kurlo.dev/) · [Docs](https://kurlo.dev/docs/) · [All features](https://kurlo.dev/features/) · [Changelog](https://kurlo.dev/changelog/)

<img src="apps/web/src/assets/screenshots/request-editor.png" alt="A POST request in Kurlo with its JSON body, the 200 response and a passing test" width="900">

</div>

## Fast and small

Kurlo is built with Go and the system WebView instead of Electron.

|                 | Kurlo      | Bruno  | Postman | Insomnia |
|-----------------|------------|--------|---------|----------|
| Time to open    | **0.66 s** | 1.34 s | 1.69 s  | 2.39 s   |
| Memory          | **185 MB** | 456 MB | 497 MB  | 704 MB   |
| Download, macOS | **33 MB**  | 175 MB | 202 MB  | 387 MB   |

<sub>Medians of 5 warm starts on a Mac with M4 Pro, 22 December 2026. Memory of all app processes after 15 s.
Kurlo 3.3.4, Bruno 4.4.0, Postman 12.42.1, Insomnia 13.5.0.</sub>

## Free for the whole team

Every feature is free for a team of any size. You share a workspace through any Git host, and there is nothing to sign up for.
Compare Kurlo with [Postman](https://kurlo.dev/vs/postman/), [Insomnia](https://kurlo.dev/vs/insomnia/) and [Bruno](https://kurlo.dev/vs/bruno/).

## What you get

- **[Git workspaces](https://kurlo.dev/docs/guides/git-workspaces/).** Every request is a readable YAML file, reviewed in the same pull request as the API change.
- **[Agent mode](https://kurlo.dev/agent/).** Optional. Use your own model, Claude Code or Codex to run requests, explain failures and write tests. Every change waits for your approval, and the model sees `[secret]` instead of your secret values.
- **[Every protocol](https://kurlo.dev/docs/guides/request-types/).** HTTP, GraphQL, gRPC, WebSocket, Socket.IO, SSE, Kafka, NATS, RabbitMQ, MQTT, SOAP, MCP and AI requests share the same environments.
- **[Import](https://kurlo.dev/docs/guides/import-export/).** Bring collections from Postman, Insomnia, Bruno, OpenAPI, HAR or cURL. Postman `pm.*` scripts [keep working](https://kurlo.dev/docs/reference/scripting-api/compatibility/).
- **[Secret managers](https://kurlo.dev/docs/guides/environments/secret-managers/).** Link variables to Vault, 1Password, AWS, Google Cloud, Azure and others. Git keeps only the reference.
- **[Mock server](https://kurlo.dev/docs/guides/mock-server/).** Serve saved examples on localhost before the real endpoint exists.
- **[API specs](https://kurlo.dev/docs/guides/openapi-sync/api-specs/).** Pin the specs you depend on and see what changed before you take a new version.
- **[Capture proxy](https://kurlo.dev/docs/guides/capture-proxy/).** Record what your browser or phone sends and save it as a request.
- **[Browser rules](https://kurlo.dev/docs/guides/browser-security/).** Send a request with CORS and CSP checks, the way a browser would.
- **[Load tests](https://kurlo.dev/docs/guides/load-testing/).** Turn saved requests into a k6 test.
- **[Code snippets](https://kurlo.dev/docs/guides/code-generation/).** Copy a request as cURL, Python, Go or any of 14 targets.

## Install

| Platform               | Get it                                                             |
|------------------------|--------------------------------------------------------------------|
| macOS 15 or later      | `brew install --cask kurlo` or [`.dmg`](https://kurlo.dev/download/), Apple Silicon and Intel |
| Windows 10/11          | [Installer, `.msix` or portable](https://kurlo.dev/download/), x64 and arm64 |
| Linux                  | [`.AppImage`](https://kurlo.dev/download/), x64                    |

Releases are signed. Here is how to [verify a download](https://kurlo.dev/docs/getting-started/installation/verify/).

## In CI and in your terminal

The CLI works without the desktop app. Run a workspace's requests and tests in your pipeline:

```bash
npx -y @kurlo/cli run ./workspace --env CI
```

In GitHub Actions, use [`stormhop/kurlo-action`](https://github.com/marketplace/actions/kurlo-api-tests). It adds a job summary, marks the failed request files and can comment on the pull request.

Give Claude Code, Codex and Cursor your saved requests, with secrets masked:

```bash
npx -y @kurlo/cli mcp install --env Staging
```

Read more about [CI](https://kurlo.dev/docs/guides/cli-runner/) and the [MCP server](https://kurlo.dev/mcp/).

## Contributing

Bug reports and pull requests are welcome. [CONTRIBUTING.md](CONTRIBUTING.md) covers building from source, tests and code style.
Report security problems privately, as described in [SECURITY.md](SECURITY.md).

## Support Kurlo

A ⭐ helps other people find Kurlo. You can also [support development](https://kurlo.dev/support/) with a
[one-time tip](https://www.donationalerts.com/r/evgeny_storm) or a [Boosty subscription](https://boosty.to/kurlo).

## License

[MIT](LICENSE)
