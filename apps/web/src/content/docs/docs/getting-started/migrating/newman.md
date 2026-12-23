---
title: "From Newman"
description: "Replace newman run with kurlo run: which flag to use, what behaves differently and how to update a CI job."
---

If your CI runs Postman collections with Newman, you can run the same requests and tests with the [Kurlo CLI](/docs/guides/cli-runner/) from files in your repository.

## Switch a CI job

1. [Import the collection and its environments](/docs/getting-started/migrating/postman/) into a [folder workspace](/docs/guides/git-workspaces/open/). Check the [import report](/docs/guides/import-export/postman/#check-the-import-report) for scripts to review.
2. Run it on your computer and compare the result with Newman:

   ```bash
   npx -y @kurlo/cli run ./workspace --env CI
   ```

3. Commit the workspace folder.
4. Replace the Newman step with the [GitHub action](/docs/guides/cli-runner/ci/), or with `kurlo run` in another CI system.

## Flags

| Newman | `kurlo run` |
|---|---|
| `newman run collection.json` | `kurlo run ./workspace --collection "Name"` |
| `-e`, `--environment <file>` | `--env <name>`, or `--env-file <file>` for a Postman environment file |
| `--env-var key=value` | `--var key=value` |
| `-g`, `--globals <file>` | `--globals <file>` |
| `--global-var key=value` | `--global-var key=value` |
| `-d`, `--iteration-data <file>` | `--data <file>` |
| `-n`, `--iteration-count <n>` | `--iterations <n>` |
| `--folder <name>` | `--folder <a/b>`, a path and only one |
| `--bail` | `--bail` or `--fail-fast` |
| `--timeout-request <ms>` | `--timeout <ms>` |
| `--timeout-script <ms>` | `--script-timeout <ms>` |
| `--delay-request <ms>` | `--delay <ms>` |
| `-k`, `--insecure` | `-k`, `--insecure` |
| `-r cli,json,junit` | `--reporters cli,json,junit` |
| `--reporter-junit-export <file>` | `--reporter-junit-export <file>` |
| `--export-environment <file>` | `--export-environment <file>` |

## What behaves differently

- **Error statuses.** A 4xx or 5xx status [fails a request without tests](/docs/guides/cli-runner/run/#error-statuses). Newman lets it pass.
- **`pm.sendRequest`** needs `--allow-send-request`.
- **Script timeout** is 2 seconds. Raise it with `--script-timeout`.
- **`--timeout`** limits one request, not the whole run.

## What Kurlo does not have

- Custom reporters such as `htmlextra`. The [GitHub action](/docs/guides/cli-runner/ci/) writes a job summary, and the [JSON report](/docs/guides/cli-runner/reports/) has every result.
- Collections by URL or Postman API key. `kurlo run` reads files from your repository.
- A Node.js library. Run the CLI and read its JSON report.

## See also

- [Test an API in CI](/docs/getting-started/tutorials/test-in-ci/)
- [Flags and exit codes](/docs/guides/cli-runner/options/)
