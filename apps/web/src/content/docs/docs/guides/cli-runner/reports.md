---
title: "Reports and exported variables"
description: "Write CLI, JSON and JUnit reports, and export variables a run sets for later steps."
---

Get the results of a run in the form your CI understands, and pass values a run produced on to later steps.

## Reporters

Run one or more reporters with `--reporters` (comma-separated). Each can go to stdout or a file:

| Reporter | Use | File flag |
|----------|-----|-----------|
| `cli` *(default)* | Human-readable lines, a summary, and a failure list, for the terminal. | — (stdout) |
| `json` | A machine-readable summary and per-request results. | `--reporter-json-export <file>` |
| `junit` | A JUnit XML testsuite, for CI test-report UIs. | `--reporter-junit-export <file>` |

```bash
# CLI summary on screen, JSON and JUnit written to files
kurlo run . --env CI --reporters cli,json,junit \
  --reporter-json-export report.json \
  --reporter-junit-export report.xml
```

In the JSON report, `requestId` and `file` name the saved request behind each result. `file` is the path of its `.yml` relative to the workspace folder, so a script can link a failure to the file.

`--reporter <one>` is a shorthand for a single reporter. Naming an export file implies its reporter, so `--reporter-junit-export report.xml` alone is enough.

## Exporting variables

Write the final variable state (including whatever tests set during the run) to a Postman-compatible file:

```bash
kurlo run . --env CI --export-environment final-env.json --export-globals final-globals.json
```

The exported file reads back through `--env-file` or `--globals`, and imports into Postman.

## See also

- [Flags and exit codes](/docs/guides/cli-runner/options/)
- [GitHub Actions](/docs/guides/cli-runner/ci/)
- [Rules and reports](/docs/guides/collection-runner/reports/)
