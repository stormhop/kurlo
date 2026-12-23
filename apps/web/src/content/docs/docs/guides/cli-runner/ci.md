---
title: "GitHub Actions"
description: "Run collections on every push with the Kurlo action: job summary, marks on failed request files and a pull request comment."
---

Run your collections on every push or pull request, with credentials from the repository's secrets. For a full walkthrough from an empty workspace, see [Test an API in CI](/docs/getting-started/tutorials/test-in-ci/).

<span id="example-github-actions"></span>

## Add the action

1. Commit the [workspace folder](/docs/guides/git-workspaces/) that contains `kurlo.yml`.
2. Add the token as a repository secret in **Settings → Secrets and variables → Actions**.
3. Add a step with [`stormhop/kurlo-action`](https://github.com/stormhop/kurlo-action):

```yaml
name: API tests
on: [push, pull_request]

permissions:
  contents: read

jobs:
  api:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v7
      - uses: stormhop/kurlo-action@v1
        with:
          workspace: ./workspace
          environment: CI
          secrets: |
            token=${{ secrets.API_TOKEN }}
```

The step fails by the same [rules as `kurlo run`](/docs/guides/cli-runner/run/#error-statuses). The job summary lists every failed request with its reason, and GitHub marks the `.yml` file of each one.

![A job summary with two failed requests, their reasons and a table of all requests](../../../../../assets/screenshots/github-action-summary.png)

## Pass variables

`vars` and `secrets` take one `KEY=VALUE` per line and override the environment and the collection. A value set in the **Vars** tab of a request still wins. Use `secrets` for anything private: its values are masked in the log, the summary, the comment and the reports.

Variables [linked to a secret manager](/docs/guides/environments/secret-managers/ci-and-automation/#in-the-cli-and-ci) need neither. Sign in to Vault, AWS or 1Password in an earlier step, and the action fetches them.

## Comment on pull requests

Set `comment: true` and let the job write comments. The action keeps one comment per job and updates it on every run:

```yaml
    permissions:
      contents: read
      pull-requests: write
    steps:
      - uses: actions/checkout@v7
      - uses: stormhop/kurlo-action@v1
        with:
          workspace: ./workspace
          environment: CI
          comment: true
```

## Keep the reports

The outputs `json-report` and `junit-report` are file paths for a later step:

```yaml
      - uses: stormhop/kurlo-action@v1
        id: api
        with:
          workspace: ./workspace
          environment: CI
      - uses: actions/upload-artifact@v7
        if: always() && steps.api.outputs.json-report
        with:
          name: api-report
          path: |
            ${{ steps.api.outputs.json-report }}
            ${{ steps.api.outputs.junit-report }}
```

`collection`, `folder`, `data` and `fail-fast` select and limit the run, and `args` passes any other [flag](/docs/guides/cli-runner/options/). See the [action's README](https://github.com/stormhop/kurlo-action#inputs) for every input.

## Other CI systems

GitLab, Jenkins and others can run the CLI and read its JUnit report:

```bash
npx -y @kurlo/cli run ./workspace --env CI --var token="$API_TOKEN" --reporters cli,junit --reporter-junit-export results.xml
```

## Limits and details

- Pull requests from forks get no secrets and cannot write comments. The job summary still works there.
- GitHub shows at most 10 marks on files per step. The summary lists up to 50 failed requests, and the JSON report has all of them.
- The action needs npm. GitHub-hosted runners have it; on a self-hosted runner, add `actions/setup-node` first.

<span id="related"></span>

## See also

- [Come from Newman](/docs/getting-started/migrating/newman/)
- [Reports and exported variables](/docs/guides/cli-runner/reports/)
- [Collection Runner](/docs/guides/collection-runner/)
