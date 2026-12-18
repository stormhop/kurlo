---
title: "Air-gapped & restricted networks"
description: "Deploy Kurlo offline, manage updates with policy.json or an internal mirror, and trust a corporate CA and proxy for every connection."
---

**Unreleased.** Centralized policies (`policy.json`, `KURLO_DISABLE_UPDATES`, `KURLO_UPDATE_URL` and `KURLO_EXTRA_CA_CERTS`) will be available in a future Kurlo release.

Kurlo runs locally without an account, license server, cloud sync, or telemetry. In an air-gapped or restricted corporate network, the only automatic outbound call is the startup check for new releases on GitHub. You can disable it centrally or point it at an internal mirror before anyone opens the app.

## Deploy Kurlo offline

1. Download the release artifact for your platform from the [releases page](https://github.com/stormhop/kurlo/releases/latest) on a machine with internet access and verify its checksum and signature as described in [Verify the download](/docs/getting-started/installation/verify/).
2. Move the verified installer or binary into your internal software repository or deployment share.
3. Decide how machines get new versions: disable update checks and roll out upgrades with your endpoint management tool, or serve releases from an [internal update mirror](#use-an-internal-update-mirror).
4. If internal servers use a corporate certificate authority, add it with [`caCertificates`](#trust-an-internal-certificate-authority).
5. Open **Settings → About** on one machine and confirm the updates row reads **Updates disabled**, or that **Update source** shows your mirror's host.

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

For portable binaries or AppImages, a `policy.json` placed next to the executable or AppImage file is also read.

### Environment variable

Set `KURLO_DISABLE_UPDATES=1` (also accepts `true` or `yes`, case-insensitive) in the machine environment, VDI image, or launch script.

When updates are disabled by either method:

- Kurlo makes zero requests to GitHub on startup or when **About** is opened.
- **Settings → About** shows **Updates disabled** (noting whether it comes from system policy or an environment variable) and locks **Update mode**.
- Calling the updater programmatically returns an error without opening a network connection.

## Use an internal update mirror

To keep in-app updates without access to GitHub, copy each release to an HTTPS server inside your network and point Kurlo at it.

1. From the [releases page](https://github.com/stormhop/kurlo/releases/latest), download `latest.json`, the release files for your platforms and their `.minisig` signatures. `latest.json` lists which files each platform uses.
2. Put them in one folder on your server, for example `https://repo.corp.example/kurlo/`. You can keep `latest.json` unchanged: Kurlo looks for each file next to `latest.json` on your server.
3. Set the mirror in `policy.json`:

   ```json
   {
     "updateUrl": "https://repo.corp.example/kurlo/latest.json"
   }
   ```

   or set `KURLO_UPDATE_URL=https://repo.corp.example/kurlo/latest.json` in the machine environment.
4. Open **Settings → About** and select **Check for updates**. The **Update source** row shows your mirror's host.

For the next release, replace the files in the folder. Users then get the update in the mode they chose under **Update mode**.

Kurlo checks every file from the mirror the same way it checks a GitHub release: it verifies the SHA-256 checksum and the minisign signature against the Kurlo public key built into the app, and it requires the signature to name the version in `latest.json`. A changed file or an older release presented as a new one is rejected, so you do not need to trust the mirror server itself.

While a mirror is set:

- Kurlo never contacts GitHub for updates. Files listed in `latest.json` on another host are fetched from the mirror folder instead.
- The mirror must use `https://` and point to `latest.json`. A URL that does not, or that contains credentials, is reported in **About** and Kurlo does not check anywhere else.
- `disableUpdates` and `KURLO_DISABLE_UPDATES` take precedence over the mirror.
- `KURLO_UPDATE_URL` takes precedence over `updateUrl` in `policy.json`.

## Trust an internal certificate authority

When internal APIs, secret managers, AI gateways or the update mirror use certificates from a corporate CA that is not in the operating system's trust store, add the CA for every user:

```json
{
  "caCertificates": [
    "/etc/ssl/certs/corp-root.pem",
    "corp-issuing.pem"
  ]
}
```

A relative path is resolved from the folder that holds `policy.json`. You can also set `KURLO_EXTRA_CA_CERTS` to one or more file paths, separated by `:` on macOS and Linux and by `;` on Windows. PEM and DER files work.

These certificates are trusted in addition to the system store for requests, AI connections, secret managers, API specs and update checks. Users see them in [Settings → Certificates](/docs/guides/settings/certificates/) under **Managed by your organization** and can add their own there.

## Policy file reference

All fields are optional and can be combined:

```json
{
  "disableUpdates": false,
  "updateUrl": "https://repo.corp.example/kurlo/latest.json",
  "caCertificates": ["/etc/ssl/certs/corp-root.pem"]
}
```

| Field | Environment variable | Effect |
|-------|----------------------|--------|
| `disableUpdates` | `KURLO_DISABLE_UPDATES` | Turns off update checks and installation. |
| `updateUrl` | `KURLO_UPDATE_URL` | Fetches updates from an internal mirror instead of GitHub. |
| `caCertificates` | `KURLO_EXTRA_CA_CERTS` | Adds trusted CA certificates. The environment variable and every policy file add to the list. |

Kurlo reads the policy when it starts and when **About** opens, so a changed mirror applies without a restart. Certificate changes apply at the next start.

## Working inside a restricted network

- **Proxies.** Configure an HTTP, HTTPS or SOCKS5 proxy and bypass rules under [Proxy configuration](/docs/guides/proxy/global/), or choose **System** to follow the proxy environment variables. The same proxy carries requests, AI connections, secret managers, API specs, MCP sign-in and update checks. With **Off**, requests connect directly while Kurlo's own connections follow the environment variables. For client certificates, see [Client certificates (mTLS)](/docs/guides/request-settings/client-certificates/).
- **Internal Git and API specs.** [Git-backed workspaces](/docs/guides/git-workspaces/) and [API specs](/docs/guides/openapi-sync/api-specs/) use your system `git` binary, so internal GitLab, Bitbucket, or Gitea servers work with your existing SSH keys, `~/.ssh/config`, and credential helpers.
- **Secret managers.** Self-hosted [Vault, Passwork, KeePassXC, and custom command providers](/docs/guides/environments/secret-managers/providers/) connect only to the host or local tool you configure.
- **Local AI models.** [Agent mode](/docs/guides/agent/) is off until you add an AI connection. To use it without internet access, connect Ollama, LM Studio, or any internal OpenAI-compatible endpoint in [Settings → AI](/docs/guides/settings/ai/).

## Limits and details

- A `policy.json` file larger than 64 KiB or containing invalid JSON is ignored so a broken policy file does not block startup. Unknown fields are ignored for forward compatibility.
- If both `KURLO_DISABLE_UPDATES` and `policy.json` are present, `KURLO_DISABLE_UPDATES` takes precedence when reporting the source.
- Git and the Claude Code and Codex agents run as separate programs and use their own proxy and certificate settings. Secret-manager CLIs such as `op`, `aws` and `az` do too. See [Privacy & security](/privacy/#what-leaves-your-machine) for the full list of outbound connections.
- The mirror serves in-app updates for the portable binaries, the macOS app and the Linux AppImage. Windows MSIX packages are upgraded by opening the next package.

## See also

- [Auto-updates](/docs/getting-started/installation/updates/)
- [Verify the download](/docs/getting-started/installation/verify/)
- [Certificates](/docs/guides/settings/certificates/)
- [Privacy & security](/privacy/)
- [Proxy configuration](/docs/guides/proxy/global/)
