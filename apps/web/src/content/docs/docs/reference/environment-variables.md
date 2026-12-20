---
title: Environment variables
description: Every environment variable read by Kurlo, the CLI, and its secret manager providers.
---

Kurlo, the `kurlo` CLI, and built-in secret manager providers read these environment variables from the process environment. Use this page as a quick reference for CI pipelines, managed workstations, and air-gapped deployments.

## Updates, certificates, and storage

| Variable | Where it applies | Effect |
|----------|------------------|--------|
| `KURLO_DISABLE_UPDATES` | Desktop app | Set to `1` or `true` to turn off update checks and hide update controls. Overrides `policy.json` (unreleased). |
| `KURLO_UPDATE_URL` | Desktop app | Base `https://` URL of an internal update mirror serving `latest.json` and release binaries. Overrides `policy.json` (unreleased). |
| `KURLO_EXTRA_CA_CERTS` | Desktop app | Path(s) to extra root CA files (PEM or DER), separated by `:` on macOS/Linux or `;` on Windows. Merged with `caCertificates` from `policy.json` (unreleased). |
| `KURLO_DISABLE_KEYCHAIN` | Desktop app, CLI | Set to `1` or `true` to skip the OS credential store and use only the `0600` recovery file `request-store.key`. Useful in headless CI or containers without a keyring daemon. |

## Proxy

When **Settings → Proxy** is set to **System**, Kurlo follows the standard Go HTTP proxy variables. When **Settings → Proxy** is **Off**, requests go direct while Kurlo's own background connections still respect these variables.

| Variable | Effect |
|----------|--------|
| `HTTP_PROXY` / `http_proxy` | Proxy URL for plain HTTP connections. |
| `HTTPS_PROXY` / `https_proxy` | Proxy URL for HTTPS connections. |
| `NO_PROXY` / `no_proxy` | Comma-separated hostnames, domains, or CIDRs that bypass the proxy. |

See [Proxy configuration](/docs/guides/proxy/) for precedence and bypass matching.

## Secret managers

When a credential is not saved on the device — or when running `kurlo run`, `kurlo load`, `kurlo openapi check`, or `kurlo mcp` in CI — providers fall back to these environment variables.

| Provider | Variables |
|----------|-----------|
| HashiCorp Vault / OpenBao | `VAULT_TOKEN`, `VAULT_SECRET_ID` (AppRole), `VAULT_USERNAME` and `VAULT_PASSWORD` (LDAP / Userpass) |
| 1Password | `OP_SERVICE_ACCOUNT_TOKEN` |
| AWS Secrets Manager & Parameter Store | `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_SESSION_TOKEN`, `AWS_PROFILE`, `AWS_SHARED_CREDENTIALS_FILE`, `AWS_MFA_CODE` |
| Google Secret Manager | `KURLO_GCP_SERVICE_ACCOUNT_KEY` (full JSON key content), `GOOGLE_APPLICATION_CREDENTIALS` (path to JSON key file), `CLOUDSDK_CONFIG` (gcloud config directory) |
| Azure Key Vault | `AZURE_CLIENT_SECRET` (for app-registration auth) |
| Bitwarden Secrets Manager | `BWS_ACCESS_TOKEN` |
| Passwork (unreleased) | `PASSWORK_HOST`, `PASSWORK_TOKEN`, `PASSWORK_MASTER_KEY` |
| Doppler | `DOPPLER_TOKEN` |
| Infisical | `INFISICAL_TOKEN`, `INFISICAL_UNIVERSAL_AUTH_CLIENT_SECRET` |
| KeePassXC | `KEEPASSXC_ASSOCIATION_ID`, `KEEPASSXC_ASSOCIATION_KEY` |
| Environment variables provider | Any variable name referenced by a linked workspace variable |

For `kurlo load run`, Kurlo also passes secret values into Grafana k6 through k6's process environment. See [Providers and permissions](/docs/guides/environments/secret-managers/providers/) and [CLI, CI, Runner, and load tests](/docs/guides/environments/secret-managers/ci-and-automation/).

## CLI, MCP, and platform paths

| Variable | Where it applies | Effect |
|----------|------------------|--------|
| `CLAUDE_PROJECT_DIR` | `kurlo mcp` | Used as the default project root when `--project-root` is not passed and Claude Code launches the MCP server. |
| `XDG_CONFIG_HOME` | Linux desktop & CLI | Base directory for Kurlo's config folder (`$XDG_CONFIG_HOME/Kurlo/` instead of `~/.config/Kurlo/`). |
| `XDG_DATA_HOME` | Linux desktop | Base directory for the custom app-icon `.desktop` launcher override. |
| `APPDATA` / `LOCALAPPDATA` | Windows desktop & CLI | Locates Kurlo's app data (`%APPDATA%\Kurlo\`), Google Cloud credentials, and installed AI client configs during `kurlo mcp install`. |
| `SHELL` | macOS / Linux desktop | Used to read your login-shell `PATH` when starting local stdio MCP servers. |
| `APPIMAGE` / `APPDIR` | Linux AppImage | Detected by the in-app updater to replace the running AppImage file on update. |

## See also

- [Air-gapped & restricted networks](/docs/getting-started/installation/air-gapped/)
- [Providers and permissions](/docs/guides/environments/secret-managers/providers/)
- [Flags and exit codes](/docs/guides/cli-runner/options/)
- [Privacy & security](/privacy/)
