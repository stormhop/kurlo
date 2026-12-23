---
title: "Test an API in CI"
description: "Import an OpenAPI spec, add checks to the requests, and run them on every push with GitHub Actions."
---

By the end of this tutorial, every push to your repository runs your API checks, and a broken endpoint fails the build. It takes about fifteen minutes.

You will need an OpenAPI or Swagger spec for the API, a server to test against (such as staging), a GitHub repository, and [Git installed](/docs/guides/git-workspaces/setup/#requirements).

## 1. Create a workspace in a folder

`kurlo run` reads a workspace from files, so the workspace has to live in a folder rather than in Kurlo's own storage.

1. Click **Local storage** in the status bar.
2. Choose **New folder workspace…** and name the folder, for example `api-tests`.
3. Select **Create empty workspace**, click **Create** and pick where the folder goes.
4. Choose **Init Git here**.

The folder now holds `kurlo.yml` and the workspace's YAML files. See [Open or clone a workspace](/docs/guides/git-workspaces/open/) for the other ways to start.

## 2. Import the spec

1. In the Collections sidebar, choose **⋯ → Import collection…**.
2. Select **OpenAPI / Swagger from URL** and click **Import**. For a file, select **OpenAPI / Swagger** instead.
3. Paste the spec's URL and click **Import** again.

Kurlo creates one request per operation, grouped into folders by tag. Every URL starts with `{{baseUrl}}`, and the spec's security scheme becomes collection auth that reads a variable such as `{{bearerToken}}`. Leave **Keep in sync with this URL** ticked to [review spec changes](/docs/guides/openapi-sync/) later.

## 3. Point it at your server

1. Open **Environments** in the activity rail and click **New environment** (`+`). Name it `CI`.
2. Add `baseUrl` with your staging address, such as `https://staging.example.com`.
3. Select `CI` in the environment switcher.

An environment value wins over the collection's `baseUrl`, so the same requests can go to a local server in a `Local` environment.

Do not put the token in the environment. CI passes it in, so it never lands in Git. For now, fill in `bearerToken` in the collection's **Vars** tab and mark it secret: Kurlo keeps its value on this computer and writes only a placeholder to the YAML.

## 4. Add checks

Pick the requests that matter most, such as `GET /health` and `GET /orders`. On each one:

1. Send it once to see the response.
2. Open **Scripts → Assertions**.
3. Use **Add** for `status equals 200`, then add a row for a field you rely on, such as `body.items` **is of type** `array`.

![Three assertions on the status, the content type and the length of a JSON array](../../../../../assets/screenshots/request-assertions.png)

Assertions need no code. For checks they cannot express, write a [test script](/docs/guides/scripting/tests/).

## 5. Run it locally

Click the collection name in the sidebar and press **Run** to see every request and assertion pass in the [Collection Runner](/docs/guides/collection-runner/). Then run it the way CI will, from the workspace folder:

```bash
npx -y @kurlo/cli run . --env CI --var bearerToken="$API_TOKEN"
```

```
✓ GET https://staging.example.com/health → 200  42ms  [1/1 tests]
✓ GET https://staging.example.com/orders → 200  88ms  [2/2 tests]

2 requests, 2 passed, 0 failed · 3/3 assertions · 130ms
```

`--var` has the highest priority, so it overrides the value saved on your computer. The command exits with `1` when a request or an assertion fails, which is what fails a CI job.

## 6. Commit and push

1. Click the branch at the left of the status bar to open the Git screen.
2. Under **Connect this repository to a remote**, add your GitHub repository and check it.
3. Stage all Kurlo files, write a commit message, commit and **Push**.

## 7. Run it on every push

Add the token as a repository secret named `API_TOKEN` in GitHub (**Settings → Secrets and variables → Actions**). Then commit this file as `.github/workflows/api-tests.yml`:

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
          environment: CI
          secrets: |
            bearerToken=${{ secrets.API_TOKEN }}
```

Open the run in the **Actions** tab. The log shows the same lines as your terminal, with the token masked, and the job summary lists each failed request with its reason. If the workspace is not at the root of the repository, add `workspace: ./path`.

## Next steps

- [Post the result to the pull request](/docs/guides/cli-runner/ci/#comment-on-pull-requests).
- [Fail the build when the spec changes](/docs/guides/cli-runner/openapi/) with `kurlo openapi check`.
- [Run each request once per row](/docs/guides/cli-runner/data/#data-driven-runs) of a CSV or JSON file.
- [Read the token from Vault, AWS or 1Password](/docs/guides/environments/secret-managers/ci-and-automation/#in-the-cli-and-ci) instead of a repository secret.
- See every [flag and exit code](/docs/guides/cli-runner/options/).
