---
title: "Use secret managers locally and in CI"
description: "Link environment variables to Vault, 1Password, or AWS so secrets stay out of Git and resolve automatically in Kurlo and kurlo run."
---

By the end of this tutorial, your team shares one environment file in Git without copying API keys, and CI fetches the same secrets with its own credentials. It takes about ten minutes.

You will need a [Git-backed workspace](/docs/guides/git-workspaces/), one supported vault (such as HashiCorp Vault, 1Password, AWS Secrets Manager, Google Secret Manager, or Azure Key Vault), and read access to a secret.

## 1. Add a secret provider

1. Open **Environments** in the sidebar and click **+** next to **Secret providers**.
2. Pick your provider type (for example **HashiCorp Vault** or **AWS Secrets Manager**) and enter the shared settings such as the address or AWS region.
3. Under **On this device**, enter your local sign-in token or profile.
4. Click **Save**, then **Test connection**.

Kurlo writes the non-secret provider definition to `workspace.yml` and keeps your personal credentials encrypted on this computer. See [Set up and link variables](/docs/guides/environments/secret-managers/setup/#add-a-provider).

## 2. Link a variable to the vault

1. Open your environment (such as `Staging`) and hover the row for `apiToken` (or create one).
2. Click the link icon next to its value.
3. Pick the provider and either click **Browse** to select the secret path and field, or paste a reference such as an ARN, `op://` URI, or Vault URL directly into **Path**.
4. Click **Test** to verify read access without revealing the value, then click **Link**.

The row now shows **Linked** and stores only a `secretRef` in the environment YAML. To bring in every key of a secret at once with a prefix, use **Add source** under **Imported from secret managers**.

## 3. Send a request and verify redaction

1. Use `{{apiToken}}` in a request header or [Authorization](/docs/guides/authentication/) tab and press **Send**.
2. Kurlo fetches the value on demand, sends it to the API, and caches it in memory for the provider's TTL.
3. Check the response timeline, history, and script logs: the real value is replaced with `[secret]`.

## 4. Commit and let teammates trust the provider

1. Open the Git screen, review `workspace.yml` and the environment `.yml` file to confirm no secret values are present, then commit and push.
2. When a teammate pulls the workspace, Kurlo blocks requests that use the new provider until they open **Secret providers**, inspect the settings, and click **Review and trust**.

## 5. Run the same workspace in CI

In CI, authenticate to your vault in an earlier step and run `kurlo run` without changing any variable links:

```yaml
- uses: hashicorp/vault-action@v3
  with:
    url: https://vault.example.com
    method: jwt
    role: ci
    exportToken: true
- run: npx -y @kurlo/cli run ./workspace --env Staging --reporter junit > results.xml
```

`kurlo run` resolves every linked variable used by the selected requests before sending the first call and exits with code `2` if any secret cannot be fetched. See [CLI, CI, Runner, and load tests](/docs/guides/environments/secret-managers/ci-and-automation/) for AWS, GCP, Azure, 1Password, and `--secret-providers=off`.

## Next steps

- Review minimum read-only roles in [Providers and permissions](/docs/guides/environments/secret-managers/providers/).
- Read how `pm.vault.get()` and `{{vault:name}}` work in [Scripts, AI agents, and Postman Vault](/docs/guides/environments/secret-managers/scripts-and-agents/).
