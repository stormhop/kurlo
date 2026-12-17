---
title: "Air-gapped & restricted networks"
description: "Deploy Kurlo offline, disable update checks centrally with policy.json or KURLO_DISABLE_UPDATES, and configure internal Git, proxies, secrets, and AI."
---

**Unreleased.** Centralized update policies (`policy.json` and `KURLO_DISABLE_UPDATES`) will be available in a future Kurlo release.

Kurlo runs locally without an account, license server, cloud sync, or telemetry. In an air-gapped or restricted corporate network, the only automatic outbound call is the startup check for new releases on GitHub, which you can disable centrally before anyone opens the app.

## Deploy Kurlo offline

1. Download the release artifact for your platform from the [releases page](https://github.com/stormhop/kurlo/releases/latest) on a machine with internet access and verify its checksum as described in [Verify the download](/docs/getting-started/installation/verify/).
2. Move the verified installer or binary into your internal software repository or deployment share.
3. Disable update checks across all managed machines using either a `policy.json` file or the `KURLO_DISABLE_UPDATES` environment variable (below).
4. Open **Settings → About** on one machine and confirm the updates row reads **Updates disabled** and **Update mode** is locked.

## Disable update checks centrally

Kurlo disables both startup update checks and manual update installation when either of the following is present:

### Policy file (`policy.json`)

Create a JSON file containing:

```json
{
  "disableUpdates": true
}
```

Place it in the system-wide policy path for your platform (writable only by administrators):

| Platform | System policy path |
|----------|--------------------|
| macOS | `/Library/Application Support/Kurlo/policy.json` |
| Windows | `%ProgramData%\Kurlo\policy.json` |
| Linux | `/etc/kurlo/policy.json` |

For portable deployments, Kurlo also reads a `policy.json` file placed next to the executable on Windows and Linux (or next to the `.AppImage` file on Linux). On macOS, Kurlo does not read `policy.json` from inside `Kurlo.app` so the app bundle stays intact.

### Environment variable

Set `KURLO_DISABLE_UPDATES=1` (also accepts `true` or `yes`, case-insensitive) in the machine environment, VDI image, or launch script.

When updates are disabled by either method:

- Kurlo makes zero requests to GitHub on startup or when **About** is opened.
- **Settings → About** shows **Updates disabled** (noting whether it comes from system policy or an environment variable) and locks **Update mode**.
- Calling the updater programmatically returns an error without opening a network connection.

## Working inside a restricted network

- **Proxies and internal CAs.** Configure an HTTP/HTTPS proxy and bypass rules under [Proxy configuration](/docs/guides/proxy/global/), or use your system proxy. Kurlo uses the operating system trust store for TLS certificates; for client certificates, see [Client certificates (mTLS)](/docs/guides/request-settings/client-certificates/).
- **Internal Git and API specs.** [Git-backed workspaces](/docs/guides/git-workspaces/) and [API specs](/docs/guides/openapi-sync/api-specs/) use your system `git` binary, so internal GitLab, Bitbucket, or Gitea servers work with your existing SSH keys, `~/.ssh/config`, and credential helpers.
- **Secret managers.** Self-hosted [Vault, Passwork, KeePassXC, and custom command providers](/docs/guides/environments/secret-managers/providers/) connect only to the host or local tool you configure.
- **Local AI models.** [Agent mode](/docs/guides/agent/) is off until you add an AI connection. To use it without internet access, connect Ollama, LM Studio, or any internal OpenAI-compatible endpoint in [Settings → AI](/docs/guides/settings/ai/).

## Limits and details

- A `policy.json` file larger than 64 KiB or containing invalid JSON is ignored so a broken policy file does not block startup. Unknown fields are ignored for forward compatibility.
- If both `KURLO_DISABLE_UPDATES` and `policy.json` are present, `KURLO_DISABLE_UPDATES` takes precedence when reporting the source.
- AI connections and secret-manager calls follow the system proxy environment variables rather than the proxy configured inside Kurlo. See [Privacy & security](/privacy/#what-leaves-your-machine) for the full list of outbound connections.
- Custom internal update mirrors (`latest.json` URL overrides) are not supported; distribute upgrades through your organization's package or endpoint management tool instead.

## See also

- [Auto-updates](/docs/getting-started/installation/updates/)
- [Verify the download](/docs/getting-started/installation/verify/)
- [Privacy & security](/privacy/)
- [Proxy configuration](/docs/guides/proxy/global/)
