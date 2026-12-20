---
title: "CLI, CI, Runner, and load tests"
description: "Fetch linked secrets automatically in the Collection Runner, kurlo run, CI pipelines, and k6 load tests."
---

Linked variables work outside manual sends: the Collection Runner, `kurlo run`, and `kurlo load run` resolve them before the first request and mask their values in reports.

## In the Collection Runner

The Runner checks linked secrets for the selected requests before sending the first one. If a required link fails or returns an empty value, the run stops before sending any request. Correct the link or update the value at the provider, then start the run again.

## In the CLI and CI

`kurlo run` fetches the linked variables that the selected requests use before it sends the first request. Values are masked as `[secret]` in the terminal output and in JSON and JUnit reports, and `--export-environment` leaves them out.

The CLI uses the credentials of the machine it runs on: `VAULT_TOKEN` or `~/.vault-token`, `VAULT_SECRET_ID` for AppRole, `VAULT_USERNAME` and `VAULT_PASSWORD` for LDAP and userpass, the pod's service account for Vault Kubernetes auth, `OP_SERVICE_ACCOUNT_TOKEN` or the signed-in `op` CLI, the standard AWS variables, profiles and SSO, with `AWS_MFA_CODE` for a role that needs MFA, `KURLO_GCP_SERVICE_ACCOUNT_KEY` with the key file contents, `GOOGLE_APPLICATION_CREDENTIALS` or `gcloud`, `az login` or `AZURE_CLIENT_SECRET`, `BWS_ACCESS_TOKEN`, `DOPPLER_TOKEN`, `INFISICAL_TOKEN` or `INFISICAL_UNIVERSAL_AUTH_CLIENT_SECRET`, and `KEEPASSXC_ASSOCIATION_ID` with `KEEPASSXC_ASSOCIATION_KEY` while KeePassXC runs on the same computer. Tokens saved in the app are not read. The CLI does not ask you to trust providers: running it is the decision. The one exception is a `command` provider, which runs only with `--allow-secret-commands`.

To move credentials you already saved in the app to CI, open the provider, click **•••** and choose **Export for CI…**. Kurlo lists the variables the CLI reads for this provider and saves them to a `.env` file that only you can read. Credentials you did not save in the app are left empty for you to fill in. The file holds secrets in plain text: add each line as a CI secret, or load the file in the job with `set -a; . ./vault.ci.env; set +a`, and delete it afterwards. Keep it out of Git.

If a value cannot be fetched, the run stops with exit code `2` and lists each variable, its reference and the reason. Nothing is sent.

When you import a whole secret, a template such as `{{db_token}}` or a script lookup such as `pm.environment.get('db_token')` makes the CLI look up the matching field. Explicit environment variables and CLI overrides take precedence. With `--secret-providers=off`, supply any referenced name that matches the import prefix using `--var` or `--env-file`. Selecting individual keys tells the CLI exactly which names the source provides.

| Flag | Meaning |
|---|---|
| `--var name=value`, `--env-file` | Use this value and skip the provider for this variable. |
| `--secret-providers=off` | Do not contact providers. Every linked variable the run uses needs `--var` or `--env-file`. |
| `--secret-timeout 30s` | Time limit for each provider call, instead of the provider's own setting. |
| `--allow-secret-commands` | Let `command` providers run their program. Without it, variables linked to them stop the run. |

In GitHub Actions, sign in to the provider in an earlier step and Kurlo picks up the credentials:

```yaml
- uses: hashicorp/vault-action@v3
  with:
    url: https://vault.example.com
    method: jwt
    role: ci
    exportToken: true
- run: npx -y @kurlo/cli run ./workspace --env Prod --reporter junit > results.xml
```

For AWS, use `aws-actions/configure-aws-credentials`; for Google Cloud, `google-github-actions/auth`; for Azure, `azure/login`. For 1Password, Bitwarden, Doppler and Infisical, set `OP_SERVICE_ACCOUNT_TOKEN`, `BWS_ACCESS_TOKEN`, `DOPPLER_TOKEN` or `INFISICAL_TOKEN` from a repository secret, and install the `op` or `bws` CLI where needed.

## Passwork in CI

**Unreleased.** Passwork will be available in a future Kurlo release.

Open the [Passwork provider](/docs/guides/environments/secret-managers/providers/#passwork) and choose **••• → Set up CI…**. Kurlo shows the expected server and variable names. There is no `.env` export for Passwork.

Set these protected variables in the CI job that runs Kurlo.

- Set `PASSWORK_HOST` to the HTTPS server address, such as `https://vault.example.com`. The CLI checks that it matches the provider address in `workspace.yml` before connecting. Use separate jobs for different servers.
- Set `PASSWORK_TOKEN` to a current access token issued separately for the CI job. The CLI uses the supplied token for the run. Only the desktop app can save a refresh token and rotate the pair automatically.
- Set `PASSWORK_MASTER_KEY` only for **Token + master key**.

## Load tests

A load test run from Kurlo or with `kurlo load run` fetches linked values before it starts k6 and passes them through the process environment, as it does for other secrets. An exported k6 script never contains them, even with **Include secrets** or `--inline-secrets`: it reads them from `__ENV`, so pass them with `k6 run -e name=…`.

## See also

- [Set up and link variables](/docs/guides/environments/secret-managers/setup/)
- [Providers and permissions](/docs/guides/environments/secret-managers/providers/)
- [Flags and exit codes](/docs/guides/cli-runner/options/)
