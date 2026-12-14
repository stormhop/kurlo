---
title: "Track an OpenAPI repo and catch drift in CI"
description: "Add an OpenAPI Git repository as an API spec, browse the API reference, sync collection changes, and check for drift with kurlo openapi check."
---

**Unreleased.** Adding API specs from a Git repository and browsing the built-in API reference will be available in a future Kurlo release; syncing a collection from a URL or file and running `kurlo openapi check` already work in the current release.

By the end of this tutorial, your workspace tracks an OpenAPI repository by version, shows a live API reference next to your requests, updates collections through three-way merge review, and fails CI when the contract drifts. It takes about fifteen minutes.

## 1. Add a Git repository of specs

1. In the sidebar, click **+** under **API specs**.
2. Enter the Git repository URL (SSH or HTTPS) and click **Find specs**.
3. Choose **Follow: Version** (tracks `info.version` from each file's Git history), **Tag**, or **Branch**, and pick the branch.
4. Tick the specs your workspace uses, leave **Create a collection for each spec** enabled, and click **Add**.

Kurlo stores the source and pinned spec versions in `workspace.yml` (`apiSpecs`) without committing any Git credentials. See [API specs and reference](/docs/guides/openapi-sync/api-specs/).

## 2. Browse the API reference and try an operation

1. Click a spec under **API specs** in the sidebar to open its reference.
2. Filter operations by tag, inspect parameters, request/response field trees, and **Schemas** (with **Used in** links).
3. Click **Try it** next to any operation path to open a prefilled draft request in the linked collection, then save it if you want to keep it.

A dot next to each operation shows whether your collection already has a request covering it.

## 3. Pin a new version and review changes

When a newer version lands on the branch (or a contract file changes without bumping `info.version`), Kurlo flags the spec in the sidebar:

1. Open the spec or its source page and pick the new version under **Pinned** (or click **Review**).
2. Inspect the **New**, **Changed**, **Conflicts**, and **Removed** groups in the review view.
3. Apply the changes: Kurlo updates the requests while keeping your custom headers, scripts, and assertions through three-way merge, and updates `openapi/spec.json` next to `collection.yml`.

See [Review OpenAPI changes](/docs/guides/openapi-sync/review/) and [What sync compares](/docs/guides/openapi-sync/comparison/).

## 4. Catch contract drift in CI

Commit `workspace.yml`, `collection.yml`, and `openapi/spec.json`, then add a check step to your CI pipeline:

```bash
npx -y @kurlo/cli openapi check "Billing API" --workspace ./api
```

`kurlo openapi check` exits with `0` when the collection matches the spec, `1` when operations drifted, and `2` when the check could not run. See [Check OpenAPI drift](/docs/guides/cli-runner/openapi/) and [OpenAPI sync in CI and teams](/docs/guides/openapi-sync/automation/).

## Next steps

- Connect an existing collection to a spec URL or file in [Connect an OpenAPI spec](/docs/guides/openapi-sync/connect/).
- Check for drift from an AI assistant with `check_openapi_sync` in [MCP tools](/docs/guides/mcp-server/tools/).
