---
title: "Workspace file"
description: "Fields of workspace.yml, the workspace README, and the secret managers environments can link to."
---

Path: `workspaces/<workspace filesystemName>/workspace.yml`

```yaml
version: 1
workspace:
  id: workspace-main
  name: Main
collectionOrder:
  - collection-core
```

The workspace README lives next to it in `workspaces/<workspace filesystemName>/README.md` as plain UTF-8 Markdown; the name is matched in any letter case. Kurlo writes the file only when the README has text, ends it with a newline, keeps its CRLF line endings and byte order mark if it had them, and removes it when the README is cleared. A README over 256 KB, not UTF-8, or a symbolic link is left untouched. Older files that keep the text in `workspace.description` still load; Kurlo moves it into `README.md` on the next save.

`secretProviders` lists the [secret managers](/docs/guides/environments/secret-managers/) that environment variables can link to. It holds no credentials.

```yaml
secretProviders:
  - id: vault-prod
    type: vault
    name: Vault (prod)
    address: https://vault.example.com
    namespace: team-a
    auth:
      method: token
    cacheTtl: 5m
  - id: aws-dev
    type: aws-secrets-manager
    region: eu-central-1
    profile: dev
  - id: op
    type: 1password
    account: my.1password.com
  - id: gcp
    type: gcp-secret-manager
    project: shop-prod
  - id: azure
    type: azure-key-vault
    address: https://shop.vault.azure.net
    auth:
      method: client-secret
      tenantId: 00000000-0000-0000-0000-000000000000
      clientId: 11111111-1111-1111-1111-111111111111
  - id: infisical
    type: infisical
    project: 6512aa0000000000
    auth:
      method: universal
      clientId: 22222222-2222-2222-2222-222222222222
  - id: pass
    type: command
    command: [pass, show, "{path}"]
  - id: ci
    type: env
```

| Field | Meaning |
|---|---|
| `id` | Lowercase letters, digits, `-` and `_`. Environment files refer to the provider by it. |
| `type` | `vault`, `1password`, `aws-secrets-manager`, `aws-ssm`, `gcp-secret-manager`, `azure-key-vault`, `bitwarden`, `passwork`, `doppler`, `infisical`, `keepassxc`, `command` or `env`. |
| `name` | Name shown in Kurlo, up to 80 characters. |
| `address` | Vault server or Azure Key Vault URL. For Bitwarden, Doppler and Infisical, a self-hosted or regional server. Passwork requires an HTTPS address without a path. |
| `namespace`, `caCert`, `skipTlsVerify` | Vault Enterprise namespace, PEM file of a private CA, and whether to skip TLS checks. |
| `auth.method` | Vault: `token` (default), `approle`, `kubernetes`, `oidc`, `ldap` or `userpass`. Azure: `cli` (default) or `client-secret`. Infisical: `token` (default) or `universal`. For [Passwork](/docs/guides/environments/secret-managers/providers/#passwork), specify `token-master-key` with client-side encryption or `token` without it. |
| `auth.roleId`, `auth.role`, `auth.mount` | Vault AppRole role ID; role for `kubernetes` and `oidc`; auth mount, which defaults to the method name. |
| `auth.tokenPath`, `auth.redirectUri` | Service account token file for Vault `kubernetes`, and the loopback redirect for Vault `oidc` (`http://localhost:8250/oidc/callback` by default). |
| `auth.username` | Vault `ldap` or `userpass` user name. Usually left out, so each person saves their own on the device or sets `VAULT_USERNAME`. |
| `auth.tenantId`, `auth.clientId` | Azure tenant and app registration; Infisical machine identity client ID. |
| `account` | 1Password account, when `op` is signed in to several. |
| `region`, `profile`, `endpoint` | AWS region, profile from `~/.aws/config`, and a custom endpoint such as a VPC endpoint or LocalStack. `endpoint` also sets a Google Cloud endpoint. |
| `roleArn`, `externalId`, `mfaSerial` | AWS role to assume, its external ID, and the MFA device whose code Kurlo asks for. |
| `project` | Google Cloud project, or Infisical project ID. |
| `command` | For `command`: the program and its arguments, as a list or one string split on spaces. `{path}` and `{version}` are replaced. |
| `cacheTtl` | How long fetched values stay in memory: `30s`, `5m`, `0` or `session`, up to `24h`. Defaults to `5m`. |
| `timeout` | Timeout of one call to the provider, from `1s` to `10m`. Defaults to `10s`. |

Only Kurlo writes this list. A save from the app keeps it as it is on disk.

URLs must start with `https://` or `http://`, have a host, and contain no user name, password, `?` or `#`. Azure `auth.clientId` is a GUID and `auth.tenantId` is a GUID or a domain. A provider that breaks these rules is shown with the problem and is not used.

Top-level `cookies` is optional and may hold saved workspace cookies; sensitive cookie values are replaced with `{{kurloSecret:...}}` placeholders.

## OAuth 2.0 profiles

`oauth2Profiles` lists the [OAuth 2.0 profiles](/docs/guides/authentication/oauth2/#oauth-20-profiles) of the workspace. Requests, folders and collections select one with `auth.oauth2ProfileId`.

```yaml
workspace:
  id: workspace-main
  name: Main
  oauth2Profiles:
    - id: oauth2-admin
      name: Admin
      auth:
        type: oauth2
        oauth2GrantType: password
        oauth2TokenURL: "{{oauth_url}}"
        oauth2ClientID: shop
        oauth2ClientAuth: body
        oauth2Username: "{{admin_username}}"
        oauth2Password: "{{admin_password}}"
```

| Field | Meaning |
|---|---|
| `id` | The id that `auth.oauth2ProfileId` refers to. |
| `name` | Name shown in Kurlo. |
| `auth` | The same `oauth2*` fields as in the [auth of a request](/docs/reference/kurlo-yaml-format/request-fields/). |

Tokens are never written here. Kurlo keeps them in the encrypted local profile, one for each environment.

## API specs

`apiSpecs` lists the [API specs](/docs/guides/openapi-sync/api-specs/) of the workspace. Sources say where specs come from; specs name one file each and its pinned version. Specs are read only: Kurlo never writes to a source.

```yaml
workspace:
  id: workspace-main
  name: Main
  apiSpecs:
    sources:
      - id: contracts
        name: contracts
        git: ssh://git@bitbucket.example.com/arch/contracts.git
        follow: version
        branch: main
      - id: partner
        name: Partner API
        url: https://partner.example.com/openapi.json
    specs:
      - id: billing
        name: Billing API
        source: contracts
        path: billing/openapi.yaml
        version: 1.4.0
      - id: payments
        name: payments.v1.Payments
        kind: proto
        source: contracts
        path: proto/payments/v1/payments.proto
        version: 3f9a1c2e4b7d
      - id: partner
        name: Partner API
        source: partner
```

| Field | Meaning |
|---|---|
| `git`, `url`, `file` | Where the source is. Set one. `git` is any address your git can fetch; `url` and `file` may use `{{variables}}`; a relative `file` is read from the workspace folder. A `url` source may also have `headers` and `skipTlsVerification`. |
| `follow` | For `git`: `version` reads `info.version` from the history of each spec file, `tag` uses git tags, `branch` follows every commit. Defaults to `version`. |
| `branch` | For `git`: the branch read in `version` and `branch` modes. Defaults to the repository's default branch. |
| `ignore` | For `git`: spec files inside the repository that **Add specs** lists as ignored, such as templates. |
| `protoPaths` | Folders to search for the imports of `.proto` files, relative to the repository or, for a `file` source, to the workspace folder. Needed only when Kurlo cannot find an import by itself. |
| `kind` | For a spec: `proto` or `asyncapi`. Without it, the spec is OpenAPI. |
| `path` | For a spec of a `git` source: the spec file inside the repository. |
| `version` | The pinned version: an `info.version` value, a commit for a `.proto` file, or a tag in `tag` mode. Empty follows the newest. |

No credentials are stored here: each person reads the repository with their own git access. A collection links to a spec with `openapi.spec`, see [OpenAPI source](/docs/reference/kurlo-yaml-format/collection/#openapi-source).

A request takes its schema from a `.proto` or AsyncAPI spec with `spec:` and the id in place of a file path: `spec:payments` in `grpcProtoFilePath`, and in `schemaPath` or `keySchemaPath` of `kafka` and `nats`. A collection created from such a spec lists it in `specs`, for example `specs: [payments]`.
