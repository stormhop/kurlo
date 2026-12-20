---
title: "Providers and permissions"
description: "All thirteen secret manager providers, how to sign in, and which permissions you need to read and browse secrets."
---

Every secret manager Kurlo supports, how it authenticates on your machine, and the minimum read-only permissions to grant.

## Supported providers

| Provider | How Kurlo reads it | Where credentials come from |
|---|---|---|
| HashiCorp Vault and OpenBao | HTTP API: KV v1 and v2, dynamic secrets | A token saved on this device, `VAULT_TOKEN` or `~/.vault-token`; AppRole with a `secret_id` saved on this device or in `VAULT_SECRET_ID`; LDAP or userpass with a password saved on this device or in `VAULT_PASSWORD`; Kubernetes auth with the pod's service account; or OIDC sign-in in the browser |
| 1Password | The `op` CLI | The 1Password app on this computer, or a service account token saved on this device |
| AWS Secrets Manager and Parameter Store | AWS API | Keys saved on this device, `AWS_ACCESS_KEY_ID`, the profile in `~/.aws/credentials`, or `aws configure export-credentials` for SSO profiles; optionally an assumed role with MFA |
| Google Secret Manager | Google Cloud API | A service account key saved on this device or in `KURLO_GCP_SERVICE_ACCOUNT_KEY`, `GOOGLE_APPLICATION_CREDENTIALS`, application default credentials, or `gcloud auth print-access-token` |
| Azure Key Vault | Azure API | The Azure CLI (`az login`), or an app registration with a client secret saved on this device or in `AZURE_CLIENT_SECRET` |
| Bitwarden Secrets Manager | The `bws` CLI | A machine account access token saved on this device or in `BWS_ACCESS_TOKEN` |
| [Passwork](#passwork) | Passwork API v1 | An access token, an optional refresh token in the app and a master key if client-side encryption is on |
| Doppler | Doppler API | A token saved on this device, `DOPPLER_TOKEN`, or the signed-in `doppler` CLI |
| Infisical | Infisical API | A token saved on this device or in `INFISICAL_TOKEN`, or a machine identity (universal auth) with its client secret saved on this device or in `INFISICAL_UNIVERSAL_AUTH_CLIENT_SECRET` |
| KeePassXC | The KeePassXC app on this computer, through `keepassxc-proxy` | A connection you approve in KeePassXC, saved on this device, or `KEEPASSXC_ASSOCIATION_ID` and `KEEPASSXC_ASSOCIATION_KEY` |
| Command | Any program you choose, such as `pass` | Whatever the program uses |
| Environment variables | The environment of the Kurlo process | Nothing to sign in to |

## Vault sign-in methods

- **Token** reads a token saved on this device, then `VAULT_TOKEN`, then `~/.vault-token`.
- **AppRole** logs in with the role ID from `workspace.yml` and a `secret_id` from this device or `VAULT_SECRET_ID`.
- **Kubernetes** logs in with the service account token of the pod Kurlo runs in, by default `/var/run/secrets/kubernetes.io/serviceaccount/token`. Use it for `kurlo run` inside a cluster.
- **LDAP** and **Userpass** log in with a user name and password. Leave **User name** empty in the form so each person saves their own under **On this device**; the CLI reads `VAULT_USERNAME` and `VAULT_PASSWORD`.
- **OIDC** opens your browser to sign in with your identity provider. Add the redirect URI, `http://localhost:8250/oidc/callback` by default, to `allowed_redirect_uris` of the Vault role. The token stays in memory until Kurlo quits or you clear the secret cache. The CLI cannot sign in this way.

## AWS roles and MFA

To read secrets as another role, enter its **Role ARN**. Kurlo signs in with your usual AWS credentials, calls `AssumeRole` and uses the role for one hour. Add an **External ID** if the role's trust policy asks for one.

If the role requires MFA, enter your **MFA device** ARN. Kurlo then shows an **MFA code** field under **On this device**: type the six digits and click **Save**. The code is used once to start the session and is never stored. When the hour ends, or after **Refresh secrets**, Kurlo asks for a new code. In the CLI, set `AWS_MFA_CODE`.

```yaml
secretProviders:
  - id: payments
    type: aws-secrets-manager
    region: eu-central-1
    roleArn: arn:aws:iam::123456789012:role/payments-read
    mfaSerial: arn:aws:iam::123456789012:mfa/ada
```

## Passwork

**Unreleased.** Passwork will be available in a future Kurlo release.

The integration targets Passwork 7.8.0+ (API v1). You need API access and the `ItemRead` permission on each item.

1. Add **Passwork** and enter the HTTPS address of the server, such as `https://vault.example.com`. Leave out `/api` and any other path.
2. Keep **Token + master key** if your server uses client-side encryption. Choose **Token** if client-side encryption is off.
3. Click **Save**. Under **On this device**, save the **Access token** and, if required, your **Master key**.
4. To keep the app signed in, save the matching **Refresh token**. Use a separate pair for each connection. [Passwork rotates both tokens](https://passwork.ru/docs/api-and-integrations/api-token-rotation/), so another app or CI job sharing the pair would lose access.
5. Click **Test connection** to check your account. To check access to an item, [link a variable](/docs/guides/environments/secret-managers/setup/#link-a-variable) and click **Test**.

![Passwork search results for two Orders API items in different folders](../../../../../../assets/screenshots/passwork-item-search.png)

When Passwork reports that the access token has expired, Kurlo renews the pair, saves both tokens encrypted on this device and retries the Passwork operation once. A response from the API you are testing never triggers this retry. If your refresh token has expired or you skipped step 4, save a new access token and its matching refresh token. Replacing the access token manually clears the previous refresh token. Changing the server or sign-in method clears all saved credentials for the connection.

Kurlo can read the login, password and custom fields of type `text` or `password`. Client-side encryption requires vault keys encrypted with RSA-OAEP and SHA-256. Kurlo cannot import whole items, read TOTP codes or attachments, or change the contents of Passwork items.

## KeePassXC

Kurlo reads entries from the running KeePassXC app the way the KeePassXC browser extension does. Entries are found by their URL, and the database stays in KeePassXC.

1. In KeePassXC, open **Settings → Browser Integration** and turn on **Enable browser integration**. You do not need to pick a browser.
2. Unlock the database.
3. In Kurlo, add a **KeePassXC** provider, save it and click **Connect to KeePassXC**.
4. KeePassXC asks you to name the connection, for example `kurlo-laptop`. Click **Save and allow access**.

The connection is saved encrypted on this device and in the KeePassXC database. Each person connects on their own device. After you switch to another database, click **Connect again**.

The first time Kurlo reads an entry, KeePassXC may ask you to allow access to it. Tick **Remember** and click **Allow Selected**; the request waits up to two minutes for your answer. Entries with **Never** allowed for the URL, or hidden from browser integration, are not returned. `KPH:` attributes are returned when **Return advanced string fields which start with "KPH: "** is on in the KeePassXC browser integration settings.

If the database is locked, KeePassXC asks you to unlock it and Kurlo reports the variable as not resolved; send the request again after unlocking.

```yaml
secretProviders:
  - id: keepassxc
    type: keepassxc
```

## Permissions each provider needs

Give Kurlo read access only. **Browse** and some connection checks need listing rights. Reading linked values needs only the read rights.

| Provider | Read a value | Browse |
|---|---|---|
| Vault | `read` on the secret path, for KV v2 `<mount>/data/<path>` | `list` on `<mount>/metadata/*`, `read` on `sys/internal/ui/mounts` |
| 1Password | Read access to the vault, for a service account | The same |
| AWS Secrets Manager | `secretsmanager:GetSecretValue`, and `kms:Decrypt` for a customer-managed key | `secretsmanager:ListSecrets` |
| AWS Parameter Store | `ssm:GetParameter`, and `kms:Decrypt` for `SecureString` | `ssm:DescribeParameters` |
| AWS role | `sts:AssumeRole` on the role for your base credentials | — |
| Google Secret Manager | `roles/secretmanager.secretAccessor` | `roles/secretmanager.viewer` |
| Azure Key Vault | `Key Vault Secrets User` role, or a `get` secret access policy | `list` secret access policy |
| Bitwarden | Read access to the project for the machine account | The same |
| Passwork | API access and `ItemRead` on the item | — |
| Doppler | A read-only service token for the config, or a personal token | A personal or workplace token |
| Infisical | Viewer role on the project for the machine identity | The same |
| KeePassXC | Access to the entry allowed in KeePassXC | — |

## Command provider

A `command` provider runs a program and uses what it prints as the value, without the trailing newline. Use it for `pass`, `gopass`, `security` on macOS or a helper your company provides. `{path}` and `{version}` in the arguments are replaced with the reference; without `{path}`, the path is added as the last argument. Kurlo starts the program directly, without a shell. If the program prints JSON, pick a key with **Field**.

```yaml
secretProviders:
  - id: pass
    type: command
    command: [pass, show, "{path}"]
```

Because it runs a program on your computer, a command provider from a cloned workspace never runs until you trust it, and the CLI runs it only with `--allow-secret-commands`.

## Limits and details

- **Checks in the provider form.** Each field is checked before saving, and the form shows what to fix under it: a missing address or region, a URL without `https://` or with a user name and password in it, an AWS region or Google Cloud project in the wrong form, an Azure client ID that is not a GUID, an ID another provider already uses, or a timeout outside 1 second to 10 minutes. Credentials are checked too: tokens cannot contain spaces, and a Google Cloud key must be the whole JSON key file.
- **Finding CLIs.** Kurlo calls the services over their HTTP APIs or their official CLIs. It finds the CLIs in `PATH` and in the usual install folders, such as `/opt/homebrew/bin` on macOS and `Program Files`, `AppData\Local` and the WinGet links folder on Windows, so `op`, `aws`, `az` and `gcloud` work even when Kurlo was started before they were added to `PATH`. `keepassxc-proxy` is also found inside `KeePassXC.app` on macOS and in `Program Files\KeePassXC` on Windows. Google application default credentials are read from `CLOUDSDK_CONFIG` when it is set, otherwise from `%APPDATA%\gcloud` on Windows and `~/.config/gcloud` elsewhere. Paths in provider settings may start with `~/`, or `~\` on Windows.

## See also

- [Set up and link variables](/docs/guides/environments/secret-managers/setup/)
- [CLI, CI, Runner, and load tests](/docs/guides/environments/secret-managers/ci-and-automation/)
- [Workspace YAML reference](/docs/reference/kurlo-yaml-format/workspace/)
