---
title: "Data-driven runs"
description: "Run a collection once per row of a CSV or JSON file, with each row's values as variables."
---

Run the same requests once per row of a data file, for example to create ten test users or check an endpoint for every region.

The runner accepts CSV or JSON files. Each row becomes a set of variables for that iteration and overrides the active environment for the request being sent.

CSV:

```csv
userId,region
1001,eu
1002,us
```

JSON:

```json
[
  { "userId": "1001", "region": "eu" },
  { "userId": "1002", "region": "us" }
]
```

Inside a request, use `{{userId}}` or `{{region}}` like any other variable.

If a file can't be read, the runner shows the error and keeps **Run** turned off until you remove the file with its close button or pick another one (unreleased).

The same file works with [`kurlo run --data`](/docs/guides/cli-runner/data/#data-driven-runs) in CI.
