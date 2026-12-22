---
title: "Secrets and Git behavior"
description: "How secret values become placeholders in YAML and stay out of Git."
---

Kurlo keeps credentials out of shared workspace YAML by replacing secret fields with local placeholders and limiting Git actions to workspace-managed files.

## Secrets

Shared YAML files may contain placeholders in sensitive auth and setting fields and in rows marked `secret: true`:

```text
{{kurloSecret:<stable key>}}
```

Kurlo replaces these fields with placeholders when writing YAML:

- **Request, collection, folder, and OAuth 2.0 profile auth:** `bearerToken`, `basicPass`, `apiKeyValue`, `oauth2Secret`, `oauth2Token`, `oauth2RefreshToken`, `oauth2Password`, `oauth2AssertionPrivateKey`, `awsAccessKey`, `awsSecretKey`, `awsSessionToken`, `oauth1ConsumerSecret`, `oauth1Token`, `oauth1TokenSecret`, `oauth1PrivateKey`, `jwtSecret`, `jwtPrivateKey`, and `natsSeed`.
- **Request settings:** `clientKeyPassword`, `schemaRegistryPassword`.
- **Rows with `secret: true`:** request `params`, `pathParams`, `vars`, `postResponseVars`, `headers`, `formRows`, `sioEvents`, `grpcMetadata`, and `mcpEnv`; collection `headers` and `variables`; and environment `values`.

Kurlo stores the actual values in its encrypted local `requests.json` profile. They are not part of the workspace directory or this shared public contract.

Secret-aware tools should preserve placeholders as-is. If a tool cannot resolve a placeholder, it should keep the placeholder instead of replacing it with an empty string.

## Git behavior

Kurlo treats these paths as managed Git content:

- `kurlo.yml`
- `.gitignore`
- `workspaces/**/*.yml`

Other files in the repository are intentionally left alone by commit, discard, stash, and conflict-resolution operations unless Kurlo explicitly adds support for them in a future format version.

## See also

- [Secret variables and environment safety](/docs/guides/environments/secrets/)
- [Set up a Git workspace](/docs/guides/git-workspaces/setup/)
- [Recover an encrypted profile](/docs/guides/backup-recovery/recover/)
