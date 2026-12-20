---
title: "Secret managers"
description: "Fix untrusted providers, missing CLIs, expired sessions, Vault paths, KeePassXC locks, and CI exit code 2."
---

Resolve the most common issues when linking environment variables to Vault, 1Password, AWS, Google Cloud, Azure, KeePassXC, or other secret managers.

## A cloned workspace says the provider is not trusted

Providers defined in `workspace.yml` never run automatically on a new machine. Open **Environments → Secret managers**, review the provider's address or command, and approve it on this device.

In CI, `command` providers are also blocked unless you explicitly pass `--allow-secret-commands` to `kurlo run` or `kurlo load run`.

## Provider CLI not found or signed out

Kurlo checks `PATH` and standard install folders (such as `/opt/homebrew/bin` on macOS and `Program Files` / WinGet links on Windows) for `op`, `aws`, `gcloud`, `az`, `bws`, and `doppler`.

1. Confirm the CLI works in a terminal (`op whoami`, `aws sts get-caller-identity`, `az account show`, or `gcloud auth print-access-token`).
2. If you use AWS SSO or a short-lived session, sign in again in your terminal and click **Refresh secrets** in Kurlo.
3. For AWS roles that require MFA, enter a fresh six-digit code under **On this device** when the one-hour session expires, or set `AWS_MFA_CODE` in CI.

## Vault returns 403 or 404

- **KV v2 paths:** Vault's KV v2 engine expects `<mount>/data/<path>` for reads and `<mount>/metadata/*` for browsing. If **Browse** works but reading fails (or vice versa), check your policy against the permissions table in [Providers and permissions](/docs/guides/environments/secret-managers/providers/#permissions-each-provider-needs).
- **Corporate CA:** If Vault uses an internal certificate authority, add the CA in the provider form or in [Settings → Certificates](/docs/guides/settings/certificates/) (unreleased).
- **OIDC sign-in fails:** Confirm that `http://localhost:8250/oidc/callback` (or your configured redirect URI) is listed in `allowed_redirect_uris` on the Vault OIDC role.

## KeePassXC variables do not resolve

1. Open KeePassXC and make sure the database is unlocked.
2. Check that **Settings → Browser Integration → Enable browser integration** is enabled.
3. Confirm the entry has a matching URL and is not hidden from browser integration or marked **Never** allowed.
4. If you switched KeePassXC databases, open the provider in Kurlo and click **Connect again**.

## `kurlo run` stops with exit code 2 before the first request

Exit code `2` means one or more linked variables could not be resolved before the run started. The error output names each failing variable and provider. Check that the required CI environment variable (such as `VAULT_TOKEN`, `OP_SERVICE_ACCOUNT_TOKEN`, `AWS_ACCESS_KEY_ID`, `BWS_ACCESS_TOKEN`, `DOPPLER_TOKEN`, or `INFISICAL_TOKEN`) is exported in the job.

## See also

- [Providers and permissions](/docs/guides/environments/secret-managers/providers/)
- [CLI, CI, Runner, and load tests](/docs/guides/environments/secret-managers/ci-and-automation/)
- [Environment variables](/docs/reference/environment-variables/)
